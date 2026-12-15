-- Private PGI Estate operations. All autonomous actions disabled initially.
-- No credentials, scheduled trigger or new public route. Owner connector only.
BEGIN;
CREATE SCHEMA pgi_ops AUTHORIZATION neondb_owner;

REVOKE ALL ON SCHEMA pgi_ops FROM PUBLIC;

CREATE TABLE pgi_ops.settings (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 moderation_enabled boolean NOT NULL DEFAULT false,
 email_enabled boolean NOT NULL DEFAULT false,
 reports_enabled boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO pgi_ops.settings(singleton) VALUES(true);

CREATE TABLE pgi_ops.country_policy (
 country text NOT NULL CHECK(country ~ '^[A-Z]{2}$'),
 transaction_type text NOT NULL CHECK(transaction_type IN ('sale','rent','invest','seasonal','colocation','short_stay')),
 version text NOT NULL CHECK(length(version) BETWEEN 1 AND 100),
 checklist jsonb NOT NULL CHECK(jsonb_typeof(checklist)='array' AND jsonb_array_length(checklist)>0),
 official_sources jsonb NOT NULL CHECK(jsonb_typeof(official_sources)='array' AND jsonb_array_length(official_sources)>0),
 verified_at timestamptz NOT NULL, review_due timestamptz NOT NULL CHECK(review_due>verified_at),
 enabled boolean NOT NULL DEFAULT false,
 PRIMARY KEY(country,transaction_type,version)
);

CREATE VIEW pgi_ops.review_queue AS
 SELECT s.id AS submission_id,s.draft_id,s.created_at AS requested_at,d.updated_at AS draft_updated_at,
 d.country,d.city,d.postal_code,d.type,d.transaction_type,d.currency,d.price_minor,d.area_m2,d.rooms,d.bedrooms,d.amenities,d.energy_class,d.title,d.description,
 COALESCE(p.slots,'{}'::smallint[]) AS photo_slots,
 encode(sha256(convert_to(jsonb_build_object('draft',to_jsonb(d)-'user_id','submitted',s.created_at,'photos',COALESCE(p.hashes,'[]'::jsonb))::text,'UTF8')),'hex') AS revision,
 EXISTS(SELECT 1 FROM pgi_ops.country_policy cp WHERE cp.country=d.country AND cp.transaction_type=d.transaction_type AND cp.enabled AND cp.review_due>now()) AS policy_ready
 FROM public.pgi_listing_submissions s JOIN public.pgi_customer_drafts d ON d.id=s.draft_id AND d.user_id=s.user_id
 LEFT JOIN LATERAL (SELECT array_agg(slot ORDER BY slot) AS slots,jsonb_agg(jsonb_build_array(slot,encode(sha256(convert_to(image_data,'UTF8')),'hex')) ORDER BY slot) AS hashes FROM public.pgi_draft_photos WHERE draft_id=d.id) p ON true
 WHERE s.state='pending';

CREATE TABLE pgi_ops.review_log (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), submission_id uuid NOT NULL, revision text NOT NULL CHECK(revision ~ '^[0-9a-f]{64}$'),
 decision text NOT NULL CHECK(decision IN ('approve','reject','escalate')),
 reason_code text NOT NULL CHECK(reason_code IN ('compliant','profanity','discrimination','fraud','duplicate','illegal','photo','missing_information','policy_unknown','uncertain','other')),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2500),
 policy_version text, checks jsonb NOT NULL CHECK(jsonb_typeof(checks)='object'),
 corrected_title text CHECK(length(btrim(corrected_title)) BETWEEN 1 AND 150),
 corrected_description text CHECK(length(btrim(corrected_description)) BETWEEN 1 AND 12000),
 decision_at timestamptz NOT NULL DEFAULT now(),
 applied_at timestamptz, listing_id uuid,
 UNIQUE(submission_id,revision)
);

CREATE INDEX pgi_ops_review_log_day ON pgi_ops.review_log(decision_at);

CREATE TABLE pgi_ops.mail_cases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provider text NOT NULL CHECK(provider IN ('gmail','resend','listing')),
 source_id text NOT NULL CHECK(length(source_id) BETWEEN 1 AND 250),
 thread_ref text, category text NOT NULL CHECK(category IN ('general','commercial','technical','moderation','complaint','refund','legal','security','other')),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','prepared','sent','escalated','ignored','failed','delivery_unknown','closed')),
 language text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 external_send_id text UNIQUE, sent_at timestamptz,
 CHECK(status<>'sent' OR (sent_at IS NOT NULL AND external_send_id IS NOT NULL)),
 UNIQUE(provider,source_id)
);

CREATE TABLE pgi_ops.report_log (
 period_type text NOT NULL CHECK(period_type IN ('daily','monthly')), period_start date NOT NULL,
 status text NOT NULL CHECK(status IN ('prepared','sent','failed','delivery_unknown')),
 external_send_id text UNIQUE, generated_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz,
 metrics jsonb NOT NULL CHECK(jsonb_typeof(metrics)='object'),
 CHECK(status<>'sent' OR (external_send_id IS NOT NULL AND sent_at IS NOT NULL)),
 PRIMARY KEY(period_type,period_start)
);

CREATE VIEW pgi_ops.dashboard AS SELECT
 (SELECT count(*) FROM pgi_ops.review_queue) AS pending_review,
 (SELECT count(*) FROM pgi_ops.review_queue q WHERE NOT q.policy_ready) AS policy_not_ready,
 (SELECT count(*) FROM pgi_ops.review_log WHERE decision='approve' AND applied_at IS NOT NULL) AS ai_approved,
 (SELECT count(*) FROM pgi_ops.review_log WHERE decision='reject' AND applied_at IS NOT NULL) AS ai_rejected,
 (SELECT count(*) FROM pgi_ops.review_log r JOIN pgi_ops.review_queue q ON q.submission_id=r.submission_id AND q.revision=r.revision WHERE r.decision='escalate') AS awaiting_direction,
 (SELECT count(*) FROM pgi_ops.mail_cases WHERE status IN ('pending','prepared','failed','delivery_unknown')) AS mail_open,
 (SELECT count(*) FROM pgi_ops.mail_cases WHERE status='sent') AS mail_sent,
 (SELECT count(*) FROM pgi_ops.mail_cases WHERE status='escalated') AS mail_escalated,
 (SELECT count(*) FROM pgi_ops.report_log WHERE status='sent') AS reports_sent,
 moderation_enabled,email_enabled,reports_enabled FROM pgi_ops.settings;

CREATE FUNCTION pgi_ops.apply_review(p_submission uuid,p_revision text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
 DECLARE s public.pgi_listing_submissions%ROWTYPE; d public.pgi_customer_drafts%ROWTYPE; r pgi_ops.review_log%ROWTYPE; q record; pid uuid; n integer;
 BEGIN
 IF NOT EXISTS(SELECT 1 FROM pgi_ops.settings WHERE singleton AND moderation_enabled) THEN RAISE EXCEPTION 'moderation_disabled' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM public.pgi_listing_submissions WHERE id=p_submission FOR UPDATE;
 IF NOT FOUND OR s.state<>'pending' THEN RAISE EXCEPTION 'not_pending' USING ERRCODE='22023'; END IF;
 SELECT * INTO d FROM public.pgi_customer_drafts WHERE id=s.draft_id AND user_id=s.user_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'draft_missing'; END IF;
 SELECT * INTO q FROM pgi_ops.review_queue WHERE submission_id=p_submission;
 IF NOT FOUND OR q.revision IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'revision_changed'; END IF;
 SELECT * INTO r FROM pgi_ops.review_log WHERE submission_id=p_submission AND revision=p_revision FOR UPDATE;
 IF NOT FOUND OR r.applied_at IS NOT NULL OR r.decision='escalate' THEN RAISE EXCEPTION 'no_actionable_review'; END IF;
 IF r.decision='approve' THEN
 IF r.reason_code<>'compliant' OR NOT EXISTS(SELECT 1 FROM pgi_ops.country_policy cp WHERE cp.country=d.country AND cp.transaction_type=d.transaction_type AND cp.version=r.policy_version AND cp.enabled AND cp.review_due>now()) OR NOT EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id::text=d.user_id AND u."emailVerified" IS TRUE AND u.banned IS NOT TRUE) THEN RAISE EXCEPTION 'approval_gate'; END IF;
 IF NOT (r.checks @> '{"language":true,"discrimination":true,"fraud":true,"duplicates":true,"legal":true,"facts_preserved":true}'::jsonb) THEN RAISE EXCEPTION 'incomplete_review'; END IF;
 n:=cardinality(q.photo_slots);
 IF NOT (r.checks @> jsonb_build_object('photo_slots_checked',to_jsonb(q.photo_slots))) OR (n>0 AND NOT r.checks @> '{"photos_safe":true}'::jsonb) THEN RAISE EXCEPTION 'photo_review_incomplete'; END IF;
 INSERT INTO public.pgi_public_listings(country,city,postal_code,type,transaction_type,currency,price_minor,area_m2,rooms,bedrooms,amenities,energy_class,title,description,published,published_at,expires_at,photo_count,photo_slots)
 VALUES(d.country,d.city,d.postal_code,d.type,d.transaction_type,d.currency,d.price_minor,d.area_m2,d.rooms,d.bedrooms,d.amenities,d.energy_class,COALESCE(r.corrected_title,d.title),COALESCE(r.corrected_description,d.description),true,now(),now()+interval '30 days',n,q.photo_slots) RETURNING id INTO pid;
 ELSE
 IF r.reason_code NOT IN ('profanity','discrimination','duplicate','illegal','photo','missing_information') OR NOT (r.checks @> '{"evidence_verified":true}'::jsonb) THEN RAISE EXCEPTION 'escalation_required'; END IF;
 END IF;
 UPDATE public.pgi_listing_submissions SET state=CASE WHEN r.decision='approve' THEN 'approved' ELSE 'rejected' END,reviewed_at=now(),listing_id=pid WHERE id=p_submission;
 UPDATE pgi_ops.review_log SET applied_at=now(),listing_id=pid WHERE id=r.id;
 INSERT INTO pgi_ops.mail_cases(provider,source_id,category,status) VALUES('listing',r.id::text,'moderation','pending') ON CONFLICT(provider,source_id) DO NOTHING;
 RETURN jsonb_build_object('decision',r.decision,'listing_id',pid,'review_id',r.id);
 END $fn$;

REVOKE ALL ON ALL TABLES IN SCHEMA pgi_ops FROM PUBLIC;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA pgi_ops FROM PUBLIC;

ALTER DEFAULT PRIVILEGES IN SCHEMA pgi_ops REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
COMMIT;
