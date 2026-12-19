-- PGI Estate Stripe catalog and checkout preparation.
-- No live checkout or recurring billing is enabled by this migration.
-- User confirmed no current VAT remittance; legal/international tax review remains separate.
CREATE TABLE IF NOT EXISTS pgi_ops.stripe_recurring_price_catalog (offer_code text PRIMARY KEY REFERENCES pgi_ops.offer_catalog(code),stripe_account text NOT NULL CHECK(stripe_account='acct_1UmytlL1YDD20vyK'),stripe_product text NOT NULL,stripe_price text NOT NULL UNIQUE,amount_minor integer NOT NULL CHECK(amount_minor>0),currency text NOT NULL CHECK(currency='EUR'),interval_days integer NOT NULL CHECK(interval_days IN (30,90,180)),livemode boolean NOT NULL CHECK(livemode),verified_at timestamptz NOT NULL, billing_enabled boolean NOT NULL DEFAULT false);

REVOKE ALL ON pgi_ops.stripe_recurring_price_catalog FROM PUBLIC, pgi_stripe_webhook_ingest;

INSERT INTO pgi_ops.stripe_recurring_price_catalog(offer_code,stripe_account,stripe_product,stripe_price,amount_minor,currency,interval_days,livemode,verified_at) VALUES ('business180','acct_1UmytlL1YDD20vyK','pgi_estate_business180','price_1UoItzL1YDD20vyKLnxhDzKK',14900,'EUR',180,true,now()),('business30','acct_1UmytlL1YDD20vyK','pgi_estate_business30','price_1UoItyL1YDD20vyKNkOEEBmJ',6900,'EUR',30,true,now()),('business90','acct_1UmytlL1YDD20vyK','pgi_estate_business90','price_1UoItyL1YDD20vyKcinhFb6n',10900,'EUR',90,true,now()),('renewal','acct_1UmytlL1YDD20vyK','pgi_estate_renewal','price_1UoItwL1YDD20vyKZsvupZRp',390,'EUR',30,true,now()),('stay_renewal','acct_1UmytlL1YDD20vyK','pgi_estate_stay_renewal','price_1UoItxL1YDD20vyKbk1pgRPr',990,'EUR',30,true,now()) ON CONFLICT(offer_code) DO NOTHING RETURNING offer_code,amount_minor,interval_days,billing_enabled;

CREATE TABLE IF NOT EXISTS pgi_ops.stripe_runtime_config (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  checkout_enabled boolean NOT NULL DEFAULT false,
  billing_enabled boolean NOT NULL DEFAULT false,
  domestic_no_vat_declared boolean NOT NULL DEFAULT false,
  tax_declaration_at timestamptz,
  launch_scope text NOT NULL DEFAULT 'FR_EUR_ONLY' CHECK(launch_scope IN ('FR_EUR_ONLY')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK(NOT billing_enabled OR checkout_enabled)
);

INSERT INTO pgi_ops.stripe_runtime_config(singleton,domestic_no_vat_declared,tax_declaration_at) VALUES(true,true,now()) ON CONFLICT(singleton) DO UPDATE SET domestic_no_vat_declared=EXCLUDED.domestic_no_vat_declared,tax_declaration_at=EXCLUDED.tax_declaration_at,updated_at=now();

REVOKE ALL ON pgi_ops.stripe_runtime_config FROM PUBLIC,pgi_stripe_webhook_ingest;

ALTER TABLE pgi_ops.stripe_checkout_order_lines ADD COLUMN IF NOT EXISTS stripe_price_id text CHECK(stripe_price_id ~ '^price_[A-Za-z0-9_]{3,150}$');

CREATE OR REPLACE FUNCTION public.pgi_stripe_checkout_reserve(p_expected_total_minor bigint,p_expected_currency text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $$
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
  IF FOUND THEN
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
$$;

REVOKE ALL ON FUNCTION public.pgi_stripe_checkout_reserve(bigint,text) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.pgi_stripe_checkout_reserve(bigint,text) TO authenticated;
