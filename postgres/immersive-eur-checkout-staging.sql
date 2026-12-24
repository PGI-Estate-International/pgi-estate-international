-- Production-like QA only. No change to existing FR-only legal guard.
-- All four new offer rows must remain disabled until a real provider test passes.
CREATE FUNCTION pgi_immersive.eur_checkout_lines(p_draft uuid,p_revision text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pgi_ops,pgi_immersive AS $$
DECLARE q jsonb; x jsonb; p pgi_ops.stripe_price_catalog%ROWTYPE; lines jsonb:='[]'::jsonb;
BEGIN
 IF p_revision IS NULL OR p_revision !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'invalid_revision'; END IF;
 q:=pgi_immersive.selection_quote(p_draft); IF q IS NULL THEN RETURN lines; END IF;
 IF q->>'immersive_ready' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'immersive_checkout_pending' USING ERRCODE='22023'; END IF;
 FOR x IN SELECT value FROM jsonb_array_elements(q->'immersive_lines') LOOP
  SELECT * INTO p FROM pgi_ops.stripe_price_catalog WHERE offer_code=x->>'sku' AND amount_minor=(x->>'unit_minor')::int AND currency='EUR' AND livemode;
  IF NOT FOUND THEN RAISE EXCEPTION 'immersive_price_unverified' USING ERRCODE='22023'; END IF;
  lines:=lines||jsonb_build_array(jsonb_build_object('offer_code',x->>'sku','draft_id',p_draft,'revision',p_revision,'quantity',1,'unit_minor',(x->>'unit_minor')::int,'duration_days',(x->>'duration_days')::int,'stripe_price_id',p.stripe_price,'media_ids',x->'media_ids'));
 END LOOP;
 RETURN lines;
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.eur_checkout_lines(uuid,text) FROM PUBLIC, anonymous, authenticated;
CREATE FUNCTION pgi_immersive.validate_paid_line(p_line uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive AS $$
DECLARE l pgi_ops.stripe_checkout_order_lines%ROWTYPE; o pgi_ops.stripe_checkout_orders%ROWTYPE; x pgi_immersive.draft_selection%ROWTYPE; n int; expected int;
BEGIN
 SELECT * INTO l FROM pgi_ops.stripe_checkout_order_lines WHERE id=p_line;
 IF NOT FOUND OR l.draft_id IS NULL OR l.quantity<>1 OR l.duration_days IS NULL OR l.duration_days NOT IN (30,90,180) THEN RAISE EXCEPTION 'invalid_paid_immersive_line'; END IF;
 SELECT * INTO o FROM pgi_ops.stripe_checkout_orders WHERE id=l.order_id;
 IF NOT FOUND OR NOT o.livemode OR o.state NOT IN ('paid_verified','fulfilled') OR o.paid_at IS NULL THEN RAISE EXCEPTION 'verified_payment_required'; END IF;
 SELECT * INTO x FROM pgi_immersive.draft_selection WHERE draft_id=l.draft_id AND sku=l.offer_code;
 IF NOT FOUND OR x.price_eur_minor<>l.unit_reference_eur_minor OR x.duration_days<>l.duration_days THEN RAISE EXCEPTION 'paid_immersive_quote_changed'; END IF;
 expected:=cardinality(x.media_ids);
 SELECT count(*) INTO n FROM pgi_immersive.order_media om JOIN pgi_immersive.media_revision m ON m.id=om.media_id AND m.kind=om.kind WHERE om.line_id=l.id AND om.media_id=ANY(x.media_ids) AND m.draft_id=l.draft_id AND m.review_state='approved' AND m.available AND m.rights_confirmed;
 IF n<>expected OR (SELECT count(*) FROM pgi_immersive.order_media om WHERE om.line_id=l.id)<>expected THEN RAISE EXCEPTION 'paid_immersive_binding_changed'; END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.validate_paid_line(uuid) FROM PUBLIC, anonymous, authenticated;
CREATE TABLE pgi_immersive.grant_review (
 line_id uuid PRIMARY KEY REFERENCES pgi_ops.stripe_checkout_order_lines(id) ON DELETE RESTRICT,
 listing_id uuid NOT NULL REFERENCES public.pgi_public_listings(id) ON DELETE RESTRICT,
 state text NOT NULL DEFAULT 'review_required' CHECK(state IN ('review_required','resolved')),
 reviewed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE pgi_immersive.grant_review ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pgi_immersive.grant_review FROM PUBLIC, anonymous, authenticated;
CREATE FUNCTION pgi_immersive.start_paid_draft(p_draft uuid,p_listing uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive AS $$
DECLARE r record;
BEGIN
 FOR r IN SELECT l.id FROM pgi_ops.stripe_checkout_order_lines l JOIN pgi_ops.stripe_checkout_orders o ON o.id=l.order_id WHERE l.draft_id=p_draft AND l.offer_code IN ('immersive_video','immersive_360','immersive_3d','immersive_pack') AND l.applied_at IS NOT NULL AND o.state='fulfilled' AND o.livemode ORDER BY l.id LOOP
  BEGIN
   PERFORM pgi_immersive.grant_paid_line(r.id,p_listing);
   UPDATE pgi_immersive.grant_review SET state='resolved',reviewed_at=now() WHERE line_id=r.id;
  EXCEPTION WHEN OTHERS THEN
   INSERT INTO pgi_immersive.grant_review(line_id,listing_id) VALUES(r.id,p_listing) ON CONFLICT(line_id) DO UPDATE SET state='review_required',reviewed_at=now();
  END;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.start_paid_draft(uuid,uuid) FROM PUBLIC, anonymous, authenticated;
-- Targeted patches: no media, no change in cart digest or existing line logic.
DO $guard$
DECLARE f text; a text; b text; c text; d text; e text;
BEGIN
 SELECT pg_get_functiondef('public.pgi_stripe_checkout_reserve(bigint,text)'::regprocedure) INTO STRICT f;
 a:='order_row pgi_ops.stripe_checkout_orders%ROWTYPE;';
 b:='    END LOOP;'||chr(10)||'  END LOOP;'||chr(10)||'  FOR sel IN SELECT';
 c:='ln->>''stripe_price_id'');';
 IF strpos(f,'pgi_immersive.eur_checkout_lines')>0 OR (length(f)-length(replace(f,a,'')))<>length(a) OR (length(f)-length(replace(f,b,'')))<>length(b) OR (length(f)-length(replace(f,c,'')))<>length(c) THEN RAISE EXCEPTION 'reserve_anchors_changed'; END IF;
 f:=replace(f,a,a||' extra jsonb; extra_line jsonb; stored_line uuid;');
 f:=replace(f,b,'    END LOOP;'||chr(10)||'    extra:=pgi_immersive.eur_checkout_lines(draft,item->>''revision'');'||chr(10)||'    FOR extra_line IN SELECT value FROM jsonb_array_elements(extra) LOOP lines:=lines||jsonb_build_array(extra_line); amount:=amount+(extra_line->>''unit_minor'')::bigint; END LOOP;'||chr(10)||'  END LOOP;'||chr(10)||'  FOR sel IN SELECT');
 f:=replace(f,c,'ln->>''stripe_price_id'') RETURNING id INTO stored_line;'||chr(10)||'      IF ln ? ''media_ids'' THEN PERFORM pgi_immersive.freeze_line(stored_line,ARRAY(SELECT value::uuid FROM jsonb_array_elements_text(ln->''media_ids''))); END IF;');
 EXECUTE f;
 SELECT pg_get_functiondef('pgi_ops.pgi_stripe_checkout_event(text,jsonb,jsonb,jsonb)'::regprocedure) INTO STRICT f;
 a:='       ELSIF ln.offer_code IN (''bump'',''premium7'',''premium30'') THEN';
 IF strpos(f,'pgi_immersive.validate_paid_line')>0 OR (length(f)-length(replace(f,a,'')))<>length(a) THEN RAISE EXCEPTION 'event_anchor_changed'; END IF;
 f:=replace(f,a,'       ELSIF ln.offer_code IN (''immersive_video'',''immersive_360'',''immersive_3d'',''immersive_pack'') THEN'||chr(10)||'        PERFORM pgi_immersive.validate_paid_line(ln.id);'||chr(10)||a);
 EXECUTE f;
 SELECT pg_get_functiondef('pgi_ops.apply_review(uuid,text)'::regprocedure) INTO STRICT f;
 a:=' UPDATE pgi_ops.review_log SET applied_at=now(),listing_id=pid WHERE id=r.id;';
 IF strpos(f,'pgi_immersive.start_paid_draft')>0 OR (length(f)-length(replace(f,a,'')))<>length(a) THEN RAISE EXCEPTION 'review_anchor_changed'; END IF;
 f:=replace(f,a,a||chr(10)||' IF r.decision=''approve'' THEN PERFORM pgi_immersive.start_paid_draft(d.id,pid); END IF;');
 EXECUTE f;
END $guard$;
