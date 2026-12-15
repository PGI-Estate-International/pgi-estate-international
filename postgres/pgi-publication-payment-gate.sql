-- Payment-first publication gate. No receipt is created by this migration.
-- The existing publication fee is EUR 1 per 30 days; extra photo payment remains separate.
-- Only a verified server-side payment reconciliation may insert a receipt. Do not populate from client claims, test mode, authorizations or checkout creation. Never reuse a receipt for multiple listings.
BEGIN;
CREATE TABLE pgi_ops.publication_receipts (draft_id uuid PRIMARY KEY REFERENCES public.pgi_customer_drafts(id) ON DELETE RESTRICT, provider text NOT NULL CHECK(provider IN ('stripe','bank_transfer')), payment_ref text NOT NULL CHECK(length(btrim(payment_ref)) BETWEEN 1 AND 255), currency text NOT NULL CHECK(currency='EUR'), captured_minor bigint NOT NULL CHECK(captured_minor>=100), refunded_minor bigint NOT NULL DEFAULT 0 CHECK(refunded_minor>=0 AND refunded_minor<=captured_minor), status text NOT NULL CHECK(status IN ('paid','refunded','disputed','reversed')), received_at timestamptz NOT NULL, verified_at timestamptz NOT NULL DEFAULT now(), UNIQUE(provider,payment_ref), CHECK(received_at<=verified_at));

REVOKE ALL ON pgi_ops.publication_receipts FROM PUBLIC, anonymous, authenticated;

CREATE FUNCTION pgi_ops.publication_paid(p_draft uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $fn$ SELECT EXISTS(SELECT 1 FROM pgi_ops.publication_receipts r WHERE r.draft_id=p_draft AND r.status='paid' AND r.currency='EUR' AND r.captured_minor-r.refunded_minor>=100 AND r.received_at<=now() AND r.verified_at<=now() AND NOT EXISTS(SELECT 1 FROM public.pgi_photo_payments p WHERE p.verified_payment_ref=r.payment_ref)) $fn$;

REVOKE ALL ON FUNCTION pgi_ops.publication_paid(uuid) FROM PUBLIC, anonymous, authenticated;

CREATE FUNCTION pgi_ops.guard_paid_approval() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ BEGIN IF NEW.state='approved' THEN PERFORM 1 FROM pgi_ops.publication_receipts WHERE draft_id=NEW.draft_id FOR SHARE; IF NOT pgi_ops.publication_paid(NEW.draft_id) THEN RAISE EXCEPTION 'publication_payment_required' USING ERRCODE='23514'; END IF; END IF; RETURN NEW; END $fn$;

REVOKE ALL ON FUNCTION pgi_ops.guard_paid_approval() FROM PUBLIC, anonymous, authenticated;

CREATE TRIGGER pgi_require_paid_approval BEFORE INSERT OR UPDATE OF state,draft_id,listing_id ON public.pgi_listing_submissions FOR EACH ROW EXECUTE FUNCTION pgi_ops.guard_paid_approval();

CREATE FUNCTION pgi_ops.guard_paid_listing() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$ BEGIN IF EXISTS(SELECT 1 FROM public.pgi_public_listings l WHERE l.id=NEW.id AND l.published) AND NOT EXISTS(SELECT 1 FROM public.pgi_listing_submissions s WHERE s.listing_id=NEW.id AND s.state='approved' AND pgi_ops.publication_paid(s.draft_id)) THEN RAISE EXCEPTION 'publication_payment_required' USING ERRCODE='23514'; END IF; RETURN NULL; END $fn$;

REVOKE ALL ON FUNCTION pgi_ops.guard_paid_listing() FROM PUBLIC, anonymous, authenticated;

CREATE CONSTRAINT TRIGGER pgi_require_paid_publication AFTER INSERT OR UPDATE ON public.pgi_public_listings DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN(NEW.published) EXECUTE FUNCTION pgi_ops.guard_paid_listing();

CREATE VIEW pgi_ops.payment_queue AS SELECT q.submission_id,q.draft_id,q.revision,q.country,q.transaction_type,100::integer AS base_due_minor,'EUR'::text AS currency,pgi_ops.publication_paid(q.draft_id) AS publication_paid,cardinality(q.photo_slots) AS photo_count,GREATEST(0,cardinality(q.photo_slots)-2-COALESCE((SELECT sum(p.quantity)::integer FROM public.pgi_photo_payments p WHERE p.draft_id=q.draft_id),0))*200 AS remaining_photo_due_minor FROM pgi_ops.review_queue q;

REVOKE ALL ON pgi_ops.payment_queue FROM PUBLIC, anonymous, authenticated;
COMMIT;
