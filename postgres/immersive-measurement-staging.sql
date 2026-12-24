-- QA only. Authoritative reporting, no external analytics requests or customer data.
-- Reporting in settlement currency; reference EUR is NOT a net receipt.
CREATE FUNCTION pgi_immersive.paid_option_report(p_from timestamptz,p_to timestamptz)
RETURNS TABLE(sku text,currency text,orders bigint,units bigint,gross_minor numeric,reference_eur_minor numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pgi_ops,pgi_immersive AS $$
 SELECT l.offer_code,o.currency,count(DISTINCT o.id),sum(l.quantity)::bigint,
 sum(l.unit_minor::numeric*l.quantity),sum(l.unit_reference_eur_minor::numeric*l.quantity)
 FROM pgi_ops.stripe_checkout_orders o
 JOIN pgi_ops.stripe_checkout_order_lines l ON l.order_id=o.id
 WHERE p_from<p_to AND p_to<=p_from+interval '366 days'
 AND o.livemode AND o.paid_at>=p_from AND o.paid_at<p_to
 AND o.state='fulfilled' AND o.fulfilled_at IS NOT NULL AND l.applied_at IS NOT NULL
 AND l.offer_code IN ('immersive_video','immersive_360','immersive_3d','immersive_pack')
 AND EXISTS(SELECT 1 FROM pgi_immersive.order_media m WHERE m.line_id=l.id)
 GROUP BY l.offer_code,o.currency ORDER BY l.offer_code,o.currency
$$;
REVOKE ALL ON FUNCTION pgi_immersive.paid_option_report(timestamptz,timestamptz) FROM PUBLIC,anonymous,authenticated;

-- A consented browser may request only its own verified order confirmation.
-- No emails, names, listing title, contact IDs, or checkout-session identifiers.
-- Return the entire receipt for a single purchase event, never a separate purchase
-- for each addon. The browser never supplies price/quantity/payment state.
CREATE FUNCTION public.pgi_immersive_measurement_receipt(p_order uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive,auth AS $$
DECLARE o pgi_ops.stripe_checkout_orders%ROWTYPE; actor text:=auth.user_id(); rows jsonb;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 SELECT * INTO o FROM pgi_ops.stripe_checkout_orders WHERE id=p_order AND user_id=actor;
 IF NOT FOUND THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 IF NOT o.livemode OR o.state<>'fulfilled' OR o.paid_at IS NULL OR o.fulfilled_at IS NULL OR o.total_minor<=0 THEN RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM pgi_ops.stripe_checkout_order_lines l JOIN pgi_immersive.order_media m ON m.line_id=l.id WHERE l.order_id=o.id AND l.applied_at IS NOT NULL) THEN RETURN NULL; END IF;
 SELECT jsonb_agg(jsonb_build_object('sku',l.offer_code,'unitMinor',l.unit_minor,'quantity',l.quantity) ORDER BY l.id)
 INTO rows FROM pgi_ops.stripe_checkout_order_lines l WHERE l.order_id=o.id;
 IF rows IS NULL OR EXISTS(SELECT 1 FROM pgi_ops.stripe_checkout_order_lines l WHERE l.order_id=o.id AND (l.applied_at IS NULL OR l.quantity<=0 OR l.unit_minor<0)) OR
 (SELECT sum(l.quantity::numeric*l.unit_minor) FROM pgi_ops.stripe_checkout_order_lines l WHERE l.order_id=o.id)<>o.total_minor THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('verified',true,'transactionId','pgi-'||o.id::text,'currency',upper(o.currency),'totalMinor',o.total_minor,'lines',rows);
END $$;
REVOKE ALL ON FUNCTION public.pgi_immersive_measurement_receipt(uuid) FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION public.pgi_immersive_measurement_receipt(uuid) TO authenticated;

-- Private existing-contact-only CRM snapshot. No new contact, deal, or marketing
-- opt-in is created by this reporting function. Absolute cumulative counts make
-- retries idempotent and avoid incrementing analytics twice.
CREATE FUNCTION pgi_immersive.crm_option_snapshot(p_contact text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive AS $$
 SELECT CASE WHEN count(DISTINCT a.user_id)=1 THEN jsonb_build_object(
 'contactId',p_contact,
 'pgi_immersive_video_count',count(l.id) FILTER(WHERE l.offer_code='immersive_video'),
 'pgi_immersive_360_count',count(l.id) FILTER(WHERE l.offer_code='immersive_360'),
 'pgi_immersive_3d_count',count(l.id) FILTER(WHERE l.offer_code='immersive_3d'),
 'pgi_immersive_pack_count',count(l.id) FILTER(WHERE l.offer_code='immersive_pack'),
 'pgi_immersive_last_paid',max(o.paid_at) FILTER(WHERE l.id IS NOT NULL)) ELSE NULL END
 FROM public.pgi_client_admin a
 LEFT JOIN pgi_ops.stripe_checkout_orders o ON o.user_id=a.user_id::text AND o.livemode AND o.state='fulfilled' AND o.paid_at IS NOT NULL AND o.fulfilled_at IS NOT NULL
 LEFT JOIN pgi_ops.stripe_checkout_order_lines l ON l.order_id=o.id AND l.applied_at IS NOT NULL AND l.offer_code IN ('immersive_video','immersive_360','immersive_3d','immersive_pack') AND EXISTS(SELECT 1 FROM pgi_immersive.order_media m WHERE m.line_id=l.id)
 WHERE p_contact ~ '^[0-9]{1,30}$' AND a.crm_contact_id::text=p_contact AND a.crm_synced_at IS NOT NULL
$$;
REVOKE ALL ON FUNCTION pgi_immersive.crm_option_snapshot(text) FROM PUBLIC,anonymous,authenticated;

-- No checkout IDs in the URL or browser analytics. On a consented, authenticated
-- return to the account, recover recent complete receipts directly from payment truth.
CREATE FUNCTION public.pgi_immersive_recent_receipts() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive,auth AS $$
DECLARE actor text:=auth.user_id(); data jsonb;
BEGIN
 IF actor IS NULL THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(r.receipt),'[]'::jsonb) INTO data FROM (
  SELECT public.pgi_immersive_measurement_receipt(o.id) AS receipt
  FROM pgi_ops.stripe_checkout_orders o
  WHERE o.user_id=actor AND o.livemode AND o.state='fulfilled' AND o.paid_at>=now()-interval '24 hours' AND o.fulfilled_at IS NOT NULL
  AND EXISTS(SELECT 1 FROM pgi_ops.stripe_checkout_order_lines l JOIN pgi_immersive.order_media m ON m.line_id=l.id WHERE l.order_id=o.id)
  ORDER BY o.paid_at DESC LIMIT 20
 ) r WHERE r.receipt IS NOT NULL;
 RETURN data;
END $$;
REVOKE ALL ON FUNCTION public.pgi_immersive_recent_receipts() FROM PUBLIC,anonymous,authenticated;
GRANT EXECUTE ON FUNCTION public.pgi_immersive_recent_receipts() TO authenticated;
