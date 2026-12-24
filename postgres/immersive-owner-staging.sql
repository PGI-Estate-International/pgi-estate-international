-- QA only. The client can add a candidate; moderation/payment/publication stay server-controlled.
CREATE FUNCTION public.pgi_immersive_submit_candidate(p_draft uuid,p_kind text,p_provider text,p_provider_id text,p_rights boolean,p_duration integer DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pgi_immersive,auth AS $$
DECLARE actor text:=auth.user_id(); mid uuid; existing record;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.pgi_customer_drafts d WHERE d.id=p_draft AND d.user_id=actor) THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 IF p_rights IS DISTINCT FROM true OR p_kind NOT IN ('video','360','3d') OR p_provider_id IS NULL OR p_provider_id='' OR length(p_provider_id)>24 OR (p_kind='video' AND (p_duration IS NULL OR p_duration NOT BETWEEN 1 AND 60)) OR (p_kind<>'video' AND p_duration IS NOT NULL) THEN RAISE EXCEPTION 'invalid_media_candidate' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('pgi-immersive:'||p_draft::text||':'||p_kind,0));
 SELECT id,review_state INTO existing FROM pgi_immersive.media_revision WHERE draft_id=p_draft AND kind=p_kind AND provider=p_provider AND provider_id=p_provider_id AND review_state IN ('pending','approved') AND duration_seconds IS NOT DISTINCT FROM p_duration ORDER BY created_at DESC LIMIT 1;
 IF FOUND THEN RETURN jsonb_build_object('id',existing.id,'state',existing.review_state,'duplicate',true); END IF;
 IF (SELECT count(*) FROM pgi_immersive.media_revision WHERE draft_id=p_draft AND kind=p_kind)>=12 THEN RAISE EXCEPTION 'media_revision_limit' USING ERRCODE='22023'; END IF;
 INSERT INTO pgi_immersive.media_revision(draft_id,kind,provider,provider_id,rights_confirmed,duration_seconds) VALUES(p_draft,p_kind,p_provider,p_provider_id,true,p_duration) RETURNING id INTO mid;
 RETURN jsonb_build_object('id',mid,'state','pending','duplicate',false);
END $$;
REVOKE ALL ON FUNCTION public.pgi_immersive_submit_candidate(uuid,text,text,text,boolean,integer) FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION public.pgi_immersive_submit_candidate(uuid,text,text,text,boolean,integer) TO authenticated;
CREATE FUNCTION public.pgi_immersive_draft_candidates(p_draft uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pgi_immersive,auth AS $$
DECLARE actor text:=auth.user_id(); data jsonb;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.pgi_customer_drafts d WHERE d.id=p_draft AND d.user_id=actor) THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'kind',m.kind,'provider',m.provider,'providerId',m.provider_id,'state',m.review_state,'durationSeconds',m.duration_seconds,'available',m.available,'createdAt',m.created_at) ORDER BY m.created_at DESC),'[]'::jsonb) INTO data FROM pgi_immersive.media_revision m WHERE m.draft_id=p_draft AND m.review_state<>'withdrawn';
 RETURN data;
END $$;
REVOKE ALL ON FUNCTION public.pgi_immersive_draft_candidates(uuid) FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION public.pgi_immersive_draft_candidates(uuid) TO authenticated;
-- Private staff action. A reviewer verifies content, rights, availability and actual
-- duration outside the submitter's assertion; unverified/unavailable stays rejected.
CREATE FUNCTION pgi_immersive.review_candidate(p_media uuid,p_approve boolean,p_verified_duration integer,p_available boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pgi_immersive AS $$
DECLARE rowm pgi_immersive.media_revision%ROWTYPE;
BEGIN
 SELECT * INTO rowm FROM pgi_immersive.media_revision WHERE id=p_media FOR UPDATE;
 IF NOT FOUND OR rowm.review_state<>'pending' OR p_approve IS NULL OR p_available IS NULL THEN RAISE EXCEPTION 'not_reviewable'; END IF;
 IF p_approve AND (NOT p_available OR NOT rowm.rights_confirmed OR (rowm.kind='video' AND (p_verified_duration IS NULL OR p_verified_duration NOT BETWEEN 1 AND 60)) OR (rowm.kind<>'video' AND p_verified_duration IS NOT NULL)) THEN RAISE EXCEPTION 'validation_required' USING ERRCODE='22023'; END IF;
 UPDATE pgi_immersive.media_revision SET review_state=CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,reviewed_at=now(),available=p_approve AND p_available,duration_seconds=CASE WHEN p_approve THEN p_verified_duration ELSE duration_seconds END WHERE id=p_media;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.review_candidate(uuid,boolean,integer,boolean) FROM PUBLIC, anonymous, authenticated;
