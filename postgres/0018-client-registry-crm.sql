CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;

CREATE TABLE IF NOT EXISTS public.pgi_client_admin(user_id uuid PRIMARY KEY REFERENCES neon_auth."user"(id) ON DELETE CASCADE, review_state text NOT NULL DEFAULT 'pending' CHECK(review_state IN ('pending','approved','review')), reviewed_at timestamptz, notice_at timestamptz, crm_contact_id text CHECK(crm_contact_id ~ '^[0-9]{1,30}$'), crm_synced_at timestamptz, last_attempt timestamptz);

ALTER TABLE public.pgi_client_admin ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.pgi_client_admin FROM PUBLIC,anonymous,authenticated;

CREATE TABLE IF NOT EXISTS public.pgi_crm_receipt_secret(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), secret text NOT NULL CHECK(length(secret)=64));

ALTER TABLE public.pgi_crm_receipt_secret ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.pgi_crm_receipt_secret FROM PUBLIC,anonymous,authenticated;

INSERT INTO public.pgi_crm_receipt_secret(singleton,secret) VALUES(true,encode(public.gen_random_bytes(32),'hex')) ON CONFLICT(singleton) DO NOTHING;

CREATE OR REPLACE FUNCTION public.pgi_client_register(p_try boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE u neon_auth."user"%ROWTYPE; r public.pgi_client_admin%ROWTYPE; attempt boolean:=false;
BEGIN SELECT * INTO u FROM neon_auth."user" WHERE id::text=auth.user_id() AND "emailVerified" IS TRUE AND banned IS NOT TRUE;
IF NOT FOUND THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
IF lower(u.email)='contact.pgi.estate@gmail.com' THEN RETURN jsonb_build_object('owner',true,'attempt',false); END IF;
INSERT INTO public.pgi_client_admin(user_id,notice_at) VALUES(u.id,now()) ON CONFLICT(user_id) DO UPDATE SET notice_at=COALESCE(public.pgi_client_admin.notice_at,EXCLUDED.notice_at);
SELECT * INTO r FROM public.pgi_client_admin WHERE user_id=u.id FOR UPDATE;
IF p_try IS TRUE AND r.crm_contact_id IS NULL AND (r.last_attempt IS NULL OR r.last_attempt<now()-interval '10 minutes') THEN UPDATE public.pgi_client_admin SET last_attempt=now() WHERE user_id=u.id; attempt:=true; END IF;
RETURN jsonb_build_object('attempt',attempt,'user_id',u.id,'email',lower(u.email),'crm_contact_id',r.crm_contact_id);
END $f$;

CREATE OR REPLACE FUNCTION public.pgi_client_receipt(p_contact text,p_signature text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE u neon_auth."user"%ROWTYPE; k text; expected text; changed integer;
BEGIN SELECT * INTO u FROM neon_auth."user" WHERE id::text=auth.user_id() AND "emailVerified" IS TRUE AND banned IS NOT TRUE AND lower(email)<>'contact.pgi.estate@gmail.com';
IF NOT FOUND OR p_contact IS NULL OR p_contact!~'^[0-9]{1,30}$' OR p_signature IS NULL OR p_signature!~'^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
SELECT secret INTO k FROM public.pgi_crm_receipt_secret WHERE singleton;
expected:=encode(public.hmac(u.id::text||'|'||lower(u.email)||'|'||p_contact,k,'sha256'),'hex');
IF expected IS NULL OR expected<>p_signature THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
UPDATE public.pgi_client_admin SET crm_contact_id=p_contact,crm_synced_at=COALESCE(crm_synced_at,now()) WHERE user_id=u.id AND notice_at IS NOT NULL AND (crm_contact_id IS NULL OR crm_contact_id=p_contact);
GET DIAGNOSTICS changed=ROW_COUNT; IF changed<>1 THEN RAISE EXCEPTION 'receipt_not_saved'; END IF; RETURN jsonb_build_object('saved',true);
END $f$;

CREATE OR REPLACE FUNCTION public.pgi_clients(p_page integer DEFAULT 1,p_filter text DEFAULT 'all',p_search text DEFAULT '') RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE result jsonb;
BEGIN IF NOT public.pgi_is_moderator() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
IF p_page IS NULL OR p_page<1 OR p_page>1000 OR p_filter IS NULL OR p_filter NOT IN ('all','pending','approved','review','unsynced','synced','unverified') OR p_search IS NULL OR length(p_search)>254 THEN RAISE EXCEPTION 'invalid_filter'; END IF;
WITH base AS (SELECT u.id::text AS id, u.email, CASE WHEN u.name<>u.email THEN u.name ELSE NULL END AS name,u."createdAt" AS created_at,u."emailVerified" AS verified,u.banned IS TRUE AS banned,COALESCE(a.review_state,'pending') AS review_state,a.reviewed_at,a.notice_at,a.crm_contact_id,a.crm_synced_at,a.last_attempt,(SELECT count(*) FROM public.pgi_customer_drafts d WHERE d.user_id=u.id::text) AS drafts FROM neon_auth."user" u LEFT JOIN public.pgi_client_admin a ON a.user_id=u.id WHERE lower(u.email)<>'contact.pgi.estate@gmail.com'),
filtered AS (SELECT * FROM base WHERE (p_search='' OR strpos(lower(email),lower(p_search))>0 OR strpos(lower(COALESCE(name,'')),lower(p_search))>0) AND (p_filter='all' OR (p_filter IN ('pending','approved','review') AND verified AND review_state=p_filter) OR (p_filter='unsynced' AND verified AND crm_contact_id IS NULL) OR (p_filter='synced' AND crm_contact_id IS NOT NULL) OR (p_filter='unverified' AND NOT verified))),
paged AS (SELECT * FROM filtered ORDER BY created_at DESC,id LIMIT 25 OFFSET (p_page-1)*25)
SELECT jsonb_build_object('items',COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY created_at DESC,id) FROM paged p),'[]'::jsonb),'total',(SELECT count(*) FROM filtered),'page',p_page,'has_more',(SELECT count(*) FROM filtered)>p_page*25,'counts',(SELECT jsonb_build_object('total',count(*),'verified',count(*) FILTER(WHERE verified),'unverified',count(*) FILTER(WHERE NOT verified),'pending',count(*) FILTER(WHERE verified AND review_state='pending'),'approved',count(*) FILTER(WHERE verified AND review_state='approved'),'review',count(*) FILTER(WHERE verified AND review_state='review'),'synced',count(*) FILTER(WHERE crm_contact_id IS NOT NULL),'unsynced',count(*) FILTER(WHERE verified AND crm_contact_id IS NULL),'notice_missing',count(*) FILTER(WHERE verified AND notice_at IS NULL)) FROM base),
'days',(SELECT jsonb_agg(jsonb_build_object('day',g.day,'registrations',(SELECT count(*) FROM base WHERE verified AND (created_at AT TIME ZONE 'Europe/Paris')::date=g.day)) ORDER BY g.day) FROM (SELECT ((now() AT TIME ZONE 'Europe/Paris')::date-i) AS day FROM generate_series(0,29) AS i) g)) INTO result;
RETURN result; END $f$;

CREATE OR REPLACE FUNCTION public.pgi_client_review(p_id uuid,p_state text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
BEGIN IF NOT public.pgi_is_moderator() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
IF p_state IS NULL OR p_state NOT IN ('pending','approved','review') OR NOT EXISTS(SELECT 1 FROM neon_auth."user" WHERE id=p_id AND "emailVerified" IS TRUE AND banned IS NOT TRUE AND lower(email)<>'contact.pgi.estate@gmail.com') THEN RAISE EXCEPTION 'invalid_client'; END IF;
INSERT INTO public.pgi_client_admin(user_id,review_state,reviewed_at) VALUES(p_id,p_state,now()) ON CONFLICT(user_id) DO UPDATE SET review_state=EXCLUDED.review_state,reviewed_at=EXCLUDED.reviewed_at;
RETURN jsonb_build_object('updated',true); END $f$;

CREATE OR REPLACE FUNCTION public.pgi_client_sync_item(p_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE r jsonb;
BEGIN IF NOT public.pgi_is_moderator() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
SELECT jsonb_build_object('user_id',u.id,'email',lower(u.email),'crm_contact_id',a.crm_contact_id) INTO r FROM neon_auth."user" u JOIN public.pgi_client_admin a ON a.user_id=u.id WHERE u.id=p_id AND u."emailVerified" IS TRUE AND u.banned IS NOT TRUE AND lower(u.email)<>'contact.pgi.estate@gmail.com' AND a.notice_at IS NOT NULL;
IF r IS NULL THEN RAISE EXCEPTION 'client_not_eligible'; END IF; RETURN r; END $f$;

CREATE OR REPLACE FUNCTION public.pgi_client_sync_mark(p_id uuid,p_contact text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE n integer;
BEGIN IF NOT public.pgi_is_moderator() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
IF p_contact IS NULL OR p_contact!~'^[0-9]{1,30}$' THEN RAISE EXCEPTION 'invalid_contact'; END IF;
UPDATE public.pgi_client_admin a SET crm_contact_id=p_contact,crm_synced_at=COALESCE(a.crm_synced_at,now()),last_attempt=now() WHERE a.user_id=p_id AND a.notice_at IS NOT NULL AND (a.crm_contact_id IS NULL OR a.crm_contact_id=p_contact) AND EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id=p_id AND u."emailVerified" IS TRUE AND u.banned IS NOT TRUE AND lower(u.email)<>'contact.pgi.estate@gmail.com');
GET DIAGNOSTICS n=ROW_COUNT; IF n<>1 THEN RAISE EXCEPTION 'receipt_not_saved'; END IF; RETURN jsonb_build_object('saved',true); END $f$;

REVOKE ALL ON FUNCTION public.pgi_client_register(boolean) FROM PUBLIC,anonymous,authenticated;

GRANT EXECUTE ON FUNCTION public.pgi_client_register(boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.pgi_client_receipt(text,text) FROM PUBLIC,anonymous,authenticated;

GRANT EXECUTE ON FUNCTION public.pgi_client_receipt(text,text) TO authenticated;

REVOKE ALL ON FUNCTION public.pgi_clients(integer,text,text) FROM PUBLIC,anonymous,authenticated;

GRANT EXECUTE ON FUNCTION public.pgi_clients(integer,text,text) TO authenticated;

REVOKE ALL ON FUNCTION public.pgi_client_review(uuid,text) FROM PUBLIC,anonymous,authenticated;

GRANT EXECUTE ON FUNCTION public.pgi_client_review(uuid,text) TO authenticated;

REVOKE ALL ON FUNCTION public.pgi_client_sync_item(uuid) FROM PUBLIC,anonymous,authenticated;

GRANT EXECUTE ON FUNCTION public.pgi_client_sync_item(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.pgi_client_sync_mark(uuid,text) FROM PUBLIC,anonymous,authenticated;

GRANT EXECUTE ON FUNCTION public.pgi_client_sync_mark(uuid,text) TO authenticated;
