-- PostgreSQL conflict target must be explicit, including in an ON CONFLICT expression.
-- Apply after 0001; no data is deleted or rewritten.
CREATE OR REPLACE FUNCTION pgi_contact_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
INSERT INTO listing_stats(listing_id,contacts) VALUES(NEW.listing_id,1)
ON CONFLICT(listing_id) DO UPDATE SET contacts=listing_stats.contacts+1;
RETURN NEW;
END;
$$;
