-- Cloudflare advisory precheck only; no publication privileges. A secret hash must be provisioned privately.
BEGIN;
CREATE TABLE IF NOT EXISTS pgi_ops.edge_precheck_key (singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), token_hash text NOT NULL CHECK(token_hash ~ '^[0-9a-f]{64}$'));

CREATE TABLE IF NOT EXISTS pgi_ops.edge_precheck (
 submission_id uuid NOT NULL, revision text NOT NULL CHECK(revision ~ '^[0-9a-f]{64}$'),
 reserved_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz,
 status text NOT NULL DEFAULT 'reserved' CHECK(status IN ('reserved','completed','deferred','failed')),
 result jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(result)='object' AND octet_length(result::text)<=10000),
 PRIMARY KEY(submission_id,revision)
);

CREATE INDEX IF NOT EXISTS pgi_ops_edge_precheck_day ON pgi_ops.edge_precheck(reserved_at);

REVOKE ALL ON pgi_ops.edge_precheck_key,pgi_ops.edge_precheck FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.pgi_edge_precheck_claim(p_token text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 DECLARE q record; 
 BEGIN
 IF p_token IS NULL OR length(p_token)<>64 OR NOT EXISTS(SELECT 1 FROM pgi_ops.edge_precheck_key WHERE singleton AND token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(86132021);
 IF (SELECT count(*) FROM pgi_ops.edge_precheck WHERE reserved_at>=date_trunc('day',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')>=5 THEN RETURN jsonb_build_object('state','quota'); END IF;
 SELECT v.* INTO q FROM pgi_ops.review_queue v WHERE NOT EXISTS(SELECT 1 FROM pgi_ops.edge_precheck p WHERE p.submission_id=v.submission_id AND p.revision=v.revision) AND NOT EXISTS(SELECT 1 FROM pgi_ops.review_log r WHERE r.submission_id=v.submission_id AND r.revision=v.revision) ORDER BY v.requested_at LIMIT 1;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','idle'); END IF;
 INSERT INTO pgi_ops.edge_precheck(submission_id,revision) VALUES(q.submission_id,q.revision);
 RETURN jsonb_build_object('state','claimed','id',q.submission_id,'revision',q.revision,'country',q.country,'type',q.type,'transaction',q.transaction_type,'currency',q.currency,'price_minor',q.price_minor,'area_m2',q.area_m2,'title',q.title,'description',q.description,'photo_count',cardinality(q.photo_slots),'policy_ready',q.policy_ready);
 END $fn$;

CREATE OR REPLACE FUNCTION public.pgi_edge_precheck_finish(p_token text,p_id uuid,p_revision text,p_status text,p_result jsonb) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
 DECLARE n integer;
 BEGIN
 IF p_token IS NULL OR length(p_token)<>64 OR NOT EXISTS(SELECT 1 FROM pgi_ops.edge_precheck_key WHERE singleton AND token_hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')) THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
 IF p_status IS NULL OR p_status NOT IN ('completed','deferred','failed') OR p_result IS NULL OR jsonb_typeof(p_result)<>'object' OR octet_length(p_result::text)>10000 THEN RAISE EXCEPTION 'invalid_result' USING ERRCODE='22023'; END IF;
 UPDATE pgi_ops.edge_precheck SET status=p_status,result=p_result,completed_at=now() WHERE submission_id=p_id AND revision=p_revision AND status='reserved';
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN jsonb_build_object('saved',n=1);
 END $fn$;

REVOKE ALL ON FUNCTION public.pgi_edge_precheck_claim(text),public.pgi_edge_precheck_finish(text,uuid,text,text,jsonb) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.pgi_edge_precheck_claim(text),public.pgi_edge_precheck_finish(text,uuid,text,text,jsonb) TO anonymous;
COMMIT;
