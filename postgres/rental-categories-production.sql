-- Expand the live customer portal categories without changing existing rows or prices.
BEGIN;
ALTER TABLE public.pgi_customer_drafts DROP CONSTRAINT pgi_customer_drafts_transaction_type_check, ADD CONSTRAINT pgi_customer_drafts_transaction_type_check CHECK (transaction_type IN ('sale','rent','invest','seasonal','colocation','short_stay'));
ALTER TABLE public.pgi_public_listings DROP CONSTRAINT pgi_public_listings_transaction_type_check, ADD CONSTRAINT pgi_public_listings_transaction_type_check CHECK (transaction_type IN ('sale','rent','invest','seasonal','colocation','short_stay'));
COMMIT;
