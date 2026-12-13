-- PostgreSQL 18 initial schema; all markets and offers disabled.
CREATE TABLE markets (country TEXT PRIMARY KEY CHECK(length(country)=2), enabled SMALLINT NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)), rule_version TEXT, CHECK(enabled=0 OR rule_version IS NOT NULL));
-- pgi-statement
CREATE TABLE accounts (id TEXT PRIMARY KEY, created_at BIGINT NOT NULL, verified_at BIGINT, locale TEXT NOT NULL, currency TEXT NOT NULL CHECK(length(currency)=3));
-- pgi-statement
CREATE TABLE tenants (id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN('individual','professional')), created_at BIGINT NOT NULL);
-- pgi-statement
CREATE TABLE members (tenant_id TEXT NOT NULL REFERENCES tenants(id), account_id TEXT NOT NULL REFERENCES accounts(id), role TEXT NOT NULL CHECK(role IN('owner','editor','viewer')), PRIMARY KEY(tenant_id,account_id));
-- pgi-statement
CREATE TABLE listings (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id), country TEXT NOT NULL REFERENCES markets(country), city TEXT NOT NULL CHECK(length(trim(city)) BETWEEN 1 AND 150), postal_code TEXT, type TEXT NOT NULL CHECK(type IN('house','flat','villa','land','office','shop','hotel','garage','building','warehouse','castle','new_development')), transaction_type TEXT NOT NULL CHECK(transaction_type IN('sale','rent','seasonal','invest')), price_minor BIGINT NOT NULL CHECK(price_minor>0), currency TEXT NOT NULL CHECK(length(currency)=3), area_m2 DOUBLE PRECISION NOT NULL CHECK(area_m2>0), rooms INTEGER CHECK(rooms>=0), bedrooms INTEGER CHECK(bedrooms>=0), bathrooms INTEGER CHECK(bathrooms>=0), title TEXT NOT NULL CHECK(length(title)<=150), description TEXT NOT NULL CHECK(length(description)<=20000), original_lang TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'draft' CHECK(state IN('draft','review','awaiting_payment','active','inactive','expired','suspended','archived')), version INTEGER NOT NULL DEFAULT 1 CHECK(version>0), created_at BIGINT NOT NULL, updated_at BIGINT NOT NULL, published_at BIGINT, expires_at BIGINT, rule_version TEXT, CHECK(state<>'active' OR (published_at IS NOT NULL AND expires_at>published_at AND rule_version IS NOT NULL)), UNIQUE(id,tenant_id));
-- pgi-statement
CREATE INDEX listings_search ON listings(country,transaction_type,type,currency,price_minor,id) WHERE state='active';
-- pgi-statement
CREATE INDEX listings_owner ON listings(tenant_id,updated_at DESC,id);
-- pgi-statement
CREATE TABLE features (listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE, name TEXT NOT NULL, value SMALLINT NOT NULL CHECK(value IN(0,1)), PRIMARY KEY(listing_id,name));
-- pgi-statement
CREATE TABLE translations (listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE, source_version INTEGER NOT NULL, locale TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, method TEXT NOT NULL CHECK(method IN('automatic','human')), created_at BIGINT NOT NULL, PRIMARY KEY(listing_id,source_version,locale));
-- pgi-statement
CREATE TABLE favorites (account_id TEXT NOT NULL REFERENCES accounts(id), listing_id TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE, created_at BIGINT NOT NULL, PRIMARY KEY(account_id,listing_id));
-- pgi-statement
CREATE TABLE saved_searches (id TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES accounts(id),criteria_json TEXT NOT NULL CHECK(criteria_json IS JSON),frequency TEXT NOT NULL CHECK(frequency IN('immediate','daily','weekly')),enabled SMALLINT NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)),created_at BIGINT NOT NULL);
-- pgi-statement
CREATE TABLE audit_events (id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL REFERENCES tenants(id),actor_id TEXT REFERENCES accounts(id),listing_id TEXT,action TEXT NOT NULL,created_at BIGINT NOT NULL,FOREIGN KEY(listing_id,tenant_id) REFERENCES listings(id,tenant_id));
-- pgi-statement
CREATE TABLE orders (id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL REFERENCES tenants(id),idempotency_key TEXT NOT NULL,offer_id TEXT NOT NULL,currency TEXT NOT NULL CHECK(length(currency)=3),amount_minor BIGINT NOT NULL CHECK(amount_minor>=0),state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN('pending','paid','failed','refunded','cancelled')),provider_ref TEXT UNIQUE,created_at BIGINT NOT NULL,UNIQUE(tenant_id,idempotency_key),UNIQUE(id,tenant_id));
-- pgi-statement
CREATE TABLE provider_events (provider TEXT NOT NULL,event_id TEXT NOT NULL,received_at BIGINT NOT NULL,PRIMARY KEY(provider,event_id));
-- pgi-statement
CREATE TABLE publication_grants (id TEXT PRIMARY KEY,tenant_id TEXT NOT NULL REFERENCES tenants(id),listing_id TEXT NOT NULL,order_id TEXT UNIQUE,kind TEXT NOT NULL CHECK(kind IN('first_free','paid','subscription')),created_at BIGINT NOT NULL,expires_at BIGINT NOT NULL CHECK(expires_at>created_at),CHECK(kind<>'paid' OR order_id IS NOT NULL),FOREIGN KEY(listing_id,tenant_id) REFERENCES listings(id,tenant_id),FOREIGN KEY(order_id,tenant_id) REFERENCES orders(id,tenant_id));
-- pgi-statement
CREATE UNIQUE INDEX one_free_grant_per_tenant ON publication_grants(tenant_id) WHERE kind='first_free';
-- pgi-statement
CREATE TABLE identities (email TEXT PRIMARY KEY,account_id TEXT NOT NULL UNIQUE REFERENCES accounts(id));
-- pgi-statement
CREATE TABLE login_challenges (digest TEXT PRIMARY KEY,email TEXT NOT NULL,locale TEXT NOT NULL,currency TEXT NOT NULL,expires_at BIGINT NOT NULL);
-- pgi-statement
CREATE INDEX login_expiry ON login_challenges(expires_at);
-- pgi-statement
CREATE TABLE sessions (digest TEXT PRIMARY KEY,account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,expires_at BIGINT NOT NULL);
-- pgi-statement
CREATE INDEX session_expiry ON sessions(expires_at);
-- pgi-statement
CREATE TABLE staff (account_id TEXT PRIMARY KEY REFERENCES accounts(id),role TEXT NOT NULL CHECK(role IN('admin','moderator')));
-- pgi-statement
CREATE TABLE rate_buckets (key TEXT PRIMARY KEY,"window" BIGINT NOT NULL,hits INTEGER NOT NULL);
-- pgi-statement
CREATE TABLE free_claims (account_id TEXT PRIMARY KEY REFERENCES accounts(id),listing_id TEXT NOT NULL UNIQUE REFERENCES listings(id),created_at BIGINT NOT NULL);
-- pgi-statement
CREATE TABLE reviews (listing_id TEXT NOT NULL REFERENCES listings(id),source_version INTEGER NOT NULL,rule_version TEXT NOT NULL,reviewer_id TEXT NOT NULL REFERENCES staff(account_id),created_at BIGINT NOT NULL,PRIMARY KEY(listing_id,source_version));
-- pgi-statement
CREATE TABLE contacts (id TEXT PRIMARY KEY,listing_id TEXT NOT NULL REFERENCES listings(id),sender_id TEXT NOT NULL REFERENCES accounts(id),tenant_id TEXT NOT NULL REFERENCES tenants(id),body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 4000),created_at BIGINT NOT NULL,FOREIGN KEY(listing_id,tenant_id) REFERENCES listings(id,tenant_id));
-- pgi-statement
CREATE INDEX contacts_owner ON contacts(tenant_id,created_at DESC);
-- pgi-statement
CREATE TABLE replies (id TEXT PRIMARY KEY,contact_id TEXT NOT NULL REFERENCES contacts(id),sender_id TEXT NOT NULL REFERENCES accounts(id),body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 4000),created_at BIGINT NOT NULL);
-- pgi-statement
CREATE TABLE offers (id TEXT PRIMARY KEY,name TEXT NOT NULL,currency TEXT NOT NULL,amount_minor BIGINT NOT NULL CHECK(amount_minor>0),kind TEXT NOT NULL CHECK(kind IN('publication','boost','subscription','credits')),enabled SMALLINT NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)),provider_price_id TEXT, CHECK(enabled=0 OR provider_price_id IS NOT NULL));
-- pgi-statement
INSERT INTO offers(id,name,currency,amount_minor,kind) VALUES ('listing','Publication / renouvellement 30 jours','EUR',100,'publication'),('bump','Remontée','EUR',190,'boost'),('premium7','Premium 7 jours','EUR',490,'boost'),('premium30','Premium 30 jours','EUR',990,'boost'),('credits10','10 crédits','EUR',900,'credits'),('starter','Starter','EUR',990,'subscription'),('pro','Pro','EUR',2990,'subscription'),('business','Business','EUR',7990,'subscription');
-- pgi-statement
CREATE TABLE journal (id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES orders(id),kind TEXT NOT NULL CHECK(kind IN('receipt','refund','fee','payout')),currency TEXT NOT NULL,amount_minor BIGINT NOT NULL CHECK(amount_minor>0),debit_account TEXT NOT NULL,credit_account TEXT NOT NULL CHECK(credit_account<>debit_account),source_ref TEXT NOT NULL UNIQUE,created_at BIGINT NOT NULL);
-- pgi-statement
CREATE TABLE listing_stats (listing_id TEXT PRIMARY KEY REFERENCES listings(id),contacts INTEGER NOT NULL DEFAULT 0 CHECK(contacts>=0));
-- pgi-statement
INSERT INTO markets(country) VALUES
('AC'),
('AD'),
('AE'),
('AF'),
('AG'),
('AI'),
('AL'),
('AM'),
('AO'),
('AQ'),
('AR'),
('AS'),
('AT'),
('AU'),
('AW'),
('AX'),
('AZ'),
('BA'),
('BB'),
('BD'),
('BE'),
('BF'),
('BG'),
('BH'),
('BI'),
('BJ'),
('BL'),
('BM'),
('BN'),
('BO'),
('BQ'),
('BR'),
('BS'),
('BT'),
('BV'),
('BW'),
('BY'),
('BZ'),
('CA'),
('CC'),
('CD'),
('CF'),
('CG'),
('CH'),
('CI'),
('CK'),
('CL'),
('CM'),
('CN'),
('CO'),
('CP'),
('CQ'),
('CR'),
('CU'),
('CV'),
('CW'),
('CX'),
('CY'),
('CZ'),
('DE'),
('DG'),
('DJ'),
('DK'),
('DM'),
('DO'),
('DZ'),
('EA'),
('EC'),
('EE'),
('EG'),
('EH'),
('ER'),
('ES'),
('ET'),
('EZ'),
('FI'),
('FJ'),
('FK'),
('FM'),
('FO'),
('FR'),
('GA'),
('GB'),
('GD'),
('GE'),
('GF'),
('GG'),
('GH'),
('GI'),
('GL'),
('GM'),
('GN'),
('GP'),
('GQ'),
('GR'),
('GS'),
('GT'),
('GU'),
('GW'),
('GY'),
('HK'),
('HM'),
('HN'),
('HR'),
('HT'),
('HU'),
('IC'),
('ID'),
('IE'),
('IL'),
('IM'),
('IN'),
('IO'),
('IQ'),
('IR'),
('IS'),
('IT'),
('JE'),
('JM'),
('JO'),
('JP'),
('KE'),
('KG'),
('KH'),
('KI'),
('KM'),
('KN'),
('KP'),
('KR'),
('KW'),
('KY'),
('KZ'),
('LA'),
('LB'),
('LC'),
('LI'),
('LK'),
('LR'),
('LS'),
('LT'),
('LU'),
('LV'),
('LY'),
('MA'),
('MC'),
('MD'),
('ME'),
('MF'),
('MG'),
('MH'),
('MK'),
('ML'),
('MM'),
('MN'),
('MO'),
('MP'),
('MQ'),
('MR'),
('MS'),
('MT'),
('MU'),
('MV'),
('MW'),
('MX'),
('MY'),
('MZ'),
('NA'),
('NC'),
('NE'),
('NF'),
('NG'),
('NI'),
('NL'),
('NO'),
('NP'),
('NR'),
('NU'),
('NZ'),
('OM'),
('PA'),
('PE'),
('PF'),
('PG'),
('PH'),
('PK'),
('PL'),
('PM'),
('PN'),
('PR'),
('PS'),
('PT'),
('PW'),
('PY'),
('QA'),
('RE'),
('RO'),
('RS'),
('RU'),
('RW'),
('SA'),
('SB'),
('SC'),
('SD'),
('SE'),
('SG'),
('SH'),
('SI'),
('SJ'),
('SK'),
('SL'),
('SM'),
('SN'),
('SO'),
('SR'),
('SS'),
('ST'),
('SV'),
('SX'),
('SY'),
('SZ'),
('TA'),
('TC'),
('TD'),
('TF'),
('TG'),
('TH'),
('TJ'),
('TK'),
('TL'),
('TM'),
('TN'),
('TO'),
('TR'),
('TT'),
('TV'),
('TW'),
('TZ'),
('UA'),
('UG'),
('UM'),
('US'),
('UY'),
('UZ'),
('VA'),
('VC'),
('VE'),
('VG'),
('VI'),
('VN'),
('VU'),
('WF'),
('WS'),
('YE'),
('YT'),
('ZA'),
('ZM'),
('ZW') ON CONFLICT DO NOTHING;
-- pgi-statement
CREATE TABLE checkout_links (order_id TEXT PRIMARY KEY REFERENCES orders(id),listing_id TEXT NOT NULL REFERENCES listings(id),listing_version INTEGER NOT NULL,price_id TEXT NOT NULL,mode TEXT NOT NULL CHECK(mode='test'),session_id TEXT UNIQUE,checkout_url TEXT,created_at BIGINT NOT NULL,UNIQUE(listing_id,listing_version));
-- pgi-statement
CREATE TABLE photos (id TEXT PRIMARY KEY,listing_id TEXT NOT NULL,tenant_id TEXT NOT NULL,object_key TEXT NOT NULL UNIQUE,digest TEXT NOT NULL,bytes INTEGER NOT NULL CHECK(bytes>0 AND bytes<=307200),width INTEGER NOT NULL CHECK(width BETWEEN 1 AND 1600),height INTEGER NOT NULL CHECK(height BETWEEN 1 AND 1600),created_at BIGINT NOT NULL,UNIQUE(listing_id,digest),FOREIGN KEY(listing_id,tenant_id) REFERENCES listings(id,tenant_id));
-- pgi-statement
CREATE INDEX photos_listing ON photos(listing_id,created_at,id);
-- pgi-statement
CREATE TABLE integration_entitlements (tenant_id TEXT PRIMARY KEY REFERENCES tenants(id), expires_at BIGINT NOT NULL, draft_limit INTEGER NOT NULL CHECK(draft_limit BETWEEN 1 AND 10000), enabled SMALLINT NOT NULL DEFAULT 0 CHECK(enabled IN(0,1)));
-- pgi-statement
CREATE TABLE integration_keys (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id), digest TEXT NOT NULL UNIQUE, name TEXT NOT NULL, scopes TEXT NOT NULL CHECK(scopes IS JSON), created_at BIGINT NOT NULL, expires_at BIGINT NOT NULL, revoked_at BIGINT, last_used_at BIGINT, FOREIGN KEY(tenant_id) REFERENCES integration_entitlements(tenant_id));
-- pgi-statement
CREATE INDEX integration_keys_tenant ON integration_keys(tenant_id,created_at);
-- pgi-statement
CREATE TABLE external_listings (tenant_id TEXT NOT NULL REFERENCES tenants(id), source TEXT NOT NULL, external_id TEXT NOT NULL, listing_id TEXT NOT NULL UNIQUE, created_at BIGINT NOT NULL, PRIMARY KEY(tenant_id,source,external_id), FOREIGN KEY(listing_id,tenant_id) REFERENCES listings(id,tenant_id));
-- pgi-statement
CREATE TABLE import_operations (tenant_id TEXT NOT NULL REFERENCES tenants(id), key_id TEXT NOT NULL REFERENCES integration_keys(id), request_id TEXT NOT NULL, digest TEXT NOT NULL, result_json TEXT CHECK(result_json IS NULL OR result_json IS JSON), created_at BIGINT NOT NULL, PRIMARY KEY(tenant_id,key_id,request_id));
-- pgi-statement
CREATE TABLE translation_audit (listing_id TEXT NOT NULL REFERENCES listings(id), source_version INTEGER NOT NULL, locale TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES accounts(id), created_at BIGINT NOT NULL, PRIMARY KEY(listing_id,source_version,locale));
-- pgi-statement
CREATE TABLE translation_proposals (listing_id TEXT NOT NULL REFERENCES listings(id), source_version INTEGER NOT NULL, locale TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL, actor_id TEXT NOT NULL REFERENCES accounts(id), created_at BIGINT NOT NULL, PRIMARY KEY(listing_id,source_version,locale));
-- pgi-statement
CREATE FUNCTION pgi_market_gate_insert() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
IF NOT EXISTS(SELECT 1 FROM markets WHERE country=NEW.country AND enabled=1 AND rule_version=NEW.rule_version) THEN RAISE EXCEPTION 'market_not_enabled' USING ERRCODE = '23514'; END IF;
RETURN NEW;
END;
$$;
-- pgi-statement
CREATE TRIGGER market_gate_insert BEFORE INSERT ON listings FOR EACH ROW WHEN (NEW.state='active') EXECUTE FUNCTION pgi_market_gate_insert();
-- pgi-statement
CREATE FUNCTION pgi_market_gate_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
IF NOT EXISTS(SELECT 1 FROM markets WHERE country=NEW.country AND enabled=1 AND rule_version=NEW.rule_version) THEN RAISE EXCEPTION 'market_not_enabled' USING ERRCODE = '23514'; END IF;
RETURN NEW;
END;
$$;
-- pgi-statement
CREATE TRIGGER market_gate_update BEFORE UPDATE OF state,country,rule_version ON listings FOR EACH ROW WHEN (NEW.state='active') EXECUTE FUNCTION pgi_market_gate_update();
-- pgi-statement
CREATE FUNCTION pgi_active_requires_grant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
IF NOT EXISTS(SELECT 1 FROM publication_grants g WHERE g.listing_id=NEW.id AND g.tenant_id=NEW.tenant_id AND g.expires_at>=NEW.expires_at AND g.created_at<=NEW.published_at AND (g.kind='first_free' AND EXISTS(SELECT 1 FROM free_claims f WHERE f.listing_id=NEW.id) OR g.kind='paid' AND EXISTS(SELECT 1 FROM orders o WHERE o.id=g.order_id AND o.tenant_id=g.tenant_id AND o.state='paid'))) THEN RAISE EXCEPTION 'grant_required' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM reviews r WHERE r.listing_id=NEW.id AND r.source_version=OLD.version AND r.rule_version=NEW.rule_version) THEN RAISE EXCEPTION 'review_required' USING ERRCODE = '23514'; END IF;
RETURN NEW;
END;
$$;
-- pgi-statement
CREATE TRIGGER active_requires_grant BEFORE UPDATE OF state ON listings FOR EACH ROW WHEN (NEW.state='active') EXECUTE FUNCTION pgi_active_requires_grant();
-- pgi-statement
CREATE FUNCTION pgi_active_insert_block() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
RAISE EXCEPTION 'insert_draft_first' USING ERRCODE = '23514';
RETURN NEW;
END;
$$;
-- pgi-statement
CREATE TRIGGER active_insert_block BEFORE INSERT ON listings FOR EACH ROW WHEN (NEW.state='active') EXECUTE FUNCTION pgi_active_insert_block();
-- pgi-statement
CREATE FUNCTION pgi_contact_count() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
INSERT INTO listing_stats(listing_id,contacts) VALUES(NEW.listing_id,1) ON CONFLICT(listing_id) DO UPDATE SET contacts=contacts+1;
RETURN NEW;
END;
$$;
-- pgi-statement
CREATE TRIGGER contact_count AFTER INSERT ON contacts FOR EACH ROW EXECUTE FUNCTION pgi_contact_count();
-- pgi-statement
CREATE FUNCTION pgi_claim_requires_review() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
IF NOT EXISTS(SELECT 1 FROM listings l JOIN reviews r ON r.listing_id=l.id AND r.source_version=l.version JOIN markets m ON m.country=l.country AND m.enabled=1 AND m.rule_version=r.rule_version JOIN members u ON u.tenant_id=l.tenant_id AND u.account_id=NEW.account_id AND u.role='owner' WHERE l.id=NEW.listing_id AND l.state='review') THEN RAISE EXCEPTION 'review_required' USING ERRCODE = '23514'; END IF;
RETURN NEW;
END;
$$;
-- pgi-statement
CREATE TRIGGER claim_requires_review BEFORE INSERT ON free_claims FOR EACH ROW EXECUTE FUNCTION pgi_claim_requires_review();
-- pgi-statement
CREATE FUNCTION pgi_paid_grant_matches_checkout() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
IF NOT EXISTS(SELECT 1 FROM orders o JOIN checkout_links c ON c.order_id=o.id WHERE o.id=NEW.order_id AND o.tenant_id=NEW.tenant_id AND o.state='paid' AND c.listing_id=NEW.listing_id AND c.mode='test') THEN RAISE EXCEPTION 'invalid_paid_grant' USING ERRCODE = '23514'; END IF;
RETURN NEW;
END;
$$;
-- pgi-statement
CREATE TRIGGER paid_grant_matches_checkout BEFORE INSERT ON publication_grants FOR EACH ROW WHEN (NEW.kind='paid') EXECUTE FUNCTION pgi_paid_grant_matches_checkout();
-- pgi-statement
CREATE FUNCTION pgi_photos_quota() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
PERFORM 1 FROM listings WHERE id=NEW.listing_id FOR UPDATE;
IF (SELECT count(*) FROM photos WHERE listing_id=NEW.listing_id)>=10 THEN RAISE EXCEPTION 'photo_quota' USING ERRCODE = '23514'; END IF;
RETURN NEW;
END;
$$;
-- pgi-statement
CREATE TRIGGER photos_quota BEFORE INSERT ON photos FOR EACH ROW EXECUTE FUNCTION pgi_photos_quota();
-- pgi-statement
CREATE FUNCTION pgi_integration_key_entitlement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
IF NOT EXISTS(SELECT 1 FROM tenants t JOIN integration_entitlements e ON e.tenant_id=t.id WHERE t.id=NEW.tenant_id AND t.kind='professional' AND e.enabled=1 AND e.expires_at>NEW.created_at) THEN RAISE EXCEPTION 'integration_not_entitled' USING ERRCODE = '23514'; END IF;
RETURN NEW;
END;
$$;
-- pgi-statement
CREATE TRIGGER integration_key_entitlement BEFORE INSERT ON integration_keys FOR EACH ROW EXECUTE FUNCTION pgi_integration_key_entitlement();
-- pgi-statement
CREATE FUNCTION pgi_integration_draft_limit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
PERFORM 1 FROM integration_entitlements WHERE tenant_id=NEW.tenant_id FOR UPDATE;
IF NOT EXISTS(SELECT 1 FROM integration_entitlements e WHERE e.tenant_id=NEW.tenant_id AND e.enabled=1 AND e.expires_at>NEW.created_at AND (SELECT count(*) FROM listings l WHERE l.tenant_id=NEW.tenant_id AND l.state NOT IN ('archived','expired'))<=e.draft_limit) THEN RAISE EXCEPTION 'integration_quota' USING ERRCODE = '23514'; END IF;
RETURN NEW;
END;
$$;
-- pgi-statement
CREATE TRIGGER integration_draft_limit BEFORE INSERT ON external_listings FOR EACH ROW EXECUTE FUNCTION pgi_integration_draft_limit();
-- pgi-statement
CREATE FUNCTION pgi_integration_key_limit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
PERFORM 1 FROM integration_entitlements WHERE tenant_id=NEW.tenant_id FOR UPDATE;
IF (SELECT count(*) FROM integration_keys k WHERE k.tenant_id=NEW.tenant_id AND k.revoked_at IS NULL AND k.expires_at>NEW.created_at)>=10 THEN RAISE EXCEPTION 'key_quota' USING ERRCODE = '23514'; END IF;
RETURN NEW;
END;
$$;
-- pgi-statement
CREATE TRIGGER integration_key_limit BEFORE INSERT ON integration_keys FOR EACH ROW EXECUTE FUNCTION pgi_integration_key_limit();
-- pgi-statement
CREATE VIEW pgi_storage_usage AS SELECT relname AS relation, pg_total_relation_size(oid) AS bytes FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r';
