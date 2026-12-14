-- Additive, owner-scoped submission queue. A request never publishes a listing.
CREATE TABLE IF NOT EXISTS public.pgi_listing_submissions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 draft_id uuid NOT NULL UNIQUE REFERENCES public.pgi_customer_drafts(id) ON DELETE CASCADE,
 user_id text NOT NULL DEFAULT auth.user_id(),
 state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','approved','rejected')),
 created_at timestamptz NOT NULL DEFAULT now(),
 reviewed_at timestamptz
);
ALTER TABLE public.pgi_listing_submissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pgi_listing_submissions FROM PUBLIC, anonymous, authenticated;
GRANT SELECT ON public.pgi_listing_submissions TO authenticated;
GRANT INSERT(draft_id) ON public.pgi_listing_submissions TO authenticated;
CREATE POLICY pgi_submission_owner_read ON public.pgi_listing_submissions FOR SELECT TO authenticated USING (auth.user_id() IS NOT NULL AND user_id=auth.user_id());
CREATE POLICY pgi_submission_owner_request ON public.pgi_listing_submissions FOR INSERT TO authenticated WITH CHECK (auth.user_id() IS NOT NULL AND user_id=auth.user_id() AND state='pending' AND reviewed_at IS NULL AND EXISTS (SELECT 1 FROM public.pgi_customer_drafts d WHERE d.id=draft_id AND d.user_id=auth.user_id()));
CREATE INDEX IF NOT EXISTS pgi_submission_queue ON public.pgi_listing_submissions(state,created_at);
CREATE INDEX IF NOT EXISTS pgi_submission_owner ON public.pgi_listing_submissions(user_id,created_at DESC);
