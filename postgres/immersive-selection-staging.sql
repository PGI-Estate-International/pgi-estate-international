-- Production-like QA only. Explicit selection is not a payment, does not alter the
-- existing cart automatically, and cannot put an unreviewed medium on sale.
CREATE TABLE pgi_immersive.draft_selection (
 draft_id uuid NOT NULL REFERENCES public.pgi_customer_drafts(id) ON DELETE RESTRICT,
 sku text NOT NULL CHECK(sku IN ('immersive_video','immersive_360','immersive_3d','immersive_pack')),
 media_ids uuid[] NOT NULL CHECK(cardinality(media_ids) = CASE sku WHEN 'immersive_pack' THEN 3 ELSE 1 END),
 price_eur_minor integer NOT NULL CHECK(price_eur_minor=CASE sku WHEN 'immersive_video' THEN 290 WHEN 'immersive_360' THEN 490 WHEN 'immersive_3d' THEN 690 WHEN 'immersive_pack' THEN 990 END),
 duration_days integer NOT NULL CHECK(duration_days IN (30,90,180)),
 selected_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(draft_id,sku)
);
ALTER TABLE pgi_immersive.draft_selection ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pgi_immersive.draft_selection FROM PUBLIC, anonymous, authenticated;
CREATE FUNCTION public.pgi_immersive_select(p_draft uuid,p_sku text,p_media_ids uuid[],p_remove boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive,auth AS $$
DECLARE actor text:=auth.user_id(); days integer; amount integer; k text[]; selected uuid[]; countk int;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.pgi_customer_drafts d WHERE d.id=p_draft AND d.user_id=actor) THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 k:=CASE p_sku WHEN 'immersive_video' THEN ARRAY['video'] WHEN 'immersive_360' THEN ARRAY['360'] WHEN 'immersive_3d' THEN ARRAY['3d'] WHEN 'immersive_pack' THEN ARRAY['video','360','3d'] ELSE NULL END;
 amount:=CASE p_sku WHEN 'immersive_video' THEN 290 WHEN 'immersive_360' THEN 490 WHEN 'immersive_3d' THEN 690 WHEN 'immersive_pack' THEN 990 ELSE NULL END;
 IF k IS NULL OR p_remove IS NULL THEN RAISE EXCEPTION 'invalid_selection' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('pgi_cart:'||actor,0));
 IF EXISTS(SELECT 1 FROM pgi_ops.stripe_checkout_orders o WHERE o.user_id=actor AND (o.state IN ('session_open','pending_payment','paid_verified','review_required') OR o.state='reserved' AND o.expires_at>now())) THEN RAISE EXCEPTION 'payment_already_open'; END IF;
 IF p_remove THEN DELETE FROM pgi_immersive.draft_selection WHERE draft_id=p_draft AND sku=p_sku;RETURN jsonb_build_object('sku',p_sku,'selected',false);END IF;
 SELECT publication_days INTO days FROM public.pgi_customer_drafts WHERE id=p_draft;
 IF days IS NULL OR days NOT IN (30,90,180) OR p_media_ids IS NULL OR cardinality(p_media_ids)<>cardinality(k) OR (SELECT count(DISTINCT id) FROM unnest(p_media_ids) z(id))<>cardinality(k) THEN RAISE EXCEPTION 'invalid_selection' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pgi_ops.offer_catalog c WHERE c.code=p_sku AND c.defined AND c.amount_minor=amount AND c.service_kind='immersive') THEN RAISE EXCEPTION 'offer_not_defined'; END IF;
 SELECT array_agg(id ORDER BY kind,id),count(DISTINCT kind) INTO selected,countk FROM pgi_immersive.media_revision WHERE draft_id=p_draft AND id=ANY(p_media_ids) AND review_state='approved' AND available AND rights_confirmed AND kind=ANY(k);
 IF cardinality(selected) IS DISTINCT FROM cardinality(k) OR countk<>cardinality(k) THEN RAISE EXCEPTION 'media_not_approved'; END IF;
 IF EXISTS(SELECT 1 FROM pgi_immersive.draft_selection WHERE draft_id=p_draft AND sku<>p_sku AND (sku='immersive_pack' OR p_sku='immersive_pack')) THEN RAISE EXCEPTION 'pack_overlap' USING ERRCODE='22023'; END IF;
 INSERT INTO pgi_immersive.draft_selection(draft_id,sku,media_ids,price_eur_minor,duration_days) VALUES(p_draft,p_sku,selected,amount,days) ON CONFLICT(draft_id,sku) DO UPDATE SET media_ids=excluded.media_ids,price_eur_minor=excluded.price_eur_minor,duration_days=excluded.duration_days,selected_at=now();
 RETURN jsonb_build_object('sku',p_sku,'selected',true,'amountMinor',amount,'currency','EUR','durationDays',days,'paymentRequired',true);
END $$;
REVOKE ALL ON FUNCTION public.pgi_immersive_select(uuid,text,uuid[],boolean) FROM PUBLIC, anonymous, authenticated;
GRANT EXECUTE ON FUNCTION public.pgi_immersive_select(uuid,text,uuid[],boolean) TO authenticated;
-- Empty string deliberately allows an old cart (no immersive selection) to retain its old revision.
CREATE FUNCTION pgi_immersive.selection_digest(p_draft uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pgi_immersive AS $$
 SELECT coalesce(encode(sha256(convert_to(string_agg(sku||':'||media_ids::text||':'||price_eur_minor::text||':'||duration_days::text,'|' ORDER BY sku),'UTF8')),'hex'),'') FROM pgi_immersive.draft_selection WHERE draft_id=p_draft;
$$;
REVOKE ALL ON FUNCTION pgi_immersive.selection_digest(uuid) FROM PUBLIC, anonymous, authenticated;
