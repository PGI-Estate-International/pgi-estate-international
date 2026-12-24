-- Additive isolated QA candidate. Do not execute against production until existing
-- reservation, verified finalization, refund and renewal adapters have been extended.
CREATE SCHEMA pgi_immersive;
REVOKE ALL ON SCHEMA pgi_immersive FROM PUBLIC, anonymous, authenticated;
CREATE TABLE pgi_immersive.media_revision (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 draft_id uuid NOT NULL REFERENCES public.pgi_customer_drafts(id) ON DELETE RESTRICT,
 kind text NOT NULL CHECK(kind IN ('video','360','3d')),
 provider text NOT NULL,
 provider_id text NOT NULL,
 rights_confirmed boolean NOT NULL CHECK(rights_confirmed),
 review_state text NOT NULL DEFAULT 'pending' CHECK(review_state IN ('pending','approved','rejected','withdrawn')),
 reviewed_at timestamptz,
 available boolean NOT NULL DEFAULT false,
 duration_seconds integer,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((kind='video' AND provider='youtube' AND provider_id ~ '^[A-Za-z0-9_-]{11}$') OR
       (kind='360' AND provider='kuula' AND provider_id ~ '^[A-Za-z0-9_-]{4,24}$') OR
       (kind='3d' AND provider='matterport' AND provider_id ~ '^[A-Za-z0-9]{8,20}$')),
 CHECK(duration_seconds IS NULL OR kind='video' AND duration_seconds BETWEEN 1 AND 60),
 CHECK(review_state<>'approved' OR reviewed_at IS NOT NULL AND available AND (kind<>'video' OR duration_seconds IS NOT NULL)),
 UNIQUE(draft_id,kind,id)
);
CREATE INDEX pgi_immersive_media_draft ON pgi_immersive.media_revision(draft_id,kind,created_at DESC);
CREATE TABLE pgi_immersive.order_media (
 line_id uuid NOT NULL REFERENCES pgi_ops.stripe_checkout_order_lines(id) ON DELETE RESTRICT,
 media_id uuid NOT NULL REFERENCES pgi_immersive.media_revision(id) ON DELETE RESTRICT,
 kind text NOT NULL CHECK(kind IN ('video','360','3d')),
 frozen_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(line_id,kind), UNIQUE(line_id,media_id)
);
CREATE TABLE pgi_immersive.grant_media (
 line_id uuid NOT NULL,
 kind text NOT NULL,
 listing_id uuid NOT NULL REFERENCES public.pgi_public_listings(id) ON DELETE RESTRICT,
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL,
 PRIMARY KEY(line_id,kind),
 FOREIGN KEY(line_id,kind) REFERENCES pgi_immersive.order_media(line_id,kind) ON DELETE RESTRICT,
 CHECK(ends_at>starts_at)
);
CREATE INDEX pgi_immersive_grant_listing ON pgi_immersive.grant_media(listing_id,ends_at,kind);
CREATE TABLE pgi_immersive.renewal_choice (
 draft_id uuid NOT NULL REFERENCES public.pgi_customer_drafts(id) ON DELETE RESTRICT,
 sku text NOT NULL CHECK(sku IN ('immersive_video','immersive_360','immersive_3d','immersive_pack')),
 requested boolean NOT NULL,
 unit_eur_minor integer NOT NULL CHECK(unit_eur_minor=CASE sku WHEN 'immersive_video' THEN 290 WHEN 'immersive_360' THEN 490 WHEN 'immersive_3d' THEN 690 WHEN 'immersive_pack' THEN 990 END),
 duration_days integer NOT NULL CHECK(duration_days IN (30,90,180)),
 consent_version text NOT NULL CHECK(consent_version='immersive-choice-v1'),
 consent_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(draft_id,sku)
);
REVOKE ALL ON ALL TABLES IN SCHEMA pgi_immersive FROM PUBLIC, anonymous, authenticated;
ALTER TABLE pgi_immersive.media_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE pgi_immersive.order_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE pgi_immersive.grant_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE pgi_immersive.renewal_choice ENABLE ROW LEVEL SECURITY;
-- Safe public projection only: all media data stays behind a paid, approved,
-- valid, live listing and its immutable reservation/grant. No identity returned.
CREATE FUNCTION public.pgi_immersive_public(p_listing uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('kind',kind,'provider',provider,'providerId',provider_id) ORDER BY kind),'[]'::jsonb)
 FROM (
  SELECT DISTINCT ON (m.kind) m.kind,m.provider,m.provider_id
  FROM pgi_immersive.grant_media g
  JOIN pgi_immersive.order_media om ON (om.line_id,om.kind)=(g.line_id,g.kind)
  JOIN pgi_immersive.media_revision m ON m.id=om.media_id AND m.kind=g.kind
  JOIN pgi_ops.stripe_checkout_order_lines l ON l.id=g.line_id
  JOIN pgi_ops.stripe_checkout_orders o ON o.id=l.order_id
  JOIN public.pgi_public_listings pl ON pl.id=g.listing_id
  JOIN public.pgi_listing_submissions s ON s.listing_id=pl.id AND s.draft_id=m.draft_id AND s.state='approved'
  WHERE g.listing_id=p_listing AND pl.published AND (pl.expires_at IS NULL OR pl.expires_at>now())
    AND g.starts_at<=now() AND g.ends_at>now() AND m.review_state='approved' AND m.available AND m.rights_confirmed
    AND o.state='fulfilled' AND o.paid_at IS NOT NULL AND o.fulfilled_at IS NOT NULL AND l.applied_at IS NOT NULL
    AND ((m.kind='video' AND l.offer_code IN ('immersive_video','immersive_pack')) OR (m.kind='360' AND l.offer_code IN ('immersive_360','immersive_pack')) OR (m.kind='3d' AND l.offer_code IN ('immersive_3d','immersive_pack')))
    AND l.quantity=1 AND l.unit_reference_eur_minor=CASE l.offer_code WHEN 'immersive_video' THEN 290 WHEN 'immersive_360' THEN 490 WHEN 'immersive_3d' THEN 690 WHEN 'immersive_pack' THEN 990 END
  ORDER BY m.kind,g.ends_at DESC,g.starts_at DESC,m.id
 ) x;
$$;
REVOKE ALL ON FUNCTION public.pgi_immersive_public(uuid) FROM PUBLIC, anonymous, authenticated;
-- No application grants yet: schema is dark by default, activation requires explicit migration.
