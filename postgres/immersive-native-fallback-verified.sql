-- Verified on isolated QA prior to production. Native paid selection requires an independently approved same-video backup link; stale selections remain removable and never chargeable.
DO $verify$ DECLARE baseline jsonb; BEGIN SELECT jsonb_object_agg(n.nspname||'.'||p.proname,md5(pg_get_functiondef(p.oid))) INTO baseline FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname||'.'||p.proname=ANY(ARRAY['pgi_immersive.renewal_lines','pgi_immersive.selection_quote','public.pgi_immersive_draft_candidates','public.pgi_immersive_renewal_select','public.pgi_immersive_renewal_state','public.pgi_immersive_select','public.pgi_immersive_selection_state','pgi_immersive.freeze_line','pgi_immersive.grant_paid_line','pgi_immersive.validate_paid_line','pgi_immersive.validate_renewal_paid_line','public.pgi_immersive_public']); IF baseline IS DISTINCT FROM '{"pgi_immersive.renewal_lines":"1169fcbd155f1002403b3aef16589d60","pgi_immersive.selection_quote":"2d6af0791c534e7115381ef88d489622","public.pgi_immersive_draft_candidates":"0a8c56838eedd7e99b9ac38fd270b43d","public.pgi_immersive_renewal_select":"051a9253d0e474eaad8b14ede8a4455c","public.pgi_immersive_renewal_state":"98e37e72a6a84dfd93f74c0a887bf850","public.pgi_immersive_select":"7d360b80b9ad48172f3ceee80ec54190","public.pgi_immersive_selection_state":"3ad36afcb8cd9577ec5e486e69c731d9","pgi_immersive.freeze_line":"60c4c38e9260d3b5eb5d3c23fdfd1dd6","pgi_immersive.grant_paid_line":"7e7342bc5b581813b6cb7d074f52627b","pgi_immersive.validate_paid_line":"2e4a194e41752efa3f1794f5278e5506","pgi_immersive.validate_renewal_paid_line":"38b0e522e65b490b019df1e7983a8f56","public.pgi_immersive_public":"d075b61d7abcba83edea545a8d195744"}'::jsonb OR to_regclass('pgi_immersive.native_fallback') IS NOT NULL THEN RAISE EXCEPTION 'fallback_baseline_changed'; END IF; END $verify$;

CREATE TABLE pgi_immersive.native_fallback(native_id uuid PRIMARY KEY REFERENCES pgi_immersive.media_revision(id) ON DELETE RESTRICT, youtube_id uuid NOT NULL REFERENCES pgi_immersive.media_revision(id) ON DELETE RESTRICT, verified_at timestamptz NOT NULL DEFAULT now(), CHECK(native_id<>youtube_id));

ALTER TABLE pgi_immersive.native_fallback ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON pgi_immersive.native_fallback FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION pgi_immersive.fallback_provider_id(p_native uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pgi_immersive AS $$ SELECT y.provider_id FROM pgi_immersive.native_fallback f JOIN pgi_immersive.media_revision n ON n.id=f.native_id JOIN pgi_immersive.media_revision y ON y.id=f.youtube_id AND y.draft_id=n.draft_id WHERE f.native_id=p_native AND n.kind='video' AND n.provider='native' AND y.kind='video' AND y.provider='youtube' AND y.review_state='approved' AND y.available AND y.rights_confirmed AND y.duration_seconds BETWEEN 1 AND 60 AND abs(y.duration_seconds-n.duration_seconds)<=1 $$;

REVOKE ALL ON FUNCTION pgi_immersive.fallback_provider_id(uuid) FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION pgi_immersive.sale_media_ready(p_media uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pgi_immersive AS $$ SELECT EXISTS(SELECT 1 FROM pgi_immersive.media_revision m WHERE m.id=p_media AND m.review_state='approved' AND m.available AND m.rights_confirmed AND (m.provider<>'native' OR pgi_immersive.fallback_provider_id(m.id) IS NOT NULL)) $$;

REVOKE ALL ON FUNCTION pgi_immersive.sale_media_ready(uuid) FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION pgi_immersive.admin_fallback_candidates() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pgi_immersive AS $$ SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]') FROM (SELECT n.id,n.provider_id,n.duration_seconds,n.created_at,d.title,coalesce((SELECT jsonb_agg(jsonb_build_object('id',y.id,'providerId',y.provider_id,'durationSeconds',y.duration_seconds) ORDER BY y.created_at DESC) FROM pgi_immersive.media_revision y WHERE y.draft_id=n.draft_id AND y.provider='youtube' AND y.kind='video' AND y.review_state='approved' AND y.available AND y.rights_confirmed AND abs(y.duration_seconds-n.duration_seconds)<=1),'[]') AS candidates FROM pgi_immersive.media_revision n JOIN public.pgi_customer_drafts d ON d.id=n.draft_id WHERE n.provider='native' AND n.kind='video' AND n.review_state='approved' AND n.available AND n.rights_confirmed AND pgi_immersive.fallback_provider_id(n.id) IS NULL ORDER BY n.created_at DESC LIMIT 100) x $$;

REVOKE ALL ON FUNCTION pgi_immersive.admin_fallback_candidates() FROM PUBLIC,anonymous,authenticated;

CREATE FUNCTION pgi_immersive.review_native_fallback(p_native uuid,p_youtube uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pgi_immersive AS $$ DECLARE n pgi_immersive.media_revision%ROWTYPE; y pgi_immersive.media_revision%ROWTYPE; BEGIN SELECT * INTO n FROM pgi_immersive.media_revision WHERE id=p_native AND kind='video' AND provider='native' AND review_state='approved' AND available AND rights_confirmed FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'native_not_approved'; END IF; SELECT * INTO y FROM pgi_immersive.media_revision WHERE id=p_youtube AND draft_id=n.draft_id AND kind='video' AND provider='youtube' AND review_state='approved' AND available AND rights_confirmed AND abs(duration_seconds-n.duration_seconds)<=1 FOR UPDATE; IF NOT FOUND THEN RAISE EXCEPTION 'fallback_not_approved'; END IF; INSERT INTO pgi_immersive.native_fallback(native_id,youtube_id) VALUES(n.id,y.id) ON CONFLICT(native_id) DO UPDATE SET youtube_id=excluded.youtube_id,verified_at=now(); RETURN pgi_immersive.fallback_provider_id(n.id)=y.provider_id; END $$;

REVOKE ALL ON FUNCTION pgi_immersive.review_native_fallback(uuid,uuid) FROM PUBLIC,anonymous,authenticated;

GRANT EXECUTE ON FUNCTION pgi_immersive.admin_fallback_candidates(),pgi_immersive.review_native_fallback(uuid,uuid) TO pgi_immersive_runtime;

CREATE OR REPLACE FUNCTION pgi_immersive.renewal_lines(p_quote uuid, p_checkout boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pgi_ops', 'pgi_immersive'
AS $function$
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
  SELECT count(*) INTO n FROM pgi_immersive.media_revision WHERE draft_id=dr AND id=ANY(r.media_ids) AND review_state='approved' AND available AND rights_confirmed AND pgi_immersive.sale_media_ready(id);
  IF p_checkout AND (n<>cardinality(r.media_ids) OR r.defined IS DISTINCT FROM true OR r.amount_minor IS DISTINCT FROM amount) THEN RAISE EXCEPTION 'renewal_media_changed';END IF;
  SELECT stripe_price INTO price FROM pgi_ops.stripe_price_catalog WHERE offer_code=r.sku AND currency='EUR' AND amount_minor=amount AND livemode;
  IF p_checkout AND (r.checkout_enabled IS DISTINCT FROM true OR price IS NULL) THEN RAISE EXCEPTION 'immersive_checkout_pending';END IF;
  lines:=lines||jsonb_build_array(jsonb_build_object('offer_code',r.sku,'option_order_id',q.id,'quantity',1,'unit_minor',amount,'duration_days',q.duration_days,'stripe_price_id',price,'media_ids',r.media_ids,'ready',r.checkout_enabled IS TRUE AND price IS NOT NULL AND n=cardinality(r.media_ids) AND r.defined IS TRUE AND r.amount_minor=amount));
 END LOOP;RETURN lines;
END $function$;

CREATE OR REPLACE FUNCTION pgi_immersive.selection_quote(p_draft uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pgi_ops', 'pgi_immersive'
AS $function$
DECLARE s record; n int; total int:=0; lines jsonb:='[]'::jsonb; ready boolean:=true; days int;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pgi_immersive.draft_selection WHERE draft_id=p_draft) THEN RETURN NULL; END IF;
 SELECT publication_days INTO days FROM public.pgi_customer_drafts WHERE id=p_draft; IF EXISTS(SELECT 1 FROM pgi_immersive.draft_selection WHERE draft_id=p_draft AND sku='immersive_pack') AND (SELECT count(*) FROM pgi_immersive.draft_selection WHERE draft_id=p_draft)>1 THEN RAISE EXCEPTION 'pack_overlap' USING ERRCODE='22023'; END IF;
 FOR s IN SELECT x.*,c.checkout_enabled,c.amount_minor,c.defined FROM pgi_immersive.draft_selection x LEFT JOIN pgi_ops.offer_catalog c ON c.code=x.sku AND c.service_kind='immersive' WHERE x.draft_id=p_draft ORDER BY x.sku LOOP
  IF s.defined IS DISTINCT FROM true OR s.amount_minor IS DISTINCT FROM s.price_eur_minor OR s.duration_days IS DISTINCT FROM days THEN ready:=false; END IF;
  SELECT count(*) INTO n FROM pgi_immersive.media_revision WHERE id=ANY(s.media_ids) AND review_state='approved' AND available AND rights_confirmed AND draft_id=p_draft AND pgi_immersive.sale_media_ready(id);
  IF n<>cardinality(s.media_ids) THEN ready:=false; END IF;
  total:=total+s.price_eur_minor; ready:=ready AND s.checkout_enabled IS TRUE;
  lines:=lines||jsonb_build_array(jsonb_build_object('sku',s.sku,'media_ids',s.media_ids,'unit_minor',s.price_eur_minor,'duration_days',s.duration_days,'quantity',1));
 END LOOP;
 RETURN jsonb_build_object('immersive_revision',pgi_immersive.selection_digest(p_draft),'immersive_due_minor',total,'immersive_ready',ready,'immersive_lines',lines);
END $function$;

CREATE OR REPLACE FUNCTION public.pgi_immersive_draft_candidates(p_draft uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pgi_immersive', 'auth'
AS $function$
DECLARE actor text:=auth.user_id(); data jsonb;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.pgi_customer_drafts d WHERE d.id=p_draft AND d.user_id=actor) THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'kind',m.kind,'provider',m.provider,'providerId',m.provider_id,'state',m.review_state,'durationSeconds',m.duration_seconds,'available',m.available,'saleEligible',pgi_immersive.sale_media_ready(m.id),'createdAt',m.created_at) ORDER BY m.created_at DESC),'[]'::jsonb) INTO data FROM pgi_immersive.media_revision m WHERE m.draft_id=p_draft AND m.review_state<>'withdrawn';
 RETURN data;
END $function$;

CREATE OR REPLACE FUNCTION public.pgi_immersive_renewal_select(p_quote uuid, p_sku text, p_media_ids uuid[], p_remove boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pgi_ops', 'pgi_immersive', 'auth'
AS $function$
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
 SELECT array_agg(id ORDER BY kind,id) INTO selected FROM pgi_immersive.media_revision WHERE draft_id=dr AND id=ANY(p_media_ids) AND review_state='approved' AND available AND rights_confirmed AND kind=ANY(k) AND pgi_immersive.sale_media_ready(id);
 IF cardinality(selected) IS DISTINCT FROM cardinality(k) OR (SELECT count(DISTINCT kind) FROM pgi_immersive.media_revision WHERE id=ANY(selected))<>cardinality(k) THEN RAISE EXCEPTION 'media_not_approved'; END IF;
 IF EXISTS(SELECT 1 FROM pgi_immersive.renewal_selection WHERE quote_id=p_quote AND sku<>p_sku AND (sku='immersive_pack' OR p_sku='immersive_pack')) THEN RAISE EXCEPTION 'pack_overlap'; END IF;
 INSERT INTO pgi_immersive.renewal_selection(quote_id,sku,media_ids) VALUES(p_quote,p_sku,selected) ON CONFLICT(quote_id,sku) DO UPDATE SET media_ids=excluded.media_ids,selected_at=now();
 RETURN jsonb_build_object('sku',p_sku,'selected',true,'amountMinor',amount,'currency','EUR','durationDays',q.duration_days);
END $function$;

CREATE OR REPLACE FUNCTION public.pgi_immersive_renewal_state(p_quote uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pgi_ops', 'pgi_immersive', 'auth'
AS $function$
DECLARE actor text:=auth.user_id(); q pgi_ops.listing_option_orders%ROWTYPE; dr uuid; candidates jsonb; lines jsonb;
BEGIN
 SELECT * INTO q FROM pgi_ops.listing_option_orders WHERE id=p_quote AND user_id=actor AND status='quoted' AND quote_expires_at>now() AND offer_code IN ('renewal','stay_renewal','business30','business90','business180');
 IF actor IS NULL OR NOT FOUND OR NOT EXISTS(SELECT 1 FROM pgi_ops.cart_offer_selections WHERE user_id=actor AND option_order_id=p_quote) THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 SELECT draft_id INTO dr FROM public.pgi_listing_submissions WHERE listing_id=q.listing_id AND user_id=actor AND state='approved';
 IF dr IS NULL THEN RAISE EXCEPTION 'renewal_listing_required';END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'provider',provider,'state',review_state,'available',available,'saleEligible',pgi_immersive.sale_media_ready(id)) ORDER BY created_at DESC),'[]') INTO candidates FROM pgi_immersive.media_revision WHERE draft_id=dr AND review_state='approved' AND available AND rights_confirmed;
 SELECT coalesce(jsonb_agg(jsonb_build_object('sku',x->>'offer_code','mediaIds',x->'media_ids','amountMinor',x->'unit_minor','durationDays',x->'duration_days')),'[]') INTO lines FROM jsonb_array_elements(pgi_immersive.renewal_lines(p_quote,false)) x;
 RETURN jsonb_build_object('candidates',candidates,'items',lines,'totalMinor',coalesce((SELECT sum((x->>'amountMinor')::int) FROM jsonb_array_elements(lines) x),0),'currency','EUR','ready',coalesce((SELECT bool_and((x->>'ready')::boolean) FROM jsonb_array_elements(pgi_immersive.renewal_lines(p_quote,false)) x),false));
END $function$;

CREATE OR REPLACE FUNCTION public.pgi_immersive_select(p_draft uuid, p_sku text, p_media_ids uuid[], p_remove boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pgi_ops', 'pgi_immersive', 'auth'
AS $function$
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
 SELECT array_agg(id ORDER BY kind,id),count(DISTINCT kind) INTO selected,countk FROM pgi_immersive.media_revision WHERE draft_id=p_draft AND id=ANY(p_media_ids) AND review_state='approved' AND available AND rights_confirmed AND kind=ANY(k) AND pgi_immersive.sale_media_ready(id);
 IF cardinality(selected) IS DISTINCT FROM cardinality(k) OR countk<>cardinality(k) THEN RAISE EXCEPTION 'media_not_approved'; END IF;
 IF EXISTS(SELECT 1 FROM pgi_immersive.draft_selection WHERE draft_id=p_draft AND sku<>p_sku AND (sku='immersive_pack' OR p_sku='immersive_pack')) THEN RAISE EXCEPTION 'pack_overlap' USING ERRCODE='22023'; END IF;
 INSERT INTO pgi_immersive.draft_selection(draft_id,sku,media_ids,price_eur_minor,duration_days) VALUES(p_draft,p_sku,selected,amount,days) ON CONFLICT(draft_id,sku) DO UPDATE SET media_ids=excluded.media_ids,price_eur_minor=excluded.price_eur_minor,duration_days=excluded.duration_days,selected_at=now();
 RETURN jsonb_build_object('sku',p_sku,'selected',true,'amountMinor',amount,'currency','EUR','durationDays',days,'paymentRequired',true);
END $function$;

CREATE OR REPLACE FUNCTION public.pgi_immersive_selection_state(p_draft uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pgi_immersive', 'auth'
AS $function$
DECLARE actor text:=auth.user_id(); selected jsonb; total integer; ready boolean;
BEGIN
 IF actor IS NULL OR NOT EXISTS(SELECT 1 FROM public.pgi_customer_drafts d WHERE d.id=p_draft AND d.user_id=actor) THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('sku',x.sku,'mediaIds',x.media_ids,'amountMinor',x.price_eur_minor,'durationDays',x.duration_days) ORDER BY x.sku),'[]'::jsonb),coalesce(sum(x.price_eur_minor),0)::int,coalesce(bool_and(c.checkout_enabled IS TRUE AND c.defined IS TRUE AND c.amount_minor=x.price_eur_minor AND x.duration_days=(SELECT publication_days FROM public.pgi_customer_drafts WHERE id=p_draft) AND (SELECT count(*) FROM pgi_immersive.media_revision m WHERE m.id=ANY(x.media_ids) AND m.draft_id=p_draft AND m.review_state='approved' AND m.available AND m.rights_confirmed AND pgi_immersive.sale_media_ready(m.id))=cardinality(x.media_ids)),false) INTO selected,total,ready FROM pgi_immersive.draft_selection x LEFT JOIN pgi_ops.offer_catalog c ON c.code=x.sku AND c.service_kind='immersive' WHERE x.draft_id=p_draft;
 RETURN jsonb_build_object('items',selected,'totalMinor',total,'currency','EUR','ready',ready);
END $function$;

CREATE OR REPLACE FUNCTION pgi_immersive.freeze_line(p_line uuid, p_media_ids uuid[])
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pgi_ops', 'pgi_immersive'
AS $function$
DECLARE l pgi_ops.stripe_checkout_order_lines%ROWTYPE; o pgi_ops.stripe_checkout_orders%ROWTYPE; dr uuid; allowed text[]; expected int; n int; prior int; amount int;
BEGIN
 SELECT * INTO l FROM pgi_ops.stripe_checkout_order_lines WHERE id=p_line;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_checkout_line'; END IF;
 SELECT * INTO o FROM pgi_ops.stripe_checkout_orders WHERE id=l.order_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_checkout_order'; END IF;
 SELECT * INTO l FROM pgi_ops.stripe_checkout_order_lines WHERE id=p_line AND order_id=o.id FOR UPDATE;
 IF NOT FOUND OR o.state<>'reserved' OR (NOT o.native_manual_capture AND o.currency<>'EUR') OR o.expires_at<=now() THEN RAISE EXCEPTION 'reservation_not_open'; END IF;
 allowed:=CASE l.offer_code WHEN 'immersive_video' THEN ARRAY['video'] WHEN 'immersive_360' THEN ARRAY['360'] WHEN 'immersive_3d' THEN ARRAY['3d'] WHEN 'immersive_pack' THEN ARRAY['video','360','3d'] ELSE NULL END;
 amount:=CASE l.offer_code WHEN 'immersive_video' THEN 290 WHEN 'immersive_360' THEN 490 WHEN 'immersive_3d' THEN 690 WHEN 'immersive_pack' THEN 990 ELSE NULL END;
 IF allowed IS NULL OR l.quantity<>1 OR (NOT o.native_manual_capture AND l.unit_minor<>amount) OR l.unit_reference_eur_minor<>amount OR l.duration_days IS NULL OR l.duration_days NOT IN (30,90,180) OR p_media_ids IS NULL THEN RAISE EXCEPTION 'invalid_immersive_line' USING ERRCODE='22023'; END IF;
 expected:=cardinality(allowed); IF o.native_manual_capture AND NOT EXISTS(SELECT 1 FROM pgi_ops.native_cart_stripe_handoff_closed h JOIN pgi_ops.payment_market_currency_profiles mk ON mk.market=h.market AND mk.presentment_currency=h.currency AND mk.live_enabled AND mk.price_policy_state='validated' AND mk.billing_policy_state='validated' AND mk.provider_test_state='verified' JOIN pgi_ops.payment_native_catalog_draft p ON p.version_key=h.catalogue_version AND p.currency=o.currency AND p.offer_code=l.offer_code AND p.price_kind='one_time' AND p.amount_minor=l.unit_minor AND p.stripe_price_id=l.stripe_price_id AND p.stripe_account=h.provider_account WHERE h.order_id=o.id AND h.currency=o.currency AND h.digest=o.cart_digest) THEN RAISE EXCEPTION 'native_market_price_required'; END IF;
 IF cardinality(p_media_ids)<>expected OR (SELECT count(DISTINCT id) FROM unnest(p_media_ids) AS z(id))<>expected THEN RAISE EXCEPTION 'invalid_media_selection' USING ERRCODE='22023'; END IF;
 dr:=l.draft_id;
 IF dr IS NULL AND l.option_order_id IS NOT NULL THEN
  SELECT s.draft_id INTO dr FROM pgi_ops.listing_option_orders lo JOIN public.pgi_listing_submissions s ON s.listing_id=lo.listing_id AND s.state='approved' WHERE lo.id=l.option_order_id AND lo.user_id=o.user_id AND s.user_id=o.user_id AND (lo.offer_code=l.offer_code OR (lo.offer_code IN ('renewal','stay_renewal','business30','business90','business180') AND EXISTS(SELECT 1 FROM pgi_immersive.renewal_selection s WHERE s.quote_id=lo.id AND s.sku=l.offer_code AND s.media_ids=p_media_ids)));
 END IF;
 IF dr IS NULL OR NOT EXISTS(SELECT 1 FROM public.pgi_customer_drafts d WHERE d.id=dr AND d.user_id=o.user_id) THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 -- A pack or individual SKU may be selected, but no duplicated kinds for one listing in one order.
 -- Reservations must serialize on the same draft across different orders as well.
 PERFORM pg_advisory_xact_lock(hashtextextended('pgi-immersive-order:'||dr::text,0));
 SELECT count(*) INTO n FROM pgi_immersive.media_revision m WHERE id=ANY(p_media_ids) AND draft_id=dr AND kind=ANY(allowed) AND review_state='approved' AND available AND rights_confirmed AND pgi_immersive.sale_media_ready(m.id);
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
END $function$;

CREATE OR REPLACE FUNCTION pgi_immersive.grant_paid_line(p_line uuid, p_listing uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pgi_ops', 'pgi_immersive'
AS $function$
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
 SELECT count(*) INTO n FROM pgi_immersive.order_media x JOIN pgi_immersive.media_revision m ON m.id=x.media_id JOIN public.pgi_listing_submissions s ON s.draft_id=m.draft_id AND s.listing_id=pl.id AND s.state='approved' AND s.user_id=o.user_id WHERE x.line_id=l.id AND x.kind=ANY(k) AND m.kind=x.kind AND m.review_state='approved' AND m.available AND m.rights_confirmed AND pgi_immersive.sale_media_ready(m.id);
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
END $function$;

CREATE OR REPLACE FUNCTION pgi_immersive.validate_paid_line(p_line uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pgi_ops', 'pgi_immersive'
AS $function$
DECLARE l pgi_ops.stripe_checkout_order_lines%ROWTYPE; o pgi_ops.stripe_checkout_orders%ROWTYPE; x pgi_immersive.draft_selection%ROWTYPE; n int; expected int;
BEGIN
 SELECT * INTO l FROM pgi_ops.stripe_checkout_order_lines WHERE id=p_line;
 IF NOT FOUND OR l.draft_id IS NULL OR l.quantity<>1 OR l.duration_days IS NULL OR l.duration_days NOT IN (30,90,180) THEN RAISE EXCEPTION 'invalid_paid_immersive_line'; END IF;
 SELECT * INTO o FROM pgi_ops.stripe_checkout_orders WHERE id=l.order_id;
 IF NOT FOUND OR NOT o.livemode OR o.state NOT IN ('paid_verified','fulfilled') OR o.paid_at IS NULL THEN RAISE EXCEPTION 'verified_payment_required'; END IF;
 SELECT * INTO x FROM pgi_immersive.draft_selection WHERE draft_id=l.draft_id AND sku=l.offer_code;
 IF NOT FOUND OR x.price_eur_minor<>l.unit_reference_eur_minor OR x.duration_days<>l.duration_days THEN RAISE EXCEPTION 'paid_immersive_quote_changed'; END IF;
 expected:=cardinality(x.media_ids);
 SELECT count(*) INTO n FROM pgi_immersive.order_media om JOIN pgi_immersive.media_revision m ON m.id=om.media_id AND m.kind=om.kind WHERE om.line_id=l.id AND om.media_id=ANY(x.media_ids) AND m.draft_id=l.draft_id AND m.review_state='approved' AND m.available AND m.rights_confirmed AND pgi_immersive.sale_media_ready(m.id);
 IF n<>expected OR (SELECT count(*) FROM pgi_immersive.order_media om WHERE om.line_id=l.id)<>expected THEN RAISE EXCEPTION 'paid_immersive_binding_changed'; END IF;
 RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION pgi_immersive.validate_renewal_paid_line(p_line uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pgi_ops', 'pgi_immersive'
AS $function$
DECLARE l pgi_ops.stripe_checkout_order_lines%ROWTYPE; o pgi_ops.stripe_checkout_orders%ROWTYPE; q pgi_ops.listing_option_orders%ROWTYPE; n int; k text[]; amount int;
BEGIN
 SELECT * INTO l FROM pgi_ops.stripe_checkout_order_lines WHERE id=p_line;
 SELECT * INTO o FROM pgi_ops.stripe_checkout_orders WHERE id=l.order_id;
 SELECT * INTO q FROM pgi_ops.listing_option_orders WHERE id=l.option_order_id AND user_id=o.user_id;
 k:=CASE l.offer_code WHEN 'immersive_video' THEN ARRAY['video'] WHEN 'immersive_360' THEN ARRAY['360'] WHEN 'immersive_3d' THEN ARRAY['3d'] WHEN 'immersive_pack' THEN ARRAY['video','360','3d'] END;
 amount:=CASE l.offer_code WHEN 'immersive_video' THEN 290 WHEN 'immersive_360' THEN 490 WHEN 'immersive_3d' THEN 690 WHEN 'immersive_pack' THEN 990 END;
 IF q.id IS NULL OR k IS NULL OR NOT o.livemode OR o.state NOT IN ('paid_verified','fulfilled') OR o.paid_at IS NULL OR l.quantity<>1 OR l.unit_reference_eur_minor<>amount OR l.unit_minor<>amount OR q.duration_days<>l.duration_days OR q.offer_code NOT IN ('renewal','stay_renewal','business30','business90','business180') OR NOT EXISTS(SELECT 1 FROM pgi_ops.stripe_checkout_order_lines parent WHERE parent.order_id=o.id AND parent.option_order_id=q.id AND parent.offer_code=q.offer_code) THEN RAISE EXCEPTION 'renewal_paid_binding_required'; END IF;
 SELECT count(*) INTO n FROM pgi_immersive.order_media m JOIN pgi_immersive.media_revision r ON r.id=m.media_id AND r.kind=m.kind JOIN public.pgi_listing_submissions s ON s.draft_id=r.draft_id AND s.listing_id=q.listing_id AND s.user_id=o.user_id AND s.state='approved' WHERE m.line_id=l.id AND m.kind=ANY(k) AND r.review_state='approved' AND r.available AND r.rights_confirmed AND pgi_immersive.sale_media_ready(r.id);
 IF n<>cardinality(k) THEN RAISE EXCEPTION 'renewal_paid_media_changed';END IF; RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.pgi_immersive_public(p_listing uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pgi_ops', 'pgi_immersive'
AS $function$
 SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('kind',kind,'provider',provider,'providerId',provider_id,'fallbackProviderId',fallback_provider_id)) ORDER BY kind),'[]'::jsonb)
 FROM (
  SELECT DISTINCT ON (m.kind) m.kind,m.provider,m.provider_id,CASE WHEN m.provider='native' THEN pgi_immersive.fallback_provider_id(m.id) END AS fallback_provider_id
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
$function$;
