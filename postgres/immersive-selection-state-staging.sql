-- Production-like QA only, authenticated owner projection with no order/payment identities.
CREATE FUNCTION public.pgi_immersive_selection_state(p_draft uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pgi_immersive,auth AS $$
DECLARE actor text:=auth.user_id(); selected jsonb; total integer; ready boolean;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.pgi_customer_drafts d WHERE d.id=p_draft AND d.user_id=actor) THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('sku',x.sku,'mediaIds',x.media_ids,'amountMinor',x.price_eur_minor,'durationDays',x.duration_days) ORDER BY x.sku),'[]'::jsonb),coalesce(sum(x.price_eur_minor),0)::int,coalesce(bool_and(c.checkout_enabled IS TRUE AND c.defined IS TRUE AND c.amount_minor=x.price_eur_minor AND x.duration_days=(SELECT publication_days FROM public.pgi_customer_drafts WHERE id=p_draft) AND (SELECT count(*) FROM pgi_immersive.media_revision m WHERE m.id=ANY(x.media_ids) AND m.draft_id=p_draft AND m.review_state='approved' AND m.available AND m.rights_confirmed)=cardinality(x.media_ids)),false) INTO selected,total,ready FROM pgi_immersive.draft_selection x LEFT JOIN pgi_ops.offer_catalog c ON c.code=x.sku AND c.service_kind='immersive' WHERE x.draft_id=p_draft;
 RETURN jsonb_build_object('items',selected,'totalMinor',total,'currency','EUR','ready',ready);
END $$;
REVOKE ALL ON FUNCTION public.pgi_immersive_selection_state(uuid) FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION public.pgi_immersive_selection_state(uuid) TO authenticated;
