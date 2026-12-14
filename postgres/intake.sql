CREATE SCHEMA pgi_intake;

CREATE TABLE pgi_intake.requests (id uuid PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), payload jsonb NOT NULL CHECK(octet_length(payload::text)<=24000), status text NOT NULL DEFAULT 'pending_verification' CHECK(status IN ('pending_verification','verified','rejected','transferred')));

CREATE TABLE pgi_intake.daily_limits (day date NOT NULL, fingerprint text NOT NULL, hits integer NOT NULL CHECK(hits>0), PRIMARY KEY(day,fingerprint));

CREATE INDEX requests_created ON pgi_intake.requests(created_at DESC);

CREATE FUNCTION pgi_intake.submit(p_id uuid,p_fingerprint text,p_payload jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pgi_intake AS $$
DECLARE d date := (now() AT TIME ZONE 'UTC')::date; prev jsonb; n integer;
BEGIN
 IF p_fingerprint !~ '^[a-f0-9]{64}$' OR jsonb_typeof(p_payload)<>'object' OR octet_length(p_payload::text)>24000 OR p_payload->>'consent' IS DISTINCT FROM 'true' OR coalesce(p_payload->>'country','') NOT IN ('AD','AT','AU','BE','BG','BR','CA','CH','CY','CZ','DE','DK','EE','ES','FI','FR','GB','GR','HR','HU','IE','IL','IS','IT','LI','LT','LU','LV','MC','MT','MX','NL','NO','NZ','PL','PT','RO','SE','SI','SK','SM','US','VA') OR length(trim(coalesce(p_payload->>'email',''))) NOT BETWEEN 5 AND 254 OR length(trim(coalesce(p_payload->>'title',''))) NOT BETWEEN 1 AND 150 OR length(trim(coalesce(p_payload->>'description',''))) NOT BETWEEN 1 AND 12000 OR length(trim(coalesce(p_payload->>'city',''))) NOT BETWEEN 1 AND 150 THEN RETURN jsonb_build_object('status','invalid'); END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('pgi-intake:'||d::text,0));
 SELECT payload INTO prev FROM pgi_intake.requests WHERE id=p_id;
 IF FOUND THEN IF prev=p_payload THEN RETURN jsonb_build_object('status','pending_verification','id',p_id); ELSE RETURN jsonb_build_object('status','conflict'); END IF; END IF;
 SELECT hits INTO n FROM pgi_intake.daily_limits WHERE day=d AND fingerprint='global';
 IF coalesce(n,0)>=100 THEN RETURN jsonb_build_object('status','limit'); END IF;
 SELECT hits INTO n FROM pgi_intake.daily_limits WHERE day=d AND fingerprint=p_fingerprint;
 IF coalesce(n,0)>=5 THEN RETURN jsonb_build_object('status','limit'); END IF;
 INSERT INTO pgi_intake.daily_limits(day,fingerprint,hits) VALUES(d,'global',1),(d,p_fingerprint,1) ON CONFLICT(day,fingerprint) DO UPDATE SET hits=pgi_intake.daily_limits.hits+1;
 INSERT INTO pgi_intake.requests(id,payload) VALUES(p_id,p_payload);
 RETURN jsonb_build_object('status','pending_verification','id',p_id);
END; $$;

REVOKE ALL ON SCHEMA pgi_intake FROM PUBLIC;

REVOKE ALL ON FUNCTION pgi_intake.submit(uuid,text,jsonb) FROM PUBLIC;

-- Provision pgi_intake_runtime LOGIN with a strong secret out of band before grants; never commit its password.

GRANT CONNECT ON DATABASE neondb TO pgi_intake_runtime;

GRANT USAGE ON SCHEMA pgi_intake TO pgi_intake_runtime;

GRANT EXECUTE ON FUNCTION pgi_intake.submit(uuid,text,jsonb) TO pgi_intake_runtime;

ALTER ROLE pgi_intake_runtime SET statement_timeout='5s';