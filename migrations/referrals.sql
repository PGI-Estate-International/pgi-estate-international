CREATE TABLE IF NOT EXISTS public.pgi_referral_secret (singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), secret text NOT NULL);

INSERT INTO public.pgi_referral_secret(singleton,secret) VALUES(true,encode(public.gen_random_bytes(32),'hex')) ON CONFLICT(singleton) DO NOTHING;

REVOKE ALL ON public.pgi_referral_secret FROM PUBLIC,authenticated;

CREATE TABLE IF NOT EXISTS public.pgi_referral_invites (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), sender_id text NOT NULL, recipient_hash text NOT NULL UNIQUE CHECK(recipient_hash~'^[a-f0-9]{64}$'), language text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), sent_at timestamptz, claimed_by text, claimed_at timestamptz);

CREATE INDEX IF NOT EXISTS pgi_referral_invites_sender_created_idx ON public.pgi_referral_invites(sender_id,created_at);

CREATE INDEX IF NOT EXISTS pgi_referral_invites_created_idx ON public.pgi_referral_invites(created_at);

REVOKE ALL ON public.pgi_referral_invites FROM PUBLIC,authenticated;

ALTER TABLE public.pgi_referral_invites ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.pgi_referral_secret ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.pgi_referral_reserve(p_email text,p_language text,p_ack boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $$
DECLARE uid text:=auth.user_id(); sender text; k text; h text; rid uuid;
BEGIN
SELECT lower(u.email) INTO sender FROM neon_auth."user" u WHERE u.id::text=uid AND u."emailVerified" IS TRUE AND u.banned IS NOT TRUE;
IF sender IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
IF p_ack IS DISTINCT FROM true OR p_email IS NULL OR length(p_email)>254 OR p_email !~ '^[^[:space:]@<>]+@[^[:space:]@<>]+[.][^[:space:]@<>]+$' OR lower(p_email)=sender OR p_language NOT IN ('fr','en','it','es','pt','de','nl','pl','el','he','sv','ro','cs','sk','da','fi','nb','is','hu','bg','hr','sl','et','lv','lt','ca','mt','ga','lb','rm') THEN RAISE EXCEPTION 'invalid_request' USING ERRCODE='22023'; END IF;
SELECT secret INTO k FROM public.pgi_referral_secret WHERE singleton;
IF k IS NULL THEN RAISE EXCEPTION 'service_unavailable'; END IF;
h:=encode(public.hmac(lower(p_email),k,'sha256'),'hex');
PERFORM pg_advisory_xact_lock(hashtextextended('pgi_referral_global',0));
IF EXISTS(SELECT 1 FROM public.pgi_referral_invites WHERE recipient_hash=h) THEN RETURN jsonb_build_object('status','duplicate'); END IF;
IF (SELECT count(*) FROM public.pgi_referral_invites WHERE sender_id=uid AND created_at>=now()-interval '24 hours')>=3 OR (SELECT count(*) FROM public.pgi_referral_invites WHERE created_at>=now()-interval '24 hours')>=20 OR (SELECT count(*) FROM public.pgi_referral_invites WHERE created_at>=now()-interval '30 days')>=200 THEN RETURN jsonb_build_object('status','limit'); END IF;
INSERT INTO public.pgi_referral_invites(sender_id,recipient_hash,language) VALUES(uid,h,p_language) RETURNING id INTO rid;
RETURN jsonb_build_object('status','reserved','id',rid);
END $$;

REVOKE ALL ON FUNCTION public.pgi_referral_reserve(text,text,boolean) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.pgi_referral_reserve(text,text,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.pgi_referral_mark(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $$
BEGIN
UPDATE public.pgi_referral_invites SET sent_at=COALESCE(sent_at,now()) WHERE id=p_id AND sender_id=auth.user_id();
RETURN jsonb_build_object('recorded',FOUND);
END $$;

REVOKE ALL ON FUNCTION public.pgi_referral_mark(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.pgi_referral_mark(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.pgi_referral_claim(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $$
DECLARE uid text:=auth.user_id(); recipient text; k text; h text;
BEGIN
SELECT lower(u.email) INTO recipient FROM neon_auth."user" u WHERE u.id::text=uid AND u."emailVerified" IS TRUE AND u.banned IS NOT TRUE;
IF recipient IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
SELECT secret INTO k FROM public.pgi_referral_secret WHERE singleton;
h:=encode(public.hmac(recipient,k,'sha256'),'hex');
UPDATE public.pgi_referral_invites SET claimed_by=uid,claimed_at=COALESCE(claimed_at,now()) WHERE id=p_id AND recipient_hash=h AND sent_at IS NOT NULL AND created_at>=now()-interval '90 days' AND (claimed_by IS NULL OR claimed_by=uid);
RETURN jsonb_build_object('claimed',FOUND);
END $$;

REVOKE ALL ON FUNCTION public.pgi_referral_claim(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.pgi_referral_claim(uuid) TO authenticated;
