CREATE TABLE IF NOT EXISTS pgi_ops.stripe_checkout_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id text NOT NULL,
 session_id text UNIQUE CHECK(session_id IS NULL OR session_id LIKE 'cs_%'),
 payment_intent_id text UNIQUE CHECK(payment_intent_id IS NULL OR payment_intent_id LIKE 'pi_%'),
 livemode boolean NOT NULL,
 currency text NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 total_minor bigint NOT NULL CHECK(total_minor>0),
 total_reference_eur_minor bigint NOT NULL CHECK(total_reference_eur_minor>0),
 idempotency_key uuid NOT NULL UNIQUE,
 cart_digest text NOT NULL CHECK(cart_digest ~ '^[a-f0-9]{64}$'),
 state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','session_open','pending_payment','paid_verified','fulfilled','expired','failed','review_required','refunded','disputed')),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 paid_at timestamptz,
 fulfilled_at timestamptz,
 CHECK(expires_at>created_at),
 CHECK(state NOT IN ('paid_verified','fulfilled') OR (session_id IS NOT NULL AND paid_at IS NOT NULL)),
 CHECK(state<>'fulfilled' OR fulfilled_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS stripe_checkout_orders_user_idx ON pgi_ops.stripe_checkout_orders(user_id,created_at DESC);

CREATE TABLE IF NOT EXISTS pgi_ops.stripe_checkout_order_lines (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL REFERENCES pgi_ops.stripe_checkout_orders(id) ON DELETE RESTRICT,
 offer_code text NOT NULL REFERENCES pgi_ops.offer_catalog(code),
 draft_id uuid REFERENCES public.pgi_customer_drafts(id) ON DELETE RESTRICT,
 option_order_id uuid REFERENCES pgi_ops.listing_option_orders(id) ON DELETE RESTRICT,
 revision text,
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 8),
 unit_minor bigint NOT NULL CHECK(unit_minor>0),
 unit_reference_eur_minor bigint NOT NULL CHECK(unit_reference_eur_minor>0),
 duration_days integer CHECK(duration_days IS NULL OR duration_days IN (7,30,90,180)),
 applied_at timestamptz,
 CHECK((draft_id IS NULL)<>(option_order_id IS NULL)),
 CHECK(draft_id IS NULL OR revision ~ '^[a-f0-9]{64}$'),
 UNIQUE NULLS NOT DISTINCT(order_id,offer_code,draft_id,option_order_id)
);

CREATE INDEX IF NOT EXISTS stripe_checkout_order_lines_draft_idx ON pgi_ops.stripe_checkout_order_lines(draft_id) WHERE draft_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS pgi_ops.stripe_verified_events (
 event_id text PRIMARY KEY CHECK(event_id LIKE 'evt_%'),
 event_type text NOT NULL,
 livemode boolean NOT NULL,
 stripe_resource_id text NOT NULL,
 signed_at timestamptz NOT NULL,
 received_at timestamptz NOT NULL DEFAULT now(),
 handling_state text NOT NULL DEFAULT 'received' CHECK(handling_state IN ('received','handled','review_required')),
 processed_at timestamptz
);

CREATE TABLE IF NOT EXISTS pgi_ops.stripe_renewal_agreements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 draft_id uuid NOT NULL REFERENCES public.pgi_customer_drafts(id) ON DELETE RESTRICT,
 user_id text NOT NULL,
 offer_code text NOT NULL REFERENCES pgi_ops.offer_catalog(code),
 duration_days integer NOT NULL CHECK(duration_days IN (30,90,180)),
 amount_minor bigint NOT NULL CHECK(amount_minor>0),
 currency text NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 reference_eur_minor bigint NOT NULL CHECK(reference_eur_minor>0),
 consent_at timestamptz NOT NULL,
 consent_version text NOT NULL,
 stripe_customer_id text,
 stripe_subscription_id text UNIQUE,
 stripe_recurring_price_id text,
 state text NOT NULL DEFAULT 'consented' CHECK(state IN ('consented','pending','active','past_due','cancel_at_period_end','canceled','review_required')),
 current_period_end timestamptz,
 canceled_at timestamptz,
 CHECK(state NOT IN ('active','past_due','cancel_at_period_end') OR (stripe_customer_id IS NOT NULL AND stripe_subscription_id IS NOT NULL AND stripe_recurring_price_id IS NOT NULL AND current_period_end IS NOT NULL)),
 CHECK(state<>'canceled' OR canceled_at IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS stripe_renewal_one_current_per_draft ON pgi_ops.stripe_renewal_agreements(draft_id) WHERE state IN ('consented','pending','active','past_due','cancel_at_period_end');

ALTER TABLE pgi_ops.stripe_checkout_orders ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON pgi_ops.stripe_checkout_orders FROM PUBLIC, authenticated;

ALTER TABLE pgi_ops.stripe_checkout_order_lines ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON pgi_ops.stripe_checkout_order_lines FROM PUBLIC, authenticated;

ALTER TABLE pgi_ops.stripe_verified_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON pgi_ops.stripe_verified_events FROM PUBLIC, authenticated;

ALTER TABLE pgi_ops.stripe_renewal_agreements ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON pgi_ops.stripe_renewal_agreements FROM PUBLIC, authenticated;
