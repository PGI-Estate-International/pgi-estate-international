-- QA only. No live catalogue changes and no provider API calls.
-- Bind after authoritative reservation, within the same transaction. The existing
-- reservation/finalization routines must explicitly call this adapter before activation.
CREATE OR REPLACE FUNCTION pgi_immersive.freeze_line(p_line uuid,p_media_ids uuid[]) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive AS $$
DECLARE l pgi_ops.stripe_checkout_order_lines%ROWTYPE; o pgi_ops.stripe_checkout_orders%ROWTYPE; dr uuid; allowed text[]; expected int; n int; prior int; amount int;
BEGIN
 SELECT * INTO l FROM pgi_ops.stripe_checkout_order_lines WHERE id=p_line;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_checkout_line'; END IF;
 SELECT * INTO o FROM pgi_ops.stripe_checkout_orders WHERE id=l.order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_checkout_order'; END IF;
 SELECT * INTO l FROM pgi_ops.stripe_checkout_order_lines WHERE id=p_line AND order_id=o.id FOR UPDATE;
 IF NOT FOUND OR o.state<>'reserved' OR o.currency<>'EUR' OR o.expires_at<=now() THEN RAISE EXCEPTION 'reservation_not_open'; END IF;
 allowed:=CASE l.offer_code WHEN 'immersive_video' THEN ARRAY['video'] WHEN 'immersive_360' THEN ARRAY['360'] WHEN 'immersive_3d' THEN ARRAY['3d'] WHEN 'immersive_pack' THEN ARRAY['video','360','3d'] ELSE NULL END;
 amount:=CASE l.offer_code WHEN 'immersive_video' THEN 290 WHEN 'immersive_360' THEN 490 WHEN 'immersive_3d' THEN 690 WHEN 'immersive_pack' THEN 990 ELSE NULL END;
 IF allowed IS NULL OR l.quantity<>1 OR l.unit_minor<>amount OR l.unit_reference_eur_minor<>amount OR l.duration_days IS NULL OR l.duration_days NOT IN (30,90,180) OR p_media_ids IS NULL THEN RAISE EXCEPTION 'invalid_immersive_line' USING ERRCODE='22023'; END IF;
 expected:=cardinality(allowed);
 IF cardinality(p_media_ids)<>expected OR (SELECT count(DISTINCT id) FROM unnest(p_media_ids) AS z(id))<>expected THEN RAISE EXCEPTION 'invalid_media_selection' USING ERRCODE='22023'; END IF;
 dr:=l.draft_id;
 IF dr IS NULL AND l.option_order_id IS NOT NULL THEN
  SELECT s.draft_id INTO dr FROM pgi_ops.listing_option_orders lo JOIN public.pgi_listing_submissions s ON s.listing_id=lo.listing_id AND s.state='approved' WHERE lo.id=l.option_order_id AND lo.user_id=o.user_id AND s.user_id=o.user_id AND lo.offer_code=l.offer_code;
 END IF;
 IF dr IS NULL OR NOT EXISTS(SELECT 1 FROM public.pgi_customer_drafts d WHERE d.id=dr AND d.user_id=o.user_id) THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 -- A pack or individual SKU may be selected, but no duplicated kinds for one listing in one order.
 -- Reservations must serialize on the same draft across different orders as well.
 PERFORM pg_advisory_xact_lock(hashtextextended('pgi-immersive-order:'||dr::text,0));
 SELECT count(*) INTO n FROM pgi_immersive.media_revision m WHERE id=ANY(p_media_ids) AND draft_id=dr AND kind=ANY(allowed) AND review_state='approved' AND available AND rights_confirmed;
 IF n<>expected OR (SELECT count(DISTINCT kind) FROM pgi_immersive.media_revision WHERE id=ANY(p_media_ids))<>expected THEN RAISE EXCEPTION 'media_not_approved'; END IF;
 SELECT count(*) INTO prior FROM pgi_immersive.order_media WHERE line_id=l.id;
 IF prior>0 THEN
  IF prior=expected AND (SELECT count(*) FROM pgi_immersive.order_media WHERE line_id=l.id AND media_id=ANY(p_media_ids))=expected THEN RETURN true; END IF;
  RAISE EXCEPTION 'immutable_selection_conflict';
 END IF;
 IF EXISTS(SELECT 1 FROM pgi_immersive.order_media om JOIN pgi_immersive.media_revision m ON m.id=om.media_id JOIN pgi_ops.stripe_checkout_order_lines x ON x.id=om.line_id JOIN pgi_ops.stripe_checkout_orders y ON y.id=x.order_id WHERE m.draft_id=dr AND m.kind=ANY(allowed) AND y.id<>o.id AND (y.state IN ('pending_payment','paid_verified') OR y.state IN ('reserved','session_open') AND y.expires_at>now())) THEN RAISE EXCEPTION 'media_already_reserved'; END IF;
 IF EXISTS(SELECT 1 FROM pgi_immersive.order_media om JOIN pgi_immersive.media_revision m ON m.id=om.media_id JOIN pgi_ops.stripe_checkout_order_lines x ON x.id=om.line_id WHERE x.order_id=o.id AND m.draft_id=dr AND m.kind=ANY(allowed)) THEN RAISE EXCEPTION 'duplicate_media_kind'; END IF;
 INSERT INTO pgi_immersive.order_media(line_id,media_id,kind) SELECT l.id,m.id,m.kind FROM pgi_immersive.media_revision m WHERE m.id=ANY(p_media_ids);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.freeze_line(uuid,uuid[]) FROM PUBLIC, anonymous, authenticated;
-- Apply only after the existing verified settlement and moderation succeed. Because
-- grants reference the order's live state, refunds/disputes revoke visibility immediately.
CREATE OR REPLACE FUNCTION pgi_immersive.grant_paid_line(p_line uuid,p_listing uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive AS $$
DECLARE l pgi_ops.stripe_checkout_order_lines%ROWTYPE; o pgi_ops.stripe_checkout_orders%ROWTYPE; pl public.pgi_public_listings%ROWTYPE; om record; k text[]; expected int; n int; start_at timestamptz; end_at timestamptz;
BEGIN
 SELECT * INTO l FROM pgi_ops.stripe_checkout_order_lines WHERE id=p_line;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_checkout_line'; END IF;
 SELECT * INTO o FROM pgi_ops.stripe_checkout_orders WHERE id=l.order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_checkout_order'; END IF;
 SELECT * INTO l FROM pgi_ops.stripe_checkout_order_lines WHERE id=p_line AND order_id=o.id FOR UPDATE;
 IF NOT FOUND OR o.livemode IS DISTINCT FROM true OR o.state<>'fulfilled' OR o.paid_at IS NULL OR o.fulfilled_at IS NULL OR l.applied_at IS NULL OR l.quantity<>1 OR l.duration_days IS NULL OR l.duration_days NOT IN (30,90,180) THEN RAISE EXCEPTION 'verified_payment_required'; END IF;
 k:=CASE l.offer_code WHEN 'immersive_video' THEN ARRAY['video'] WHEN 'immersive_360' THEN ARRAY['360'] WHEN 'immersive_3d' THEN ARRAY['3d'] WHEN 'immersive_pack' THEN ARRAY['video','360','3d'] ELSE NULL END;
 IF k IS NULL OR l.unit_reference_eur_minor<>(CASE l.offer_code WHEN 'immersive_video' THEN 290 WHEN 'immersive_360' THEN 490 WHEN 'immersive_3d' THEN 690 WHEN 'immersive_pack' THEN 990 ELSE 0 END) THEN RAISE EXCEPTION 'invalid_immersive_line'; END IF;
 SELECT * INTO pl FROM public.pgi_public_listings WHERE id=p_listing AND published AND expires_at>now() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'approved_listing_required'; END IF;
 expected:=cardinality(k);
 SELECT count(*) INTO n FROM pgi_immersive.order_media x JOIN pgi_immersive.media_revision m ON m.id=x.media_id JOIN public.pgi_listing_submissions s ON s.draft_id=m.draft_id AND s.listing_id=pl.id AND s.state='approved' AND s.user_id=o.user_id WHERE x.line_id=l.id AND x.kind=ANY(k) AND m.kind=x.kind AND m.review_state='approved' AND m.available AND m.rights_confirmed;
 IF n<>expected THEN RAISE EXCEPTION 'approved_media_binding_required'; END IF;
 -- Replay for this immutable line/listing is a no-op, never a second paid grant.
 SELECT count(*) INTO n FROM pgi_immersive.grant_media WHERE line_id=l.id;
 IF n>0 THEN IF n=expected AND (SELECT count(*) FROM pgi_immersive.grant_media WHERE line_id=l.id AND listing_id=pl.id)=expected THEN RETURN true; END IF; RAISE EXCEPTION 'grant_conflict'; END IF;
 FOR om IN SELECT kind FROM pgi_immersive.order_media WHERE line_id=l.id ORDER BY kind LOOP
  start_at:=greatest(now(),pl.published_at,o.paid_at,coalesce((SELECT max(g.ends_at) FROM pgi_immersive.grant_media g JOIN pgi_ops.stripe_checkout_order_lines li ON li.id=g.line_id JOIN pgi_ops.stripe_checkout_orders oo ON oo.id=li.order_id WHERE g.listing_id=pl.id AND g.kind=om.kind AND oo.state='fulfilled'),now()));
  end_at:=least(pl.expires_at,start_at+make_interval(days=>l.duration_days));
  IF end_at<=start_at THEN RAISE EXCEPTION 'listing_renewal_required'; END IF;
  INSERT INTO pgi_immersive.grant_media(line_id,kind,listing_id,starts_at,ends_at) VALUES(l.id,om.kind,pl.id,start_at,end_at);
 END LOOP;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.grant_paid_line(uuid,uuid) FROM PUBLIC, anonymous, authenticated;

-- Never expose test-mode payment grants on a listing.
CREATE OR REPLACE FUNCTION public.pgi_immersive_public(p_listing uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('kind',kind,'provider',provider,'providerId',provider_id) ORDER BY kind),'[]'::jsonb)
 FROM (
  SELECT DISTINCT ON (m.kind) m.kind,m.provider,m.provider_id
  FROM pgi_immersive.grant_media g
  JOIN pgi_immersive.order_media om ON (om.line_id,om.kind)=(g.line_id,g.kind)
  JOIN pgi_immersive.media_revision m ON m.id=om.media_id AND m.kind=g.kind
  JOIN pgi_ops.stripe_checkout_order_lines l ON l.id=g.line_id
  JOIN pgi_ops.stripe_checkout_orders o ON o.id=l.order_id
  JOIN public.pgi_public_listings pl ON pl.id=g.listing_id
  JOIN public.pgi_listing_submissions s ON s.listing_id=pl.id AND s.draft_id=m.draft_id AND s.state='approved'
  WHERE g.listing_id=p_listing AND pl.published AND (pl.expires_at IS NULL OR pl.expires_at>now())
    AND g.starts_at<=now() AND g.ends_at>now() AND m.review_state='approved' AND m.available AND m.rights_confirmed
    AND o.livemode IS TRUE AND o.state='fulfilled' AND o.paid_at IS NOT NULL AND o.fulfilled_at IS NOT NULL AND l.applied_at IS NOT NULL
    AND ((m.kind='video' AND l.offer_code IN ('immersive_video','immersive_pack')) OR (m.kind='360' AND l.offer_code IN ('immersive_360','immersive_pack')) OR (m.kind='3d' AND l.offer_code IN ('immersive_3d','immersive_pack')))
    AND l.quantity=1 AND l.unit_reference_eur_minor=CASE l.offer_code WHEN 'immersive_video' THEN 290 WHEN 'immersive_360' THEN 490 WHEN 'immersive_3d' THEN 690 WHEN 'immersive_pack' THEN 990 END
  ORDER BY m.kind,g.ends_at DESC,g.starts_at DESC,m.id
 ) x;
$$;
REVOKE ALL ON FUNCTION public.pgi_immersive_public(uuid) FROM PUBLIC, anonymous, authenticated;
