-- Test checkout records are deliberately not reusable as live payment records.
CREATE TABLE checkout_links (order_id TEXT PRIMARY KEY REFERENCES orders(id),listing_id TEXT NOT NULL REFERENCES listings(id),listing_version INTEGER NOT NULL,price_id TEXT NOT NULL,mode TEXT NOT NULL CHECK(mode='test'),session_id TEXT UNIQUE,checkout_url TEXT,created_at INTEGER NOT NULL,UNIQUE(listing_id,listing_version));
CREATE TRIGGER paid_grant_matches_checkout BEFORE INSERT ON publication_grants WHEN NEW.kind='paid' BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM orders o JOIN checkout_links c ON c.order_id=o.id WHERE o.id=NEW.order_id AND o.tenant_id=NEW.tenant_id AND o.state='paid' AND c.listing_id=NEW.listing_id AND c.mode='test') THEN RAISE(ABORT,'invalid_paid_grant') END;
END;
