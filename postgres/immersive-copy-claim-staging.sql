-- A checked key is copied exactly once; a failed/ambiguous copy is held for
-- staff review, never overwritten by retry. Only private backend can claim.
ALTER TABLE pgi_immersive.native_upload ADD COLUMN copy_started_at timestamptz;
CREATE FUNCTION pgi_immersive.claim_checked_copy(p_asset uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pgi_immersive AS $$
DECLARE r pgi_immersive.native_upload%ROWTYPE;
BEGIN
 SELECT * INTO r FROM pgi_immersive.native_upload WHERE id=p_asset FOR UPDATE;
 IF NOT FOUND OR r.state<>'reserved' OR r.copy_started_at IS NOT NULL OR now()>r.expires_at+interval '10 minutes' THEN RAISE EXCEPTION 'copy_not_claimable'; END IF;
 UPDATE pgi_immersive.native_upload SET copy_started_at=now() WHERE id=p_asset;
 RETURN jsonb_build_object('assetId',r.id,'expectedBytes',r.expected_bytes);
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.claim_checked_copy(uuid) FROM PUBLIC,anonymous,authenticated;
DO $guard$
DECLARE f text; a text:='IF r.state<>''reserved'' OR now()>r.expires_at+interval ''10 minutes''';
BEGIN
 SELECT pg_get_functiondef('pgi_immersive.finalize_checked(uuid,int,int,int,int,text)'::regprocedure) INTO STRICT f;
 IF (length(f)-length(replace(f,a,'')))<>length(a) THEN RAISE EXCEPTION 'finalize_anchor_changed'; END IF;
 f:=replace(f,a,'IF r.copy_started_at IS NULL OR r.state<>''reserved'' OR now()>r.expires_at+interval ''10 minutes'''); EXECUTE f;
END $guard$;
CREATE FUNCTION public.pgi_immersive_upload_state(p_asset uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pgi_immersive,auth AS $$
DECLARE actor text:=auth.user_id(); r pgi_immersive.native_upload%ROWTYPE;
BEGIN
 SELECT * INTO r FROM pgi_immersive.native_upload WHERE id=p_asset AND owner_id=actor;
 IF actor IS NULL OR NOT FOUND THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('assetId',r.id,'state',r.state,'expectedBytes',r.expected_bytes,'mediaId',r.media_id,'copyStarted',r.copy_started_at IS NOT NULL);
END $$;
REVOKE ALL ON FUNCTION public.pgi_immersive_upload_state(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION public.pgi_immersive_upload_state(uuid) TO authenticated;
