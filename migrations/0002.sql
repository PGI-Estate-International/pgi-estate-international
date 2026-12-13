-- Server-managed identities, sessions, moderation and economic controls.
CREATE TABLE identities (email TEXT PRIMARY KEY,account_id TEXT NOT NULL UNIQUE REFERENCES accounts(id));
CREATE TABLE login_challenges (digest TEXT PRIMARY KEY,email TEXT NOT NULL,locale TEXT NOT NULL,currency TEXT NOT NULL,expires_at INTEGER NOT NULL);
CREATE INDEX login_expiry ON login_challenges(expires_at);
CREATE TABLE sessions (digest TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,expires_at INTEGER NOT NULL);
CREATE INDEX session_expiry ON sessions(expires_at);
CREATE TABLE staff (account_id TEXT PRIMARY KEY REFERENCES accounts(id),role TEXT NOT NULL CHECK(role IN('admin','moderator')));
CREATE TABLE rate_buckets (key TEXT PRIMARY KEY,window INTEGER NOT NULL,hits INTEGER NOT NULL);
CREATE TABLE free_claims (account_id TEXT PRIMARY KEY REFERENCES accounts(id),listing_id TEXT NOT NULL UNIQUE REFERENCES listings(id),created_at INTEGER NOT NULL);
CREATE TABLE reviews (listing_id TEXT NOT NULL REFERENCES listings(id),source_version INTEGER NOT NULL,rule_version TEXT NOT NULL,reviewer_id TEXT NOT NULL REFERENCES staff(account_id),created_at INTEGER NOT NULL,PRIMARY KEY(listing_id,source_version));
CREATE TABLE contacts (id TEXT PRIMARY KEY,listing_id TEXT NOT NULL REFERENCES listings(id),sender_id TEXT NOT NULL REFERENCES accounts(id),tenant_id TEXT NOT NULL REFERENCES tenants(id),body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 4000),created_at INTEGER NOT NULL,FOREIGN KEY(listing_id,tenant_id) REFERENCES listings(id,tenant_id));
CREATE INDEX contacts_owner ON contacts(tenant_id,created_at DESC);
CREATE TABLE replies (id TEXT PRIMARY KEY,contact_id TEXT NOT NULL REFERENCES contacts(id),sender_id TEXT NOT NULL REFERENCES accounts(id),body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 4000),created_at INTEGER NOT NULL);
CREATE TABLE offers (id TEXT PRIMARY KEY,name TEXT NOT NULL,currency TEXT NOT NULL,amount_minor INTEGER NOT NULL CHECK(amount_minor>0),kind TEXT NOT NULL CHECK(kind IN('publication','boost','subscription','credits')),enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)),provider_price_id TEXT, CHECK(enabled=0 OR provider_price_id IS NOT NULL));
INSERT INTO offers(id,name,currency,amount_minor,kind) VALUES ('listing','Publication / renouvellement 30 jours','EUR',100,'publication'),('bump','Remontée','EUR',190,'boost'),('premium7','Premium 7 jours','EUR',490,'boost'),('premium30','Premium 30 jours','EUR',990,'boost'),('credits10','10 crédits','EUR',900,'credits'),('starter','Starter','EUR',990,'subscription'),('pro','Pro','EUR',2990,'subscription'),('business','Business','EUR',7990,'subscription');
CREATE TABLE journal (id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),kind TEXT NOT NULL CHECK(kind IN('receipt','refund','fee','payout')),currency TEXT NOT NULL,amount_minor INTEGER NOT NULL CHECK(amount_minor>0),debit_account TEXT NOT NULL,credit_account TEXT NOT NULL CHECK(credit_account<>debit_account),source_ref TEXT NOT NULL UNIQUE,created_at INTEGER NOT NULL);
CREATE TABLE listing_stats (listing_id TEXT PRIMARY KEY REFERENCES listings(id),contacts INTEGER NOT NULL DEFAULT 0 CHECK(contacts>=0));
-- Activation demands an approved review and an unexpired grant. Existing migrations contain no live data.
CREATE TRIGGER active_requires_grant BEFORE UPDATE OF state ON listings WHEN NEW.state='active' BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM publication_grants g WHERE g.listing_id=NEW.id AND g.tenant_id=NEW.tenant_id AND g.expires_at>=NEW.expires_at AND g.created_at<=NEW.published_at AND (g.kind='first_free' AND EXISTS(SELECT 1 FROM free_claims f WHERE f.listing_id=NEW.id) OR g.kind='paid' AND EXISTS(SELECT 1 FROM orders o WHERE o.id=g.order_id AND o.tenant_id=g.tenant_id AND o.state='paid'))) THEN RAISE(ABORT,'grant_required') END;
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM reviews r WHERE r.listing_id=NEW.id AND r.source_version=OLD.version AND r.rule_version=NEW.rule_version) THEN RAISE(ABORT,'review_required') END;
END;
CREATE TRIGGER active_insert_block BEFORE INSERT ON listings WHEN NEW.state='active' BEGIN SELECT RAISE(ABORT,'insert_draft_first'); END;
CREATE TRIGGER contact_count AFTER INSERT ON contacts BEGIN INSERT INTO listing_stats(listing_id,contacts) VALUES(NEW.listing_id,1) ON CONFLICT(listing_id) DO UPDATE SET contacts=contacts+1; END;
CREATE TRIGGER claim_requires_review BEFORE INSERT ON free_claims BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM listings l JOIN reviews r ON r.listing_id=l.id AND r.source_version=l.version JOIN markets m ON m.country=l.country AND m.enabled=1 AND m.rule_version=r.rule_version JOIN members u ON u.tenant_id=l.tenant_id AND u.account_id=NEW.account_id AND u.role='owner' WHERE l.id=NEW.listing_id AND l.state='review') THEN RAISE(ABORT,'review_required') END;
END;
