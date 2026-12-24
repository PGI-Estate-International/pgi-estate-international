-- QA only: optional, explicitly selected media on the existing one-time renewal.
-- Never create a subscription or automatically charge a stored preference.
CREATE TABLE pgi_immersive.renewal_selection (
 quote_id uuid NOT NULL REFERENCES pgi_ops.listing_option_orders(id) ON DELETE RESTRICT,
 sku text NOT NULL CHECK(sku IN ('immersive_video','immersive_360','immersive_3d','immersive_pack')),
 media_ids uuid[] NOT NULL CHECK(cardinality(media_ids)=CASE sku WHEN 'immersive_pack' THEN 3 ELSE 1 END),
 selected_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(quote_id,sku)
);
ALTER TABLE pgi_immersive.renewal_selection ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pgi_immersive.renewal_selection FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION public.pgi_immersive_renewal_select(p_quote uuid,p_sku text,p_media_ids uuid[],p_remove boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive,auth AS $$
DECLARE actor text:=auth.user_id(); q pgi_ops.listing_option_orders%ROWTYPE; dr uuid; k text[]; selected uuid[]; amount int;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('pgi_cart:'||actor,0));
 SELECT * INTO q FROM pgi_ops.listing_option_orders WHERE id=p_quote AND user_id=actor AND status='quoted' AND quote_expires_at>now() AND offer_code IN ('renewal','stay_renewal','business30','business90','business180') FOR UPDATE;
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM pgi_ops.cart_offer_selections WHERE user_id=actor AND option_order_id=p_quote) THEN RAISE EXCEPTION 'renewal_quote_required'; END IF;
 IF EXISTS(SELECT 1 FROM pgi_ops.stripe_checkout_orders o WHERE o.user_id=actor AND (o.state IN ('session_open','pending_payment','paid_verified','review_required') OR o.state='reserved' AND o.expires_at>now())) THEN RAISE EXCEPTION 'payment_already_open'; END IF;
 SELECT s.draft_id INTO dr FROM public.pgi_listing_submissions s WHERE s.listing_id=q.listing_id AND s.user_id=actor AND s.state='approved';
 IF dr IS NULL OR q.duration_days NOT IN (30,90,180) THEN RAISE EXCEPTION 'renewal_listing_required'; END IF;
 k:=CASE p_sku WHEN 'immersive_video' THEN ARRAY['video'] WHEN 'immersive_360' THEN ARRAY['360'] WHEN 'immersive_3d' THEN ARRAY['3d'] WHEN 'immersive_pack' THEN ARRAY['video','360','3d'] END;
 amount:=CASE p_sku WHEN 'immersive_video' THEN 290 WHEN 'immersive_360' THEN 490 WHEN 'immersive_3d' THEN 690 WHEN 'immersive_pack' THEN 990 END;
 IF k IS NULL OR p_remove IS NULL THEN RAISE EXCEPTION 'invalid_selection'; END IF;
 IF p_remove THEN DELETE FROM pgi_immersive.renewal_selection WHERE quote_id=p_quote AND sku=p_sku;RETURN jsonb_build_object('sku',p_sku,'selected',false);END IF;
 IF p_media_ids IS NULL OR cardinality(p_media_ids)<>cardinality(k) OR (SELECT count(DISTINCT id) FROM unnest(p_media_ids) z(id))<>cardinality(k) THEN RAISE EXCEPTION 'invalid_selection'; END IF;
 SELECT array_agg(id ORDER BY kind,id) INTO selected FROM pgi_immersive.media_revision WHERE draft_id=dr AND id=ANY(p_media_ids) AND review_state='approved' AND available AND rights_confirmed AND kind=ANY(k);
 IF cardinality(selected) IS DISTINCT FROM cardinality(k) OR (SELECT count(DISTINCT kind) FROM pgi_immersive.media_revision WHERE id=ANY(selected))<>cardinality(k) THEN RAISE EXCEPTION 'media_not_approved'; END IF;
 IF EXISTS(SELECT 1 FROM pgi_immersive.renewal_selection WHERE quote_id=p_quote AND sku<>p_sku AND (sku='immersive_pack' OR p_sku='immersive_pack')) THEN RAISE EXCEPTION 'pack_overlap'; END IF;
 INSERT INTO pgi_immersive.renewal_selection(quote_id,sku,media_ids) VALUES(p_quote,p_sku,selected) ON CONFLICT(quote_id,sku) DO UPDATE SET media_ids=excluded.media_ids,selected_at=now();
 RETURN jsonb_build_object('sku',p_sku,'selected',true,'amountMinor',amount,'currency','EUR','durationDays',q.duration_days);
END $$;
REVOKE ALL ON FUNCTION public.pgi_immersive_renewal_select(uuid,text,uuid[],boolean) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION public.pgi_immersive_renewal_select(uuid,text,uuid[],boolean) TO authenticated;
CREATE FUNCTION pgi_immersive.renewal_lines(p_quote uuid,p_checkout boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive AS $$
DECLARE q pgi_ops.listing_option_orders%ROWTYPE; dr uuid;r record; n int; amount int; price text; lines jsonb:='[]';
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pgi_immersive.renewal_selection WHERE quote_id=p_quote) THEN RETURN lines; END IF;
 SELECT * INTO q FROM pgi_ops.listing_option_orders WHERE id=p_quote AND status='quoted' AND quote_expires_at>now();
 IF NOT FOUND OR q.offer_code NOT IN ('renewal','stay_renewal','business30','business90','business180') OR q.duration_days NOT IN (30,90,180) THEN RAISE EXCEPTION 'renewal_quote_required'; END IF;
 SELECT draft_id INTO dr FROM public.pgi_listing_submissions WHERE listing_id=q.listing_id AND user_id=q.user_id AND state='approved';
 IF dr IS NULL THEN RAISE EXCEPTION 'renewal_listing_required';END IF;
 IF EXISTS(SELECT 1 FROM pgi_immersive.renewal_selection WHERE quote_id=p_quote AND sku='immersive_pack') AND (SELECT count(*) FROM pgi_immersive.renewal_selection WHERE quote_id=p_quote)>1 THEN RAISE EXCEPTION 'pack_overlap';END IF;
 FOR r IN SELECT x.*,c.checkout_enabled,c.amount_minor,c.defined FROM pgi_immersive.renewal_selection x LEFT JOIN pgi_ops.offer_catalog c ON c.code=x.sku AND c.service_kind='immersive' WHERE quote_id=p_quote ORDER BY sku LOOP
  amount:=CASE r.sku WHEN 'immersive_video' THEN 290 WHEN 'immersive_360' THEN 490 WHEN 'immersive_3d' THEN 690 WHEN 'immersive_pack' THEN 990 END;
  SELECT count(*) INTO n FROM pgi_immersive.media_revision WHERE draft_id=dr AND id=ANY(r.media_ids) AND review_state='approved' AND available AND rights_confirmed;
  IF n<>cardinality(r.media_ids) OR r.defined IS DISTINCT FROM true OR r.amount_minor IS DISTINCT FROM amount THEN RAISE EXCEPTION 'renewal_media_changed';END IF;
  SELECT stripe_price INTO price FROM pgi_ops.stripe_price_catalog WHERE offer_code=r.sku AND currency='EUR' AND amount_minor=amount AND livemode;
  IF p_checkout AND (r.checkout_enabled IS DISTINCT FROM true OR price IS NULL) THEN RAISE EXCEPTION 'immersive_checkout_pending';END IF;
  lines:=lines||jsonb_build_array(jsonb_build_object('offer_code',r.sku,'option_order_id',q.id,'quantity',1,'unit_minor',amount,'duration_days',q.duration_days,'stripe_price_id',price,'media_ids',r.media_ids,'ready',r.checkout_enabled IS TRUE AND price IS NOT NULL));
 END LOOP;RETURN lines;
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.renewal_lines(uuid,boolean) FROM PUBLIC,anonymous,authenticated;
-- The renewal line is tied to the same parent quote as the base renewal and must
-- be frozen while reserved. Existing publication validation is not bypassed.
CREATE FUNCTION pgi_immersive.validate_renewal_paid_line(p_line uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive AS $$
DECLARE l pgi_ops.stripe_checkout_order_lines%ROWTYPE; o pgi_ops.stripe_checkout_orders%ROWTYPE; q pgi_ops.listing_option_orders%ROWTYPE; n int; k text[]; amount int;
BEGIN
 SELECT * INTO l FROM pgi_ops.stripe_checkout_order_lines WHERE id=p_line;
 SELECT * INTO o FROM pgi_ops.stripe_checkout_orders WHERE id=l.order_id;
 SELECT * INTO q FROM pgi_ops.listing_option_orders WHERE id=l.option_order_id AND user_id=o.user_id;
 k:=CASE l.offer_code WHEN 'immersive_video' THEN ARRAY['video'] WHEN 'immersive_360' THEN ARRAY['360'] WHEN 'immersive_3d' THEN ARRAY['3d'] WHEN 'immersive_pack' THEN ARRAY['video','360','3d'] END;
 amount:=CASE l.offer_code WHEN 'immersive_video' THEN 290 WHEN 'immersive_360' THEN 490 WHEN 'immersive_3d' THEN 690 WHEN 'immersive_pack' THEN 990 END;
 IF q.id IS NULL OR k IS NULL OR NOT o.livemode OR o.state NOT IN ('paid_verified','fulfilled') OR o.paid_at IS NULL OR l.quantity<>1 OR l.unit_reference_eur_minor<>amount OR l.unit_minor<>amount OR q.duration_days<>l.duration_days OR q.offer_code NOT IN ('renewal','stay_renewal','business30','business90','business180') OR NOT EXISTS(SELECT 1 FROM pgi_ops.stripe_checkout_order_lines parent WHERE parent.order_id=o.id AND parent.option_order_id=q.id AND parent.offer_code=q.offer_code) THEN RAISE EXCEPTION 'renewal_paid_binding_required'; END IF;
 SELECT count(*) INTO n FROM pgi_immersive.order_media m JOIN pgi_immersive.media_revision r ON r.id=m.media_id AND r.kind=m.kind JOIN public.pgi_listing_submissions s ON s.draft_id=r.draft_id AND s.listing_id=q.listing_id AND s.user_id=o.user_id AND s.state='approved' WHERE m.line_id=l.id AND m.kind=ANY(k) AND r.review_state='approved' AND r.available AND r.rights_confirmed;
 IF n<>cardinality(k) THEN RAISE EXCEPTION 'renewal_paid_media_changed';END IF; RETURN true;
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.validate_renewal_paid_line(uuid) FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION pgi_immersive.start_paid_renewal(p_order uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive AS $$
DECLARE r record;
BEGIN
 FOR r IN SELECT l.id,q.listing_id FROM pgi_ops.stripe_checkout_order_lines l JOIN pgi_ops.listing_option_orders q ON q.id=l.option_order_id AND q.applied_at IS NOT NULL JOIN pgi_ops.stripe_checkout_order_lines parent ON parent.order_id=l.order_id AND parent.option_order_id=q.id AND parent.offer_code=q.offer_code AND parent.applied_at IS NOT NULL WHERE l.order_id=p_order AND l.offer_code IN ('immersive_video','immersive_360','immersive_3d','immersive_pack') AND l.applied_at IS NOT NULL LOOP
  BEGIN PERFORM pgi_immersive.grant_paid_line(r.id,r.listing_id);UPDATE pgi_immersive.grant_review SET state='resolved',reviewed_at=now() WHERE line_id=r.id;
  EXCEPTION WHEN OTHERS THEN INSERT INTO pgi_immersive.grant_review(line_id,listing_id) VALUES(r.id,r.listing_id) ON CONFLICT(line_id) DO UPDATE SET state='review_required',reviewed_at=now();END;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.start_paid_renewal(uuid) FROM PUBLIC,anonymous,authenticated;
-- Exact anchors in the already staged EUR checkout. Existing native/foreign
-- checkout policies stay unchanged until a separate renewal provider test.
DO $guard$
DECLARE f text; a text; b text;
BEGIN
 SELECT pg_get_functiondef('pgi_immersive.freeze_line(uuid,uuid[])'::regprocedure) INTO STRICT f;
 a:='AND lo.offer_code=l.offer_code;';
 IF (length(f)-length(replace(f,a,'')))<>length(a) THEN RAISE EXCEPTION 'renewal_freeze_anchor_changed';END IF;
 f:=replace(f,a,'AND (lo.offer_code=l.offer_code OR (lo.offer_code IN (''renewal'',''stay_renewal'',''business30'',''business90'',''business180'') AND EXISTS(SELECT 1 FROM pgi_immersive.renewal_selection s WHERE s.quote_id=lo.id AND s.sku=l.offer_code AND s.media_ids=p_media_ids)));');EXECUTE f;
 SELECT pg_get_functiondef('public.pgi_cart_v2(text,uuid,text,uuid,uuid)'::regprocedure) INTO STRICT f;
 a:='visibility_pending boolean:=false;';
 b:=' SELECT EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(base->''items'',''[]''::jsonb))';
 IF (length(f)-length(replace(f,a,'')))<>length(a) OR (length(f)-length(replace(f,b,'')))<>length(b) THEN RAISE EXCEPTION 'renewal_cart_anchor_changed';END IF;
 f:=replace(f,a,a||' imm_sel jsonb; imm_lines jsonb; imm_new jsonb:=''[]'';');
 f:=replace(f,b,' FOR imm_sel IN SELECT value FROM jsonb_array_elements(selections) LOOP IF imm_sel->>''quote_id'' IS NOT NULL THEN imm_lines:=pgi_immersive.renewal_lines((imm_sel->>''quote_id'')::uuid,false);IF jsonb_array_length(imm_lines)>0 THEN total:=total+(SELECT sum((x->>''unit_minor'')::bigint) FROM jsonb_array_elements(imm_lines) x);imm_sel:=imm_sel||jsonb_build_object(''immersive_lines'',imm_lines);END IF;END IF;imm_new:=imm_new||jsonb_build_array(imm_sel);END LOOP;selections:=imm_new;'||chr(10)||b);EXECUTE f;
 SELECT pg_get_functiondef('public.pgi_stripe_checkout_reserve(bigint,text)'::regprocedure) INTO STRICT f;
 a:='    amount:=amount+opt.amount_minor;';
 IF (length(f)-length(replace(f,a,'')))<>length(a) THEN RAISE EXCEPTION 'renewal_reserve_anchor_changed';END IF;
 f:=replace(f,a,a||chr(10)||'    extra:=pgi_immersive.renewal_lines(opt.id,true); FOR extra_line IN SELECT value FROM jsonb_array_elements(extra) LOOP lines:=lines||jsonb_build_array(extra_line);amount:=amount+(extra_line->>''unit_minor'')::bigint;END LOOP;');EXECUTE f;
 SELECT pg_get_functiondef('pgi_ops.pgi_stripe_checkout_event(text,jsonb,jsonb,jsonb)'::regprocedure) INTO STRICT f;
 a:='       PERFORM pgi_ops.apply_verified_listing_option(ln.option_order_id,ref,(ln.quantity*ln.unit_minor)::int,o.currency,LEAST(paid_time,now()));';
 b:='   UPDATE pgi_ops.stripe_checkout_orders SET state=''fulfilled'',fulfilled_at=now() WHERE id=o.id;';
 IF (length(f)-length(replace(f,a,'')))<>length(a) OR (length(f)-length(replace(f,b,'')))<>length(b) THEN RAISE EXCEPTION 'renewal_event_anchor_changed';END IF;
 f:=replace(f,a,'       IF ln.offer_code IN (''immersive_video'',''immersive_360'',''immersive_3d'',''immersive_pack'') THEN PERFORM pgi_immersive.validate_renewal_paid_line(ln.id); ELSE'||chr(10)||a||chr(10)||'       END IF;');
 f:=replace(f,b,b||chr(10)||'   PERFORM pgi_immersive.start_paid_renewal(o.id);');EXECUTE f;
END $guard$;
CREATE FUNCTION public.pgi_immersive_renewal_state(p_quote uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive,auth AS $$
DECLARE actor text:=auth.user_id(); q pgi_ops.listing_option_orders%ROWTYPE; dr uuid; candidates jsonb; lines jsonb;
BEGIN
 SELECT * INTO q FROM pgi_ops.listing_option_orders WHERE id=p_quote AND user_id=actor AND status='quoted' AND quote_expires_at>now() AND offer_code IN ('renewal','stay_renewal','business30','business90','business180');
 IF actor IS NULL OR NOT FOUND OR NOT EXISTS(SELECT 1 FROM pgi_ops.cart_offer_selections WHERE user_id=actor AND option_order_id=p_quote) THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 SELECT draft_id INTO dr FROM public.pgi_listing_submissions WHERE listing_id=q.listing_id AND user_id=actor AND state='approved';
 IF dr IS NULL THEN RAISE EXCEPTION 'renewal_listing_required';END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'provider',provider,'state',review_state,'available',available) ORDER BY created_at DESC),'[]') INTO candidates FROM pgi_immersive.media_revision WHERE draft_id=dr AND review_state='approved' AND available AND rights_confirmed;
 SELECT coalesce(jsonb_agg(jsonb_build_object('sku',x->>'offer_code','mediaIds',x->'media_ids','amountMinor',x->'unit_minor','durationDays',x->'duration_days')),'[]') INTO lines FROM jsonb_array_elements(pgi_immersive.renewal_lines(p_quote,false)) x;
 RETURN jsonb_build_object('candidates',candidates,'items',lines,'totalMinor',coalesce((SELECT sum((x->>'amountMinor')::int) FROM jsonb_array_elements(lines) x),0),'currency','EUR','ready',coalesce((SELECT bool_and((x->>'ready')::boolean) FROM jsonb_array_elements(pgi_immersive.renewal_lines(p_quote,false)) x),false));
END $$;
REVOKE ALL ON FUNCTION public.pgi_immersive_renewal_state(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION public.pgi_immersive_renewal_state(uuid) TO authenticated;
