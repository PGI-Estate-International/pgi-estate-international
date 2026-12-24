-- Production-like QA only. Native market gates remain unchanged, and no new provider prices are certified here.
DO $guard$
DECLARE f text; a text; b text; c text; d text;
BEGIN
 SELECT pg_get_functiondef('pgi_immersive.selection_quote(uuid)'::regprocedure) INTO STRICT f;
 a:='SELECT publication_days INTO days FROM public.pgi_customer_drafts WHERE id=p_draft;';
 IF (length(f)-length(replace(f,a,'')))<>length(a) THEN RAISE EXCEPTION 'selection_quote_anchor_changed'; END IF;
 f:=replace(f,a,a||' IF EXISTS(SELECT 1 FROM pgi_immersive.draft_selection WHERE draft_id=p_draft AND sku=''immersive_pack'') AND (SELECT count(*) FROM pgi_immersive.draft_selection WHERE draft_id=p_draft)>1 THEN RAISE EXCEPTION ''pack_overlap'' USING ERRCODE=''22023''; END IF;'); EXECUTE f;
 SELECT pg_get_functiondef('pgi_immersive.freeze_line(uuid,uuid[])'::regprocedure) INTO STRICT f;
 a:='o.currency<>''EUR'''; b:='l.unit_minor<>amount'; c:='expected:=cardinality(allowed);';
 IF strpos(f,'native_market_price_required')>0 OR (length(f)-length(replace(f,a,'')))<>length(a) OR (length(f)-length(replace(f,b,'')))<>length(b) OR (length(f)-length(replace(f,c,'')))<>length(c) THEN RAISE EXCEPTION 'freeze_anchor_changed'; END IF;
 f:=replace(f,a,'(NOT o.native_manual_capture AND o.currency<>''EUR'')'); f:=replace(f,b,'(NOT o.native_manual_capture AND l.unit_minor<>amount)');
 f:=replace(f,c,c||' IF o.native_manual_capture AND NOT EXISTS(SELECT 1 FROM pgi_ops.native_cart_stripe_handoff_closed h JOIN pgi_ops.payment_market_currency_profiles mk ON mk.market=h.market AND mk.presentment_currency=h.currency AND mk.live_enabled AND mk.price_policy_state=''validated'' AND mk.billing_policy_state=''validated'' AND mk.provider_test_state=''verified'' JOIN pgi_ops.payment_native_catalog_draft p ON p.version_key=h.catalogue_version AND p.currency=o.currency AND p.offer_code=l.offer_code AND p.price_kind=''one_time'' AND p.amount_minor=l.unit_minor AND p.stripe_price_id=l.stripe_price_id AND p.stripe_account=h.provider_account WHERE h.order_id=o.id AND h.currency=o.currency AND h.digest=o.cart_digest) THEN RAISE EXCEPTION ''native_market_price_required''; END IF;'); EXECUTE f;
 SELECT pg_get_functiondef('pgi_ops.pgi_native_checkout_preflight(text,jsonb)'::regprocedure) INTO STRICT f;
 a:='WHEN sku IN (''photo'',''bump'') THEN sku END;'; b:='seen:=array_append(seen,target||'':''||CASE WHEN kind=''recurring'' THEN ''recurring'' ELSE family END);';
 IF strpos(f,'immersive_pack')>0 OR (length(f)-length(replace(f,a,'')))<>length(a) OR (length(f)-length(replace(f,b,'')))<>length(b) THEN RAISE EXCEPTION 'native_preflight_anchor_changed'; END IF;
 f:=replace(f,a,'WHEN sku IN (''photo'',''bump'',''immersive_video'',''immersive_360'',''immersive_3d'',''immersive_pack'') THEN sku END;');
 f:=replace(f,b,'IF (sku=''immersive_pack'' AND ARRAY[target||'':immersive_video'',target||'':immersive_360'',target||'':immersive_3d''] && seen) OR (sku IN (''immersive_video'',''immersive_360'',''immersive_3d'') AND target||'':immersive_pack''=ANY(seen)) THEN RAISE EXCEPTION ''pack_overlap'' USING ERRCODE=''22023''; END IF;'||chr(10)||b); EXECUTE f;
 SELECT pg_get_functiondef('pgi_ops.pgi_native_cart_prepare(text,text)'::regprocedure) INTO STRICT f;
 a:='sku text; cart_digest text;'; b:='   IF premium IS NOT NULL THEN source_lines:=source_lines||jsonb_build_array(jsonb_build_object(''sku'',premium,''kind'',''one_time'',''target'',d.id::text,''quantity'',1)); END IF;';
 IF strpos(f,'immersive_ready')>0 OR (length(f)-length(replace(f,a,'')))<>length(a) OR (length(f)-length(replace(f,b,'')))<>length(b) THEN RAISE EXCEPTION 'native_cart_anchor_changed'; END IF;
 f:=replace(f,a,'sku text; media_line jsonb; cart_digest text;');
 f:=replace(f,b,b||chr(10)||'   IF s ? ''immersive_lines'' THEN IF s->>''immersive_ready'' IS DISTINCT FROM ''true'' THEN RETURN jsonb_build_object(''status'',''immersive_checkout_pending''); END IF; FOR media_line IN SELECT value FROM jsonb_array_elements(s->''immersive_lines'') LOOP source_lines:=source_lines||jsonb_build_array(jsonb_build_object(''sku'',media_line->>''sku'',''kind'',''one_time'',''target'',d.id::text,''quantity'',1)); END LOOP; END IF;'); EXECUTE f;
 SELECT pg_get_functiondef('pgi_ops.pgi_native_reserve_intent(text,uuid)'::regprocedure) INTO STRICT f;
 a:='mk pgi_ops.payment_market_currency_profiles%ROWTYPE;';
 b:='CASE p.offer_code WHEN ''premium7'' THEN 7 WHEN ''premium30'' THEN 30 WHEN ''photo'' THEN NULL WHEN ''bump'' THEN NULL ELSE oc.duration_days END days';
 c:='FROM jsonb_to_recordset(rows_json) rec(offer_code text,draft_id uuid,revision text,qty int,unit_minor bigint,eur bigint,stripe_price_id text,days int);';
 IF strpos(f,'pgi_immersive.freeze_line')>0 OR (length(f)-length(replace(f,a,'')))<>length(a) OR (length(f)-length(replace(f,b,'')))<>length(b) OR (length(f)-length(replace(f,c,'')))<>length(c) THEN RAISE EXCEPTION 'native_reserve_anchor_changed'; END IF;
 f:=replace(f,a,a||' media_line record;');
 f:=replace(f,b,'CASE WHEN p.offer_code IN (''immersive_video'',''immersive_360'',''immersive_3d'',''immersive_pack'') THEN (SELECT s.duration_days FROM pgi_immersive.draft_selection s WHERE s.draft_id=(fs.j->>''target'')::uuid AND s.sku=p.offer_code) WHEN p.offer_code=''premium7'' THEN 7 WHEN p.offer_code=''premium30'' THEN 30 WHEN p.offer_code IN (''photo'',''bump'') THEN NULL ELSE oc.duration_days END days');
 f:=replace(f,c,c||chr(10)||'  FOR media_line IN SELECT l.id,s.media_ids FROM pgi_ops.stripe_checkout_order_lines l LEFT JOIN pgi_immersive.draft_selection s ON s.draft_id=l.draft_id AND s.sku=l.offer_code WHERE l.order_id=o.id AND l.offer_code IN (''immersive_video'',''immersive_360'',''immersive_3d'',''immersive_pack'') LOOP PERFORM pgi_immersive.freeze_line(media_line.id,media_line.media_ids); END LOOP;'); EXECUTE f;
 SELECT pg_get_functiondef('pgi_ops.pgi_native_finalize_paid(uuid,text,jsonb)'::regprocedure) INTO STRICT f;
 a:='l.offer_code NOT IN (current_offer,''photo'',''bump'',''premium7'',''premium30'')'; b:='  ELSIF ln.offer_code IN (''bump'',''premium7'',''premium30'') THEN';
 IF strpos(f,'pgi_immersive.validate_paid_line')>0 OR (length(f)-length(replace(f,a,'')))<>length(a) OR (length(f)-length(replace(f,b,'')))<>length(b) THEN RAISE EXCEPTION 'native_finalize_anchor_changed'; END IF;
 f:=replace(f,a,'l.offer_code NOT IN (current_offer,''photo'',''bump'',''premium7'',''premium30'',''immersive_video'',''immersive_360'',''immersive_3d'',''immersive_pack'')');
 f:=replace(f,b,'  ELSIF ln.offer_code IN (''immersive_video'',''immersive_360'',''immersive_3d'',''immersive_pack'') THEN'||chr(10)||'   PERFORM pgi_immersive.validate_paid_line(ln.id);'||chr(10)||b); EXECUTE f;
END $guard$;
