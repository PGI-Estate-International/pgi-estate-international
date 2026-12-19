ALTER TABLE pgi_ops.stripe_runtime_config ADD COLUMN IF NOT EXISTS public_checkout_enabled boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS invoice_legal_ready boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION pgi_ops.pgi_stripe_reserved_session(p_order uuid,p_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o pgi_ops.stripe_checkout_orders%ROWTYPE; cid text;
BEGIN
 SELECT * INTO o FROM pgi_ops.stripe_checkout_orders WHERE id=p_order AND idempotency_key=p_key AND livemode FOR UPDATE;
 IF NOT FOUND OR o.state NOT IN ('reserved','session_open') OR o.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'reservation_not_open'; END IF;
 SELECT stripe_customer_id INTO cid FROM pgi_ops.stripe_customer_links WHERE user_id=o.user_id;
 RETURN jsonb_build_object('session_id',o.session_id,'stripe_customer_id',cid,'amount_minor',o.total_minor,'currency',o.currency);
END $$;

CREATE OR REPLACE FUNCTION pgi_ops.pgi_stripe_bind_session(p_order uuid,p_key uuid,p_session text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE o pgi_ops.stripe_checkout_orders%ROWTYPE;
BEGIN
 IF p_session IS NULL OR p_session !~ '^cs_live_[A-Za-z0-9_]{3,175}$' THEN RAISE EXCEPTION 'invalid_session'; END IF;
 SELECT * INTO o FROM pgi_ops.stripe_checkout_orders WHERE id=p_order AND idempotency_key=p_key AND livemode FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown_reservation'; END IF;
 IF o.session_id=p_session THEN RETURN true; END IF;
 IF o.session_id IS NOT NULL OR o.state<>'reserved' THEN RAISE EXCEPTION 'session_already_bound'; END IF;
 UPDATE pgi_ops.stripe_checkout_orders SET session_id=p_session,state='session_open' WHERE id=o.id;
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION pgi_ops.pgi_stripe_checkout_event(p_event_id text,p_session jsonb,p_prices jsonb,p_invoice jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ev pgi_ops.stripe_verified_events%ROWTYPE; o pgi_ops.stripe_checkout_orders%ROWTYPE; ln pgi_ops.stripe_checkout_order_lines%ROWTYPE;
 dr uuid; snap jsonb; sid text; pi text; cid text; inv text; paid_time timestamptz; expected jsonb; actual jsonb; ref text; x jsonb; linked text; receipt_exists boolean; failure text;
BEGIN
 SELECT * INTO ev FROM pgi_ops.stripe_verified_events WHERE event_id=p_event_id FOR UPDATE;
 IF NOT FOUND OR NOT ev.livemode OR ev.event_type NOT IN ('checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired') THEN RAISE EXCEPTION 'invalid_verified_event'; END IF;
 IF ev.handling_state IN ('handled','review_required') THEN RETURN jsonb_build_object('state',ev.handling_state,'duplicate',true); END IF;
 sid:=p_session->>'id';
 IF sid IS DISTINCT FROM ev.stripe_resource_id OR (p_session->>'livemode') IS DISTINCT FROM 'true' OR p_session->>'mode' IS DISTINCT FROM 'payment' THEN RAISE EXCEPTION 'session_mismatch'; END IF;
 SELECT * INTO o FROM pgi_ops.stripe_checkout_orders WHERE session_id=sid FOR UPDATE;
 IF NOT FOUND AND (p_session->>'order_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
   SELECT * INTO o FROM pgi_ops.stripe_checkout_orders WHERE id=(p_session->>'order_id')::uuid AND session_id IS NULL AND livemode AND state='reserved' FOR UPDATE;
   IF FOUND THEN UPDATE pgi_ops.stripe_checkout_orders SET session_id=sid,state='session_open' WHERE id=o.id; o.session_id:=sid;o.state:='session_open'; END IF;
 END IF;
 IF o.id IS NULL THEN UPDATE pgi_ops.stripe_verified_events SET handling_state='review_required',processed_at=now() WHERE event_id=ev.event_id;RETURN jsonb_build_object('state','review_required');END IF;
 IF p_session->>'order_id' IS DISTINCT FROM o.id::text OR NOT o.livemode OR p_session->>'currency' IS DISTINCT FROM lower(o.currency) OR (p_session->>'amount_total')::bigint IS DISTINCT FROM o.total_minor THEN RAISE EXCEPTION 'order_mismatch'; END IF;
 IF ev.event_type='checkout.session.expired' OR ev.event_type='checkout.session.async_payment_failed' THEN
  IF p_session->>'payment_status'='paid' THEN RAISE EXCEPTION 'paid_session_requires_reconciliation'; END IF;
  UPDATE pgi_ops.stripe_checkout_orders SET state=CASE WHEN ev.event_type='checkout.session.expired' THEN 'expired' ELSE 'failed' END WHERE id=o.id AND state IN ('reserved','session_open','pending_payment');
  UPDATE pgi_ops.stripe_verified_events SET handling_state='handled',processed_at=now() WHERE event_id=ev.event_id;RETURN jsonb_build_object('state','closed');
 END IF;
 IF p_session->>'payment_status'='unpaid' THEN
  UPDATE pgi_ops.stripe_checkout_orders SET state='pending_payment' WHERE id=o.id AND state IN ('reserved','session_open','pending_payment');
  UPDATE pgi_ops.stripe_verified_events SET handling_state='handled',processed_at=now() WHERE event_id=ev.event_id;RETURN jsonb_build_object('state','pending_payment');
 END IF;
 IF o.state='fulfilled' THEN UPDATE pgi_ops.stripe_verified_events SET handling_state='handled',processed_at=now() WHERE event_id=ev.event_id;RETURN jsonb_build_object('state','fulfilled','duplicate',true);END IF;
 IF o.state IN ('refunded','disputed','review_required') THEN UPDATE pgi_ops.stripe_verified_events SET handling_state='review_required',processed_at=now() WHERE event_id=ev.event_id;RETURN jsonb_build_object('state','review_required');END IF;
 IF p_session->>'payment_status' IS DISTINCT FROM 'paid' OR p_session->>'status' IS DISTINCT FROM 'complete' OR p_session->>'intent_status' IS DISTINCT FROM 'succeeded' OR (p_session->>'amount_received')::bigint IS DISTINCT FROM o.total_minor OR p_session->>'intent_currency' IS DISTINCT FROM lower(o.currency) THEN RAISE EXCEPTION 'not_confirmed_paid';END IF;
 pi:=p_session->>'payment_intent';cid:=p_session->>'customer';inv:=p_session->>'invoice';
 IF pi IS NULL OR pi !~ '^pi_[A-Za-z0-9_]{3,150}$' OR cid IS NULL OR cid !~ '^cus_[A-Za-z0-9]+$' OR inv IS NULL OR inv !~ '^in_[A-Za-z0-9]+$' THEN RAISE EXCEPTION 'missing_payment_identity';END IF;
 IF p_invoice->>'id' IS DISTINCT FROM inv OR p_invoice->>'status' IS DISTINCT FROM 'paid' OR p_invoice->>'customer' IS DISTINCT FROM cid OR p_invoice->>'currency' IS DISTINCT FROM lower(o.currency) OR (p_invoice->>'amount_paid')::bigint IS DISTINCT FROM o.total_minor OR p_invoice->>'livemode' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'invoice_not_ready';END IF;
 paid_time:=to_timestamp((p_invoice->>'paid_at')::bigint);
 IF paid_time IS NULL OR paid_time>now()+interval '1 minute' OR paid_time<o.created_at-interval '5 seconds' OR COALESCE(p_invoice->>'number','')='' OR COALESCE(p_invoice->>'pdf','') !~ '^https://(files|pay|invoice)[.]stripe[.]com/[^[:space:]]+$' THEN RAISE EXCEPTION 'invoice_not_ready';END IF;
 IF jsonb_typeof(p_prices)<>'array' THEN RAISE EXCEPTION 'invalid_line_items';END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('price',p,'quantity',q,'amount',v) ORDER BY p),'[]') INTO expected FROM (SELECT stripe_price_id p,sum(quantity)::bigint q,sum(quantity*unit_minor)::bigint v FROM pgi_ops.stripe_checkout_order_lines WHERE order_id=o.id GROUP BY stripe_price_id) t;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('price',p,'quantity',q,'amount',v) ORDER BY p),'[]') INTO actual FROM (SELECT i->>'price' p,sum((i->>'quantity')::bigint)::bigint q,sum((i->>'amount')::bigint)::bigint v FROM jsonb_array_elements(p_prices) i GROUP BY i->>'price') t;
 IF expected IS DISTINCT FROM actual THEN RAISE EXCEPTION 'stripe_lines_mismatch';END IF;
 -- A confirmed payment is recorded even if the draft/option needs subsequent manual reconciliation.
 UPDATE pgi_ops.stripe_checkout_orders SET payment_intent_id=pi,paid_at=LEAST(paid_time,now()),state='paid_verified' WHERE id=o.id;
 INSERT INTO pgi_ops.stripe_customer_links(user_id,stripe_customer_id) VALUES(o.user_id,cid) ON CONFLICT(user_id) DO NOTHING;
 SELECT stripe_customer_id INTO linked FROM pgi_ops.stripe_customer_links WHERE user_id=o.user_id;
 IF linked IS DISTINCT FROM cid THEN RAISE EXCEPTION 'customer_link_mismatch'; END IF;
 INSERT INTO pgi_ops.customer_invoices(stripe_invoice_id,user_id,stripe_customer_id,invoice_number,currency,amount_paid_minor,paid_at,source_event_id,invoice_pdf_url)
 VALUES(inv,o.user_id,cid,p_invoice->>'number',o.currency,o.total_minor,LEAST(paid_time,now()),ev.event_id,p_invoice->>'pdf') ON CONFLICT(stripe_invoice_id) DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM pgi_ops.customer_invoices WHERE stripe_invoice_id=inv AND user_id=o.user_id AND amount_paid_minor=o.total_minor AND stripe_customer_id=cid) THEN RAISE EXCEPTION 'invoice_link_mismatch';END IF;
 BEGIN
   IF p_session->>'billing_country' IS DISTINCT FROM 'FR' THEN RAISE EXCEPTION 'outside_domestic_launch_scope'; END IF;
   FOR dr IN SELECT DISTINCT draft_id FROM pgi_ops.stripe_checkout_order_lines WHERE order_id=o.id AND draft_id IS NOT NULL ORDER BY draft_id LOOP
     PERFORM 1 FROM public.pgi_customer_drafts WHERE id=dr AND user_id=o.user_id AND country='FR' FOR UPDATE;
     IF NOT FOUND THEN RAISE EXCEPTION 'draft_ownership_or_country_changed';END IF;
     snap:=pgi_ops.draft_price_snapshot(dr,o.user_id);
     IF EXISTS(SELECT 1 FROM pgi_ops.stripe_checkout_order_lines WHERE order_id=o.id AND draft_id=dr AND revision IS DISTINCT FROM snap->>'revision') THEN RAISE EXCEPTION 'draft_revision_changed';END IF;
     IF EXISTS(SELECT 1 FROM public.pgi_listing_submissions WHERE draft_id=dr AND state IN ('approved','rejected')) THEN RAISE EXCEPTION 'draft_already_reviewed';END IF;
   END LOOP;
   FOR ln IN SELECT * FROM pgi_ops.stripe_checkout_order_lines WHERE order_id=o.id ORDER BY CASE WHEN offer_code='photo' THEN 0 ELSE 1 END,id FOR UPDATE LOOP
     ref:=pi||':'||ln.id::text;
     IF ln.applied_at IS NOT NULL THEN CONTINUE; END IF;
     IF ln.draft_id IS NOT NULL THEN
       IF ln.offer_code='photo' THEN
        INSERT INTO public.pgi_photo_payments(draft_id,quantity,amount_minor,currency,verified_payment_ref,verified_at)
        VALUES(ln.draft_id,ln.quantity,(ln.quantity*ln.unit_minor)::int,o.currency,ref,now());
       ELSE
        IF ln.quantity<>1 OR EXISTS(SELECT 1 FROM pgi_ops.publication_receipts WHERE draft_id=ln.draft_id) THEN RAISE EXCEPTION 'publication_receipt_conflict';END IF;
        INSERT INTO pgi_ops.publication_receipts(draft_id,provider,payment_ref,currency,captured_minor,refunded_minor,status,received_at,verified_at)
        VALUES(ln.draft_id,'stripe',ref,o.currency,ln.unit_minor,0,'paid',LEAST(paid_time,now()),now());
       END IF;
     ELSE
       PERFORM pgi_ops.apply_verified_listing_option(ln.option_order_id,ref,(ln.quantity*ln.unit_minor)::int,o.currency,LEAST(paid_time,now()));
     END IF;
     UPDATE pgi_ops.stripe_checkout_order_lines SET applied_at=now() WHERE id=ln.id;
   END LOOP;
   FOR dr IN SELECT DISTINCT draft_id FROM pgi_ops.stripe_checkout_order_lines WHERE order_id=o.id AND draft_id IS NOT NULL LOOP
     IF NOT pgi_ops.publication_paid(dr) THEN RAISE EXCEPTION 'publication_not_fully_paid'; END IF;
     INSERT INTO public.pgi_listing_submissions(draft_id,user_id) VALUES(dr,o.user_id) ON CONFLICT(draft_id) DO NOTHING;
     UPDATE pgi_ops.cart_entries SET active=false,updated_at=now() WHERE draft_id=dr AND user_id=o.user_id;
   END LOOP;
   DELETE FROM pgi_ops.cart_offer_selections WHERE user_id=o.user_id AND option_order_id IN (SELECT option_order_id FROM pgi_ops.stripe_checkout_order_lines WHERE order_id=o.id AND option_order_id IS NOT NULL);
   UPDATE pgi_ops.stripe_checkout_orders SET state='fulfilled',fulfilled_at=now() WHERE id=o.id;
 EXCEPTION WHEN OTHERS THEN
   UPDATE pgi_ops.stripe_checkout_orders SET state='review_required' WHERE id=o.id;
   UPDATE pgi_ops.stripe_verified_events SET handling_state='review_required',processed_at=now() WHERE event_id=ev.event_id;
   RETURN jsonb_build_object('state','review_required');
 END;
 UPDATE pgi_ops.stripe_verified_events SET handling_state='handled',processed_at=now() WHERE event_id=ev.event_id;
 RETURN jsonb_build_object('state','fulfilled');
END $$;

CREATE OR REPLACE FUNCTION pgi_ops.pgi_stripe_note_noncheckout_event(p_event_id text,p_payment_intent text DEFAULT NULL,p_full_refund boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ev pgi_ops.stripe_verified_events%ROWTYPE; o pgi_ops.stripe_checkout_orders%ROWTYPE;
BEGIN
 SELECT * INTO ev FROM pgi_ops.stripe_verified_events WHERE event_id=p_event_id AND livemode FOR UPDATE;
 IF NOT FOUND OR ev.event_type LIKE 'checkout.session.%' THEN RAISE EXCEPTION 'invalid_event';END IF;
 IF ev.handling_state IN ('handled','review_required') THEN RETURN true;END IF;
 IF ev.event_type IN ('charge.refunded','charge.dispute.created','radar.early_fraud_warning.created') AND p_payment_intent ~ '^pi_[A-Za-z0-9_]{3,150}$' THEN
   SELECT * INTO o FROM pgi_ops.stripe_checkout_orders WHERE payment_intent_id=p_payment_intent FOR UPDATE;
   IF FOUND THEN
     IF ev.event_type='charge.dispute.created' OR (ev.event_type='charge.refunded' AND p_full_refund) THEN
       UPDATE pgi_ops.stripe_checkout_orders SET state=CASE WHEN ev.event_type='charge.dispute.created' THEN 'disputed' ELSE 'refunded' END WHERE id=o.id;
       UPDATE pgi_ops.publication_receipts r SET status=CASE WHEN ev.event_type='charge.dispute.created' THEN 'disputed' ELSE 'refunded' END,refunded_minor=CASE WHEN p_full_refund THEN captured_minor ELSE refunded_minor END
       WHERE EXISTS(SELECT 1 FROM pgi_ops.stripe_checkout_order_lines ln WHERE ln.order_id=o.id AND ln.draft_id=r.draft_id AND ln.offer_code<>'photo' AND r.payment_ref=p_payment_intent||':'||ln.id::text);
       UPDATE pgi_ops.listing_option_orders q SET status=CASE WHEN ev.event_type='charge.dispute.created' THEN 'disputed' ELSE 'refunded' END WHERE id IN (SELECT option_order_id FROM pgi_ops.stripe_checkout_order_lines WHERE order_id=o.id AND option_order_id IS NOT NULL);
     ELSE
       UPDATE pgi_ops.stripe_checkout_orders SET state='review_required' WHERE id=o.id AND state NOT IN ('refunded','disputed');
     END IF;
   END IF;
 END IF;
 -- Recurring invoices and risk-side events require dedicated reconciliation; retain them, never report fulfilled without processing.
 UPDATE pgi_ops.stripe_verified_events SET handling_state='review_required',processed_at=now() WHERE event_id=ev.event_id;
 RETURN true;
END $$;

REVOKE ALL ON FUNCTION pgi_ops.pgi_stripe_reserved_session(uuid,uuid),pgi_ops.pgi_stripe_bind_session(uuid,uuid,text),pgi_ops.pgi_stripe_checkout_event(text,jsonb,jsonb,jsonb),pgi_ops.pgi_stripe_note_noncheckout_event(text,text,boolean) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION pgi_ops.pgi_stripe_reserved_session(uuid,uuid),pgi_ops.pgi_stripe_bind_session(uuid,uuid,text),pgi_ops.pgi_stripe_checkout_event(text,jsonb,jsonb,jsonb),pgi_ops.pgi_stripe_note_noncheckout_event(text,text,boolean) TO pgi_stripe_webhook_ingest;

CREATE OR REPLACE FUNCTION public.pgi_stripe_checkout_reserve(p_expected_total_minor bigint, p_expected_currency text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  uid text;
  cfg pgi_ops.stripe_runtime_config%ROWTYPE;
  cart jsonb; item jsonb; sel jsonb; ln jsonb;
  lines jsonb:='[]'::jsonb;
  cat pgi_ops.offer_catalog%ROWTYPE;
  price pgi_ops.stripe_price_catalog%ROWTYPE;
  opt pgi_ops.listing_option_orders%ROWTYPE;
  draft uuid; optid uuid; qty integer; offer_n text; due bigint;
  amount bigint:=0; digest text; previous pgi_ops.stripe_checkout_orders%ROWTYPE;
  order_row pgi_ops.stripe_checkout_orders%ROWTYPE;
BEGIN
  SELECT id::text INTO uid FROM neon_auth."user" WHERE id::text=auth.user_id() AND "emailVerified" IS TRUE AND banned IS NOT TRUE;
  IF uid IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
  SELECT * INTO cfg FROM pgi_ops.stripe_runtime_config WHERE singleton;
  IF NOT FOUND OR NOT cfg.checkout_enabled OR NOT cfg.domestic_no_vat_declared THEN RAISE EXCEPTION 'checkout_disabled' USING ERRCODE='22023'; END IF;
  IF NOT (cfg.public_checkout_enabled AND cfg.invoice_legal_ready) AND NOT EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id::text=uid AND lower(u.email)='contact.pgi.estate@gmail.com') THEN RAISE EXCEPTION 'checkout_disabled' USING ERRCODE='22023'; END IF;
  IF p_expected_currency IS DISTINCT FROM 'EUR' OR p_expected_total_minor IS NULL OR p_expected_total_minor<=0 THEN RAISE EXCEPTION 'unsupported_currency_or_amount' USING ERRCODE='22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('pgi_cart:'||uid,0));
  cart:=public.pgi_cart_v2('get',NULL,NULL,NULL,NULL);
  FOR item IN SELECT value FROM jsonb_array_elements(COALESCE(cart->'items','[]'::jsonb)) LOOP
    draft:=(item->>'draft_id')::uuid;
    PERFORM 1 FROM public.pgi_customer_drafts d WHERE d.id=draft AND d.user_id=uid FOR UPDATE;
    IF NOT FOUND OR item->>'country' IS DISTINCT FROM 'FR' OR COALESCE((item->>'policy_eligible')::boolean,false) IS NOT TRUE OR COALESCE((item->>'manual_receipt_review')::boolean,true) IS TRUE THEN RAISE EXCEPTION 'draft_not_eligible' USING ERRCODE='22023'; END IF;
    IF EXISTS(SELECT 1 FROM pgi_ops.auto_renewal_preferences p WHERE p.draft_id=draft AND p.requested) THEN RAISE EXCEPTION 'renewal_requires_billing_checkout' USING ERRCODE='22023'; END IF;
    FOR offer_n,due IN SELECT item->>'offer_code',(item->>'publication_due_minor')::bigint UNION ALL SELECT 'photo',(item->>'photos_due_minor')::bigint LOOP
      IF due IS NULL OR due<0 THEN RAISE EXCEPTION 'invalid_quote'; END IF;
      IF due=0 THEN CONTINUE; END IF;
      SELECT * INTO cat FROM pgi_ops.offer_catalog o WHERE o.code=offer_n AND o.defined AND o.checkout_enabled;
      IF NOT FOUND THEN RAISE EXCEPTION 'offer_not_enabled' USING ERRCODE='22023'; END IF;
      SELECT * INTO price FROM pgi_ops.stripe_price_catalog p WHERE p.offer_code=offer_n AND p.amount_minor=cat.amount_minor AND p.currency='EUR' AND p.livemode;
      IF NOT FOUND OR cat.amount_minor<=0 OR due%cat.amount_minor<>0 THEN RAISE EXCEPTION 'catalog_mismatch' USING ERRCODE='22023'; END IF;
      qty:=due/cat.amount_minor;
      IF qty<1 OR qty>8 OR (offer_n<>'photo' AND qty<>1) THEN RAISE EXCEPTION 'invalid_quantity'; END IF;
      lines:=lines||jsonb_build_array(jsonb_build_object('offer_code',offer_n,'draft_id',draft,'revision',item->>'revision','quantity',qty,'unit_minor',cat.amount_minor,'duration_days',CASE WHEN offer_n='photo' THEN NULL ELSE cat.duration_days END,'stripe_price_id',price.stripe_price));
      amount:=amount+due;
    END LOOP;
  END LOOP;
  FOR sel IN SELECT value FROM jsonb_array_elements(COALESCE(cart->'selections','[]'::jsonb)) LOOP
    IF COALESCE((sel->>'ready')::boolean,false) IS NOT TRUE OR sel->>'quote_id' IS NULL THEN RAISE EXCEPTION 'selection_requires_listing' USING ERRCODE='22023'; END IF;
    optid:=(sel->>'quote_id')::uuid;
    SELECT * INTO opt FROM pgi_ops.listing_option_orders WHERE id=optid AND user_id=uid AND status='quoted' AND quote_expires_at>now() FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'option_expired' USING ERRCODE='22023'; END IF;
    IF NOT EXISTS(SELECT 1 FROM public.pgi_public_listings l WHERE l.id=opt.listing_id AND l.country='FR') THEN RAISE EXCEPTION 'unsupported_market' USING ERRCODE='22023'; END IF;
    SELECT * INTO cat FROM pgi_ops.offer_catalog o WHERE o.code=opt.offer_code AND o.defined AND o.checkout_enabled AND o.amount_minor=opt.amount_minor AND o.currency='EUR';
    IF NOT FOUND THEN RAISE EXCEPTION 'option_not_enabled' USING ERRCODE='22023'; END IF;
    SELECT * INTO price FROM pgi_ops.stripe_price_catalog p WHERE p.offer_code=opt.offer_code AND p.amount_minor=cat.amount_minor AND p.currency='EUR' AND p.livemode;
    IF NOT FOUND THEN RAISE EXCEPTION 'catalog_mismatch'; END IF;
    lines:=lines||jsonb_build_array(jsonb_build_object('offer_code',opt.offer_code,'option_order_id',opt.id,'quantity',1,'unit_minor',cat.amount_minor,'duration_days',cat.duration_days,'stripe_price_id',price.stripe_price));
    amount:=amount+opt.amount_minor;
  END LOOP;
  IF amount<=0 OR amount<>p_expected_total_minor OR jsonb_array_length(lines)=0 OR jsonb_array_length(lines)>100 THEN RAISE EXCEPTION 'cart_price_changed_or_empty' USING ERRCODE='22023'; END IF;
  SELECT jsonb_agg(value ORDER BY value->>'draft_id',value->>'option_order_id',value->>'offer_code') INTO lines FROM jsonb_array_elements(lines);
  digest:=encode(sha256(convert_to(lines::text,'UTF8')),'hex');
  SELECT * INTO previous FROM pgi_ops.stripe_checkout_orders WHERE user_id=uid AND state IN ('reserved','session_open','pending_payment','paid_verified','review_required') ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF FOUND AND previous.state='reserved' AND previous.session_id IS NULL AND previous.expires_at<=now() THEN
    UPDATE pgi_ops.stripe_checkout_orders SET state='expired' WHERE id=previous.id;
    previous.id:=NULL;
  END IF;
  IF previous.id IS NOT NULL THEN
    IF previous.cart_digest<>digest OR previous.expires_at<=now() OR previous.state NOT IN ('reserved','session_open') THEN RAISE EXCEPTION 'active_order_requires_resolution' USING ERRCODE='22023'; END IF;
    order_row:=previous;
  ELSE
    INSERT INTO pgi_ops.stripe_checkout_orders(user_id,livemode,currency,total_minor,total_reference_eur_minor,idempotency_key,cart_digest,expires_at)
      VALUES(uid,true,'EUR',amount,amount,gen_random_uuid(),digest,now()+interval '60 minutes') RETURNING * INTO order_row;
    FOR ln IN SELECT value FROM jsonb_array_elements(lines) LOOP
      INSERT INTO pgi_ops.stripe_checkout_order_lines(order_id,offer_code,draft_id,option_order_id,revision,quantity,unit_minor,unit_reference_eur_minor,duration_days,stripe_price_id)
      VALUES(order_row.id,ln->>'offer_code',(ln->>'draft_id')::uuid,(ln->>'option_order_id')::uuid,ln->>'revision',(ln->>'quantity')::integer,(ln->>'unit_minor')::bigint,(ln->>'unit_minor')::bigint,(ln->>'duration_days')::integer,ln->>'stripe_price_id');
    END LOOP;
  END IF;
  RETURN jsonb_build_object('order_id',order_row.id,'session_id',order_row.session_id,'idempotency_key',order_row.idempotency_key,'currency','EUR','amount_minor',amount,'cart_digest',digest,'expires_at',order_row.expires_at,'lines',lines,'state',order_row.state);
END;
$function$
;

CREATE OR REPLACE FUNCTION public.pgi_cart_v2(p_action text DEFAULT 'get'::text, p_draft uuid DEFAULT NULL::uuid, p_offer text DEFAULT NULL::text, p_selection uuid DEFAULT NULL::uuid, p_listing uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE uid text; base jsonb; sel pgi_ops.cart_offer_selections%ROWTYPE; offer_row pgi_ops.offer_catalog%ROWTYPE; q jsonb; listings jsonb; selections jsonb; total bigint; selection_count int; result jsonb; changed boolean:=false; resolved_offer text;
BEGIN
 SELECT id::text INTO uid FROM neon_auth."user" WHERE id::text=auth.user_id() AND "emailVerified" IS TRUE AND banned IS NOT TRUE;
 IF uid IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
 IF p_action NOT IN ('get','add','remove','select','unselect','associate') THEN RAISE EXCEPTION 'invalid_action' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('pgi_cart:'||uid,0));
 IF p_action IN ('add','remove') THEN
   IF p_draft IS NULL OR p_offer IS NOT NULL OR p_selection IS NOT NULL OR p_listing IS NOT NULL THEN RAISE EXCEPTION 'invalid_action' USING ERRCODE='22023'; END IF;
   base:=public.pgi_cart_manage(p_action,p_draft);
   IF p_action='add' THEN
     SELECT pgi_ops.publication_offer(d.type,d.publication_days,d.transaction_type) INTO resolved_offer FROM public.pgi_customer_drafts d WHERE d.id=p_draft AND d.user_id=uid;
     DELETE FROM pgi_ops.cart_offer_selections WHERE user_id=uid AND offer_code=resolved_offer AND listing_id IS NULL;
   END IF;
 ELSE
   IF p_draft IS NOT NULL THEN RAISE EXCEPTION 'invalid_action' USING ERRCODE='22023'; END IF;
   IF p_action='select' THEN
     IF p_selection IS NOT NULL OR p_listing IS NOT NULL THEN RAISE EXCEPTION 'invalid_action' USING ERRCODE='22023'; END IF;
     SELECT * INTO offer_row FROM pgi_ops.offer_catalog WHERE code=p_offer AND defined AND code IN ('listing','stay30','business30','business90','business180','renewal','stay_renewal','bump','premium7','premium30');
     IF NOT FOUND THEN RAISE EXCEPTION 'unsupported_offer' USING ERRCODE='22023'; END IF;
     IF (SELECT count(*) FROM pgi_ops.cart_offer_selections WHERE user_id=uid)>=30 AND NOT EXISTS(SELECT 1 FROM pgi_ops.cart_offer_selections WHERE user_id=uid AND offer_code=p_offer AND listing_id IS NULL) THEN RAISE EXCEPTION 'cart_limit' USING ERRCODE='22023'; END IF;
     IF NOT (offer_row.service_kind='publication' AND EXISTS(SELECT 1 FROM pgi_ops.cart_entries c JOIN public.pgi_customer_drafts d ON d.id=c.draft_id AND d.user_id=uid WHERE c.user_id=uid AND c.active AND NOT EXISTS(SELECT 1 FROM public.pgi_listing_submissions s WHERE s.draft_id=d.id AND s.state='approved') AND pgi_ops.publication_offer(d.type,d.publication_days,d.transaction_type)=p_offer)) THEN
       INSERT INTO pgi_ops.cart_offer_selections(user_id,offer_code) VALUES(uid,p_offer) ON CONFLICT(user_id,offer_code,listing_id) DO NOTHING;
       changed:=FOUND;
     END IF;
   ELSIF p_action IN ('unselect','associate') THEN
     IF p_offer IS NOT NULL OR p_selection IS NULL OR (p_action='associate') IS DISTINCT FROM (p_listing IS NOT NULL) THEN RAISE EXCEPTION 'invalid_action' USING ERRCODE='22023'; END IF;
     SELECT * INTO sel FROM pgi_ops.cart_offer_selections WHERE id=p_selection AND user_id=uid FOR UPDATE;
     IF NOT FOUND THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
     IF p_action='unselect' THEN
       DELETE FROM pgi_ops.cart_offer_selections WHERE id=sel.id; changed:=FOUND;
     ELSE
       IF sel.offer_code NOT IN ('renewal','stay_renewal','bump','premium7','premium30') THEN RAISE EXCEPTION 'offer_requires_draft' USING ERRCODE='22023'; END IF;
       q:=pgi_ops.quote_listing_option(uid,p_listing,sel.offer_code);
       IF EXISTS(SELECT 1 FROM pgi_ops.cart_offer_selections WHERE user_id=uid AND offer_code=sel.offer_code AND listing_id=p_listing AND id<>sel.id) THEN
         DELETE FROM pgi_ops.cart_offer_selections WHERE id=sel.id;
       ELSE
         UPDATE pgi_ops.cart_offer_selections SET listing_id=p_listing,option_order_id=(q->>'order_id')::uuid,updated_at=now() WHERE id=sel.id;
       END IF;
       changed:=true;
     END IF;
   ELSIF p_offer IS NOT NULL OR p_selection IS NOT NULL OR p_listing IS NOT NULL THEN RAISE EXCEPTION 'invalid_action' USING ERRCODE='22023'; END IF;
   base:=public.pgi_cart_manage('get',NULL);
 END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id',s.id,'offer_code',s.offer_code,'amount_minor',o.amount_minor,'currency',o.currency,'duration_days',o.duration_days,'service_kind',o.service_kind,'listing_id',s.listing_id,'listing_title',l.title,'quote_id',q.id,'ready',COALESCE(q.status='quoted' AND q.quote_expires_at>now() AND q.amount_minor=o.amount_minor,false)) ORDER BY s.created_at,s.id),'[]'::jsonb),count(*)::int,COALESCE(sum(o.amount_minor),0) INTO selections,selection_count,total FROM pgi_ops.cart_offer_selections s JOIN pgi_ops.offer_catalog o ON o.code=s.offer_code AND o.defined LEFT JOIN pgi_ops.listing_option_orders q ON q.id=s.option_order_id AND q.user_id=uid LEFT JOIN public.pgi_public_listings l ON l.id=s.listing_id WHERE s.user_id=uid;
 IF selection_count>0 THEN SELECT COALESCE(jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'transaction_type',x.transaction_type,'type',x.type) ORDER BY x.title,x.id),'[]'::jsonb) INTO listings FROM (SELECT DISTINCT l.id,l.title,l.transaction_type,l.type FROM public.pgi_public_listings l JOIN public.pgi_listing_submissions s ON l.id=s.listing_id WHERE s.user_id=uid AND s.state='approved' AND l.published AND l.expires_at>now()-interval '30 days' ORDER BY l.title,l.id LIMIT 100)x; ELSE listings:='[]'::jsonb; END IF;
 RETURN base||jsonb_build_object('selections',selections,'eligible_listings',listings,'selection_count',selection_count,'count',(base->>'count')::int+selection_count,'total_due_minor',(base->>'total_due_minor')::bigint+total,'checkout_enabled',EXISTS(SELECT 1 FROM pgi_ops.stripe_runtime_config cfg WHERE cfg.singleton AND cfg.checkout_enabled AND cfg.domestic_no_vat_declared AND ((cfg.public_checkout_enabled AND cfg.invoice_legal_ready) OR EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id::text=uid AND lower(u.email)='contact.pgi.estate@gmail.com'))),'selection_changed',changed);
END $function$
;

UPDATE pgi_ops.stripe_runtime_config SET domestic_no_vat_declared=true,tax_declaration_at=now(),updated_at=now() WHERE singleton AND checkout_enabled=false AND billing_enabled=false;
