-- Role pgi_stripe_webhook_ingest is created separately, with a unique secret and no role memberships.
CREATE FUNCTION pgi_ops.pgi_stripe_ingest_verified_event(p_event_id text,p_event_type text,p_resource_id text,p_live boolean,p_signed_at bigint)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pgi_ops AS $$
DECLARE expected_prefix text; seen boolean;
BEGIN
 IF p_live IS DISTINCT FROM true OR p_event_id IS NULL OR p_event_id !~ '^evt_[A-Za-z0-9_]{1,150}$' OR p_signed_at IS NULL OR abs(extract(epoch from clock_timestamp())-p_signed_at)>360 THEN
   RAISE EXCEPTION 'invalid event' USING ERRCODE='22023';
 END IF;
 expected_prefix:=CASE
 WHEN p_event_type IN ('checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired') THEN 'cs_live_'
 WHEN p_event_type IN ('invoice.paid','invoice.payment_failed') THEN 'in_'
 WHEN p_event_type IN ('customer.subscription.created','customer.subscription.updated','customer.subscription.deleted','customer.subscription.paused','customer.subscription.resumed') THEN 'sub_'
 WHEN p_event_type='charge.refunded' THEN 'ch_'
 WHEN p_event_type='charge.dispute.created' THEN 'dp_'
 WHEN p_event_type='radar.early_fraud_warning.created' THEN 'issfr_'
 ELSE NULL END;
 IF expected_prefix IS NULL OR p_resource_id IS NULL OR p_resource_id !~ '^[A-Za-z0-9_]{3,180}$' OR left(p_resource_id,length(expected_prefix))<>expected_prefix THEN
   RAISE EXCEPTION 'invalid resource' USING ERRCODE='22023';
 END IF;
 INSERT INTO pgi_ops.stripe_verified_events(event_id,event_type,livemode,stripe_resource_id,signed_at,handling_state)
 VALUES (p_event_id,p_event_type,true,p_resource_id,to_timestamp(p_signed_at),'received') ON CONFLICT(event_id) DO NOTHING;
 SELECT EXISTS(SELECT 1 FROM pgi_ops.stripe_verified_events e WHERE e.event_id=p_event_id AND e.event_type=p_event_type AND e.stripe_resource_id=p_resource_id AND e.livemode) INTO seen;
 RETURN seen;
END $$;
REVOKE ALL ON FUNCTION pgi_ops.pgi_stripe_ingest_verified_event(text,text,text,boolean,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION pgi_ops.pgi_stripe_ingest_verified_event(text,text,text,boolean,bigint) TO pgi_stripe_webhook_ingest;
