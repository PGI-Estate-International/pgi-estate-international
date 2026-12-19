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
 UPDATE pgi_ops.stripe_verified_events SET handling_state='handled',processed_at=now() WHERE event_type='invoice.paid' AND stripe_resource_id=inv AND livemode AND handling_state IN ('received','review_required');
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
 IF ev.event_type='invoice.paid' AND EXISTS(SELECT 1 FROM pgi_ops.customer_invoices WHERE stripe_invoice_id=ev.stripe_resource_id) THEN UPDATE pgi_ops.stripe_verified_events SET handling_state='handled',processed_at=now() WHERE event_id=ev.event_id;RETURN true;END IF;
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
