CREATE TABLE public.pgi_customer_drafts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id text NOT NULL DEFAULT auth.user_id(),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 country text NOT NULL CHECK(country IN ('AD','AT','AU','BE','BG','BR','CA','CH','CY','CZ','DE','DK','EE','ES','FI','FR','GB','GR','HR','HU','IE','IL','IS','IT','LI','LT','LU','LV','MC','MT','MX','NL','NO','NZ','PL','PT','RO','SE','SI','SK','SM','US','VA')),
 city text NOT NULL CHECK(length(btrim(city)) BETWEEN 1 AND 150),
 type text NOT NULL CHECK(type IN ('house','flat','villa','land','office','shop','hotel','garage','building','warehouse','castle','new_development')),
 transaction_type text NOT NULL CHECK(transaction_type IN ('sale','rent','invest','seasonal')),
 currency text NOT NULL CHECK(currency IN ('AUD','BRL','CAD','CHF','CZK','DKK','EUR','GBP','HUF','ILS','ISK','MXN','NOK','NZD','PLN','RON','SEK','USD')),
 price_minor bigint NOT NULL CHECK(price_minor BETWEEN 1 AND 1000000000000000),
 area_m2 numeric(12,2) NOT NULL CHECK(area_m2>0),
 title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 150),
 description text NOT NULL CHECK(length(btrim(description)) BETWEEN 1 AND 12000)
);

CREATE INDEX pgi_customer_drafts_owner ON public.pgi_customer_drafts(user_id,updated_at DESC);

ALTER TABLE public.pgi_customer_drafts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.pgi_customer_drafts FROM PUBLIC, anonymous, authenticated;

GRANT SELECT ON public.pgi_customer_drafts TO authenticated;

GRANT INSERT(country,city,type,transaction_type,currency,price_minor,area_m2,title,description) ON public.pgi_customer_drafts TO authenticated;

GRANT UPDATE(country,city,type,transaction_type,currency,price_minor,area_m2,title,description) ON public.pgi_customer_drafts TO authenticated;

CREATE POLICY customer_drafts_select ON public.pgi_customer_drafts FOR SELECT TO authenticated USING (auth.user_id() IS NOT NULL AND auth.user_id()=user_id);

CREATE POLICY customer_drafts_insert ON public.pgi_customer_drafts FOR INSERT TO authenticated WITH CHECK (auth.user_id() IS NOT NULL AND auth.user_id()=user_id);

CREATE POLICY customer_drafts_update ON public.pgi_customer_drafts FOR UPDATE TO authenticated USING (auth.user_id() IS NOT NULL AND auth.user_id()=user_id) WITH CHECK (auth.user_id() IS NOT NULL AND auth.user_id()=user_id);

CREATE FUNCTION pgi_intake.customer_draft_quota() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  PERFORM pg_advisory_xact_lock(hashtextextended('pgi-drafts:'||NEW.user_id,0));
  IF (SELECT count(*) FROM public.pgi_customer_drafts WHERE user_id=NEW.user_id)>=25 THEN RAISE EXCEPTION 'draft_limit'; END IF;
 ELSE NEW.updated_at=now();
 END IF;
 RETURN NEW;
END $$;

REVOKE ALL ON FUNCTION pgi_intake.customer_draft_quota() FROM PUBLIC, anonymous, authenticated;

CREATE TRIGGER pgi_customer_drafts_quota BEFORE INSERT OR UPDATE ON public.pgi_customer_drafts FOR EACH ROW EXECUTE FUNCTION pgi_intake.customer_draft_quota();
