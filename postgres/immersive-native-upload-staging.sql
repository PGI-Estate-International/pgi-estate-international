-- Production-like QA only. Direct storage is separately quota-isolated; no media
-- bytes pass through the Cloudflare CDN. No existing public listing changes.
DO $guard$
DECLARE f text; a text; c text;
BEGIN
 SELECT pg_get_constraintdef(oid) INTO STRICT c FROM pg_constraint WHERE conrelid='pgi_immersive.media_revision'::regclass AND conname='media_revision_check';
 IF c <> 'CHECK ((((kind = ''video''::text) AND (provider = ''youtube''::text) AND (provider_id ~ ''^[A-Za-z0-9_-]{11}$''::text)) OR ((kind = ''360''::text) AND (provider = ''kuula''::text) AND (provider_id ~ ''^[A-Za-z0-9_-]{4,24}$''::text)) OR ((kind = ''3d''::text) AND (provider = ''matterport''::text) AND (provider_id ~ ''^[A-Za-z0-9]{8,20}$''::text))))' THEN RAISE EXCEPTION 'media_provider_constraint_changed'; END IF;
 ALTER TABLE pgi_immersive.media_revision DROP CONSTRAINT media_revision_check,
 ADD CONSTRAINT media_revision_check CHECK((kind='video' AND provider='youtube' AND provider_id ~ '^[A-Za-z0-9_-]{11}$') OR
 (kind='360' AND provider='kuula' AND provider_id ~ '^[A-Za-z0-9_-]{4,24}$') OR
 (kind='3d' AND provider='matterport' AND provider_id ~ '^[A-Za-z0-9]{8,20}$') OR
 (kind='video' AND provider='native' AND provider_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'));
 SELECT pg_get_functiondef('public.pgi_immersive_submit_candidate(uuid,text,text,text,boolean,integer)'::regprocedure) INTO STRICT f;
 a:='IF p_rights IS DISTINCT FROM true OR p_kind NOT IN';
 IF (length(f)-length(replace(f,a,'')))<>length(a) THEN RAISE EXCEPTION 'candidate_anchor_changed'; END IF;
 f:=replace(f,a,'IF p_provider IS NULL OR p_provider NOT IN (''youtube'',''kuula'',''matterport'') OR p_rights IS DISTINCT FROM true OR p_kind NOT IN'); EXECUTE f;
END $guard$;
CREATE TABLE pgi_immersive.native_upload (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 draft_id uuid NOT NULL REFERENCES public.pgi_customer_drafts(id) ON DELETE RESTRICT,
 owner_id text NOT NULL,
 rights_confirmed boolean NOT NULL CHECK(rights_confirmed),
 expected_bytes integer NOT NULL CHECK(expected_bytes BETWEEN 1 AND 12582912),
 reserved_bytes bigint NOT NULL CHECK(reserved_bytes=2*expected_bytes),
 declared_duration integer NOT NULL CHECK(declared_duration BETWEEN 1 AND 60),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '120 seconds',
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','checked','rejected','cleanup_confirmed')),
 actual_bytes integer,
 actual_duration integer,
 width integer,
 height integer,
 object_etag text,
 media_id uuid UNIQUE REFERENCES pgi_immersive.media_revision(id) ON DELETE RESTRICT,
 checked_at timestamptz,
 CHECK(state<>'checked' OR (actual_bytes=expected_bytes AND actual_duration BETWEEN 1 AND 60 AND width BETWEEN 1 AND 1920 AND height BETWEEN 1 AND 1920 AND least(width,height)<=1080 AND object_etag IS NOT NULL AND media_id IS NOT NULL AND checked_at IS NOT NULL))
);
CREATE INDEX pgi_immersive_native_owner ON pgi_immersive.native_upload(owner_id,created_at);
ALTER TABLE pgi_immersive.native_upload ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pgi_immersive.native_upload FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION public.pgi_immersive_request_upload(p_draft uuid,p_bytes integer,p_duration integer,p_rights boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pgi_immersive,auth AS $$
DECLARE actor text:=auth.user_id(); r pgi_immersive.native_upload%ROWTYPE;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.pgi_customer_drafts WHERE id=p_draft AND user_id=actor) THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 IF p_rights IS DISTINCT FROM true OR p_bytes IS NULL OR p_bytes NOT BETWEEN 1 AND 12582912 OR p_duration IS NULL OR p_duration NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'invalid_upload' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('pgi-immersive-storage',0));
 IF (SELECT count(*) FROM pgi_immersive.native_upload WHERE owner_id=actor AND state='reserved' AND expires_at>now())>=2 OR (SELECT count(*) FROM pgi_immersive.native_upload WHERE owner_id=actor AND created_at>=now()-interval '24 hours')>=6 THEN RAISE EXCEPTION 'upload_rate_limit'; END IF;
 IF coalesce((SELECT sum(reserved_bytes) FROM pgi_immersive.native_upload WHERE state<>'cleanup_confirmed'),0)+2*p_bytes>2000000000 THEN RAISE EXCEPTION 'storage_budget'; END IF;
 INSERT INTO pgi_immersive.native_upload(draft_id,owner_id,rights_confirmed,expected_bytes,reserved_bytes,declared_duration) VALUES(p_draft,actor,true,p_bytes,2*p_bytes,p_duration) RETURNING * INTO r;
 RETURN jsonb_build_object('assetId',r.id,'expectedBytes',r.expected_bytes,'expiresAt',r.expires_at);
END $$;
REVOKE ALL ON FUNCTION public.pgi_immersive_request_upload(uuid,integer,integer,boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION public.pgi_immersive_request_upload(uuid,integer,integer,boolean) TO authenticated;
-- Staff/backend only, after validating bytes of the immutable checked object.
-- The staging object may remain mutable until expiration; it is never served.
CREATE FUNCTION pgi_immersive.finalize_checked(p_asset uuid,p_bytes int,p_duration int,p_width int,p_height int,p_etag text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pgi_immersive AS $$
DECLARE r pgi_immersive.native_upload%ROWTYPE; mid uuid;
BEGIN
 SELECT * INTO r FROM pgi_immersive.native_upload WHERE id=p_asset FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'upload_missing'; END IF;
 IF r.state='checked' THEN
  IF (r.actual_bytes,r.actual_duration,r.width,r.height,r.object_etag) IS DISTINCT FROM (p_bytes,p_duration,p_width,p_height,p_etag) THEN RAISE EXCEPTION 'checked_revision_immutable'; END IF; RETURN r.media_id;
 END IF;
 IF r.state<>'reserved' OR now()>r.expires_at+interval '10 minutes' OR p_bytes IS DISTINCT FROM r.expected_bytes OR p_duration IS NULL OR p_duration NOT BETWEEN 1 AND 60 OR p_width IS NULL OR p_height IS NULL OR p_width NOT BETWEEN 1 AND 1920 OR p_height NOT BETWEEN 1 AND 1920 OR least(p_width,p_height)>1080 OR p_etag IS NULL OR p_etag !~ '^[A-Za-z0-9"-]{1,128}$' THEN RAISE EXCEPTION 'invalid_checked_object'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('pgi-immersive:'||r.draft_id::text||':video',0));
 IF (SELECT count(*) FROM pgi_immersive.media_revision WHERE draft_id=r.draft_id AND kind='video')>=12 THEN RAISE EXCEPTION 'media_revision_limit'; END IF;
 INSERT INTO pgi_immersive.media_revision(draft_id,kind,provider,provider_id,rights_confirmed,duration_seconds) VALUES(r.draft_id,'video','native',r.id::text,true,p_duration) RETURNING id INTO mid;
 UPDATE pgi_immersive.native_upload SET state='checked',actual_bytes=p_bytes,actual_duration=p_duration,width=p_width,height=p_height,object_etag=p_etag,media_id=mid,checked_at=now() WHERE id=p_asset;
 RETURN mid;
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.finalize_checked(uuid,int,int,int,int,text) FROM PUBLIC,anonymous,authenticated;
DO $guard$
DECLARE f text; a text:='UPDATE pgi_immersive.media_revision SET review_state=';
BEGIN
 SELECT pg_get_functiondef('pgi_immersive.review_candidate(uuid,boolean,integer,boolean)'::regprocedure) INTO STRICT f;
 IF (length(f)-length(replace(f,a,'')))<>length(a) THEN RAISE EXCEPTION 'review_anchor_changed'; END IF;
 f:=replace(f,a,'IF p_approve AND rowm.provider=''native'' AND NOT EXISTS(SELECT 1 FROM pgi_immersive.native_upload WHERE media_id=rowm.id AND state=''checked'' AND actual_duration=p_verified_duration AND id::text=rowm.provider_id) THEN RAISE EXCEPTION ''checked_object_required''; END IF; '||a); EXECUTE f;
END $guard$;
CREATE TABLE pgi_immersive.media_usage_snapshot(month date PRIMARY KEY,provider_bytes bigint NOT NULL CHECK(provider_bytes>=0),checked_at timestamptz NOT NULL);
CREATE TABLE pgi_immersive.view_budget(month date PRIMARY KEY,reserved_bytes bigint NOT NULL CHECK(reserved_bytes>=0));
ALTER TABLE pgi_immersive.media_usage_snapshot ENABLE ROW LEVEL SECURITY;
ALTER TABLE pgi_immersive.view_budget ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pgi_immersive.media_usage_snapshot,pgi_immersive.view_budget FROM PUBLIC,anonymous,authenticated;
-- Reserve budget on each authorized public click. Conservative 2x file size.
-- If provider snapshot does not exist or is stale, fail closed. No client direct grant.
CREATE FUNCTION pgi_immersive.reserve_native_view(p_listing uuid,p_asset uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pgi_immersive AS $$
DECLARE r pgi_immersive.native_upload%ROWTYPE; m date:=date_trunc('month',now() AT TIME ZONE 'UTC')::date; u pgi_immersive.media_usage_snapshot%ROWTYPE; b bigint;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.pgi_immersive_public(p_listing)) x WHERE x->>'kind'='video' AND x->>'provider'='native' AND x->>'providerId'=p_asset::text) THEN RAISE EXCEPTION 'not_public'; END IF;
 SELECT * INTO r FROM pgi_immersive.native_upload WHERE id=p_asset AND state='checked';
 IF NOT FOUND THEN RAISE EXCEPTION 'object_not_checked'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('pgi-immersive-view:'||m::text,0));
 SELECT * INTO u FROM pgi_immersive.media_usage_snapshot WHERE month=m AND checked_at>=now()-interval '1 hour' AND checked_at<=now();
 IF NOT FOUND THEN RAISE EXCEPTION 'usage_snapshot_stale'; END IF;
 SELECT reserved_bytes INTO b FROM pgi_immersive.view_budget WHERE month=m;
 b:=greatest(coalesce(b,0),u.provider_bytes)+2*r.actual_bytes;
 IF b>3500000000 THEN RAISE EXCEPTION 'view_budget'; END IF;
 INSERT INTO pgi_immersive.view_budget(month,reserved_bytes) VALUES(m,b) ON CONFLICT(month) DO UPDATE SET reserved_bytes=excluded.reserved_bytes;
 RETURN jsonb_build_object('assetId',r.id,'bytes',r.actual_bytes,'etag',r.object_etag);
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.reserve_native_view(uuid,uuid) FROM PUBLIC,anonymous,authenticated;
