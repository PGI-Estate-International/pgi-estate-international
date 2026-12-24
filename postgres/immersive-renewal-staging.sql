-- QA only. A recorded preference is not a debit authorization or an active subscription.
-- The actual renewed order must be created/paid independently with the confirmed choices.
CREATE FUNCTION public.pgi_immersive_renewal_choice(p_draft uuid,p_sku text,p_requested boolean,p_amount integer,p_duration integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pgi_immersive,auth AS $$
DECLARE actor text:=auth.user_id(); days integer; amount integer;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.pgi_customer_drafts d WHERE d.id=p_draft AND d.user_id=actor) THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 amount:=CASE p_sku WHEN 'immersive_video' THEN 290 WHEN 'immersive_360' THEN 490 WHEN 'immersive_3d' THEN 690 WHEN 'immersive_pack' THEN 990 ELSE NULL END;
 SELECT publication_days INTO days FROM public.pgi_customer_drafts WHERE id=p_draft;
 IF amount IS NULL OR p_requested IS NULL OR p_amount IS DISTINCT FROM amount OR p_duration IS DISTINCT FROM days OR p_duration NOT IN (30,90,180) THEN RAISE EXCEPTION 'invalid_renewal_terms' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('pgi-immersive-renewal:'||p_draft::text,0));
 IF p_requested AND EXISTS(SELECT 1 FROM pgi_immersive.renewal_choice r WHERE r.draft_id=p_draft AND r.requested AND r.sku<>p_sku AND (r.sku='immersive_pack' OR p_sku='immersive_pack')) THEN RAISE EXCEPTION 'pack_overlap' USING ERRCODE='22023'; END IF;
 INSERT INTO pgi_immersive.renewal_choice(draft_id,sku,requested,unit_eur_minor,duration_days,consent_version) VALUES(p_draft,p_sku,p_requested,amount,days,'immersive-choice-v1')
 ON CONFLICT(draft_id,sku) DO UPDATE SET requested=excluded.requested,unit_eur_minor=excluded.unit_eur_minor,duration_days=excluded.duration_days,consent_version=excluded.consent_version,consent_at=now();
 RETURN jsonb_build_object('sku',p_sku,'requested',p_requested,'amountMinor',amount,'currency','EUR','durationDays',days,'paymentRequired',true);
END $$;
REVOKE ALL ON FUNCTION public.pgi_immersive_renewal_choice(uuid,text,boolean,integer,integer) FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION public.pgi_immersive_renewal_choice(uuid,text,boolean,integer,integer) TO authenticated;
