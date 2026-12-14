-- Additive migration. Existing drafts stay private. The public catalogue is a separate
-- moderator-controlled table, never an automatic view of customer drafts.
ALTER TABLE public.pgi_customer_drafts
 ADD COLUMN IF NOT EXISTS postal_code text CHECK (postal_code IS NULL OR char_length(postal_code) BETWEEN 1 AND 20),
 ADD COLUMN IF NOT EXISTS rooms smallint CHECK (rooms IS NULL OR rooms BETWEEN 0 AND 100),
 ADD COLUMN IF NOT EXISTS bedrooms smallint CHECK (bedrooms IS NULL OR bedrooms BETWEEN 0 AND 100),
 ADD COLUMN IF NOT EXISTS amenities text[] NOT NULL DEFAULT '{}' CHECK (amenities <@ ARRAY['balcony','terrace','garden','parking','garage','elevator','pool','cellar','accessible','furnished']::text[]),
 ADD COLUMN IF NOT EXISTS energy_class text CHECK (energy_class IS NULL OR energy_class IN ('A','B','C','D','E','F','G'));
CREATE TABLE IF NOT EXISTS public.pgi_public_listings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 country text NOT NULL CHECK (country = ANY(ARRAY['AD','AT','AU','BE','BG','BR','CA','CH','CY','CZ','DE','DK','EE','ES','FI','FR','GB','GR','HR','HU','IE','IL','IS','IT','LI','LT','LU','LV','MC','MT','MX','NL','NO','NZ','PL','PT','RO','SE','SI','SK','SM','US','VA'])),
 city text NOT NULL CHECK (char_length(btrim(city)) BETWEEN 1 AND 150),
 postal_code text CHECK (postal_code IS NULL OR char_length(postal_code) BETWEEN 1 AND 20),
 type text NOT NULL CHECK (type IN ('house','flat','villa','land','office','shop','hotel','garage','building','warehouse','castle','new_development')),
 transaction_type text NOT NULL CHECK (transaction_type IN ('sale','rent','invest','seasonal')),
 currency text NOT NULL CHECK (currency IN ('AUD','BRL','CAD','CHF','CZK','DKK','EUR','GBP','HUF','ILS','ISK','MXN','NOK','NZD','PLN','RON','SEK','USD')),
 price_minor bigint NOT NULL CHECK (price_minor BETWEEN 1 AND 1000000000000000),
 area_m2 numeric NOT NULL CHECK (area_m2>0),
 rooms smallint CHECK (rooms IS NULL OR rooms BETWEEN 0 AND 100),
 bedrooms smallint CHECK (bedrooms IS NULL OR bedrooms BETWEEN 0 AND 100),
 amenities text[] NOT NULL DEFAULT '{}' CHECK (amenities <@ ARRAY['balcony','terrace','garden','parking','garage','elevator','pool','cellar','accessible','furnished']::text[]),
 energy_class text CHECK (energy_class IS NULL OR energy_class IN ('A','B','C','D','E','F','G')),
 title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 150),
 description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 12000),
 published boolean NOT NULL DEFAULT false,
 published_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz
);
ALTER TABLE public.pgi_public_listings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pgi_public_listings FROM PUBLIC, anonymous, authenticated;
GRANT SELECT ON public.pgi_public_listings TO anonymous, authenticated;
CREATE POLICY pgi_catalog_public_select ON public.pgi_public_listings FOR SELECT TO anonymous, authenticated USING (published AND (expires_at IS NULL OR expires_at>now()));
CREATE INDEX IF NOT EXISTS pgi_public_market_recent ON public.pgi_public_listings(country,transaction_type,type,published_at DESC,id) WHERE published;
CREATE INDEX IF NOT EXISTS pgi_public_price ON public.pgi_public_listings(currency,price_minor,id) WHERE published;
CREATE INDEX IF NOT EXISTS pgi_public_amenities ON public.pgi_public_listings USING gin(amenities) WHERE published;
