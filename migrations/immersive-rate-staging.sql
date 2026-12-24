-- Replay-safe, short-lived, pseudonymous rate buckets. No raw address stored.
CREATE TABLE IF NOT EXISTS pgi_immersive_rate(k TEXT NOT NULL,slot INTEGER NOT NULL,n INTEGER NOT NULL DEFAULT 1 CHECK(n>0),PRIMARY KEY(k,slot));
CREATE INDEX IF NOT EXISTS pgi_immersive_rate_slot ON pgi_immersive_rate(slot);
-- Periodic bounded cleanup, run by dedicated maintenance only.
-- DELETE FROM pgi_immersive_rate WHERE slot < CAST(strftime('%s','now') AS INTEGER)/60-1440;
