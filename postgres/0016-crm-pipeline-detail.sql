CREATE TABLE IF NOT EXISTS public.pgi_crm_pipeline_daily(day date PRIMARY KEY, refreshed_at timestamptz NOT NULL DEFAULT now(), hub_id bigint NOT NULL CHECK(hub_id=149997061), detail jsonb NOT NULL CHECK(jsonb_typeof(detail)='object' AND octet_length(detail::text)<=65536));

ALTER TABLE public.pgi_crm_pipeline_daily ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.pgi_crm_pipeline_daily FROM PUBLIC,anonymous,authenticated;

CREATE OR REPLACE FUNCTION public.pgi_cockpit()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ BEGIN IF NOT public.pgi_is_moderator() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF; RETURN jsonb_build_object('accounts',(SELECT count(*) FROM neon_auth."user" WHERE "emailVerified" IS TRUE),'accounts_30d',(SELECT count(*) FROM neon_auth."user" WHERE "emailVerified" IS TRUE AND "createdAt">=now()-interval '30 days'),'drafts',(SELECT count(*) FROM public.pgi_customer_drafts),'pending',(SELECT count(*) FROM public.pgi_listing_submissions WHERE state='pending'),'rejected',(SELECT count(*) FROM public.pgi_listing_submissions WHERE state='rejected'),'active',(SELECT count(*) FROM public.pgi_public_listings WHERE published AND (expires_at IS NULL OR expires_at>now())),'expired',(SELECT count(*) FROM public.pgi_public_listings WHERE expires_at<=now()),'expiring',(SELECT count(*) FROM public.pgi_public_listings WHERE published AND expires_at>now() AND expires_at<=now()+interval '7 days'),'agent_keys',(SELECT count(*) FROM public.pgi_agent_keys WHERE revoked_at IS NULL AND expires_at>now()),'photo_bytes',(SELECT COALESCE(sum(length(image_data)),0) FROM public.pgi_draft_photos),'markets',COALESCE((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT country,count(*) AS listings FROM public.pgi_public_listings WHERE published AND (expires_at IS NULL OR expires_at>now()) GROUP BY country ORDER BY count(*) DESC,country) q),'[]'::jsonb),'listings',COALESCE((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT id,title,country,city,transaction_type,price_minor,currency,published_at,expires_at,published FROM public.pgi_public_listings ORDER BY published_at DESC NULLS LAST LIMIT 50) q),'[]'::jsonb)) || jsonb_build_object('crm',(SELECT to_jsonb(s) FROM public.pgi_crm_daily s ORDER BY day DESC LIMIT 1),'crm_history',COALESCE((SELECT jsonb_agg(to_jsonb(h) ORDER BY h.day) FROM (SELECT day,contacts,companies,deals,tickets,tasks,qualified,open_deals,won_deals,open_tickets FROM public.pgi_crm_daily ORDER BY day DESC LIMIT 30) h),'[]'::jsonb)) || jsonb_build_object('crm_pipeline_detail',(SELECT to_jsonb(p) FROM public.pgi_crm_pipeline_daily p ORDER BY day DESC LIMIT 1)); END $function$;

REVOKE ALL ON FUNCTION public.pgi_cockpit() FROM PUBLIC,anonymous;

GRANT EXECUTE ON FUNCTION public.pgi_cockpit() TO authenticated;
