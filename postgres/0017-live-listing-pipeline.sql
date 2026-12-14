CREATE OR REPLACE FUNCTION public.pgi_cockpit()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ BEGIN IF NOT public.pgi_is_moderator() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF; RETURN jsonb_build_object('accounts',(SELECT count(*) FROM neon_auth."user" WHERE "emailVerified" IS TRUE),'accounts_30d',(SELECT count(*) FROM neon_auth."user" WHERE "emailVerified" IS TRUE AND "createdAt">=now()-interval '30 days'),'drafts',(SELECT count(*) FROM public.pgi_customer_drafts),'pending',(SELECT count(*) FROM public.pgi_listing_submissions WHERE state='pending'),'rejected',(SELECT count(*) FROM public.pgi_listing_submissions WHERE state='rejected'),'active',(SELECT count(*) FROM public.pgi_public_listings WHERE published AND (expires_at IS NULL OR expires_at>now())),'expired',(SELECT count(*) FROM public.pgi_public_listings WHERE expires_at<=now()),'expiring',(SELECT count(*) FROM public.pgi_public_listings WHERE published AND expires_at>now() AND expires_at<=now()+interval '7 days'),'agent_keys',(SELECT count(*) FROM public.pgi_agent_keys WHERE revoked_at IS NULL AND expires_at>now()),'photo_bytes',(SELECT COALESCE(sum(length(image_data)),0) FROM public.pgi_draft_photos),'markets',COALESCE((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT country,count(*) AS listings FROM public.pgi_public_listings WHERE published AND (expires_at IS NULL OR expires_at>now()) GROUP BY country ORDER BY count(*) DESC,country) q),'[]'::jsonb),'listings',COALESCE((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT id,title,country,city,transaction_type,price_minor,currency,published_at,expires_at,published FROM public.pgi_public_listings ORDER BY published_at DESC NULLS LAST LIMIT 50) q),'[]'::jsonb)) || jsonb_build_object('crm',(SELECT to_jsonb(s) FROM public.pgi_crm_daily s ORDER BY day DESC LIMIT 1),'crm_history',COALESCE((SELECT jsonb_agg(to_jsonb(h) ORDER BY h.day) FROM (SELECT day,contacts,companies,deals,tickets,tasks,qualified,open_deals,won_deals,open_tickets FROM public.pgi_crm_daily ORDER BY day DESC LIMIT 30) h),'[]'::jsonb)) || jsonb_build_object('crm_pipeline_detail',(SELECT to_jsonb(p) FROM public.pgi_crm_pipeline_daily p ORDER BY day DESC LIMIT 1)) || jsonb_build_object('listing_pipeline',(WITH stages AS (
 SELECT CASE WHEN s.id IS NULL THEN 'draft'
 WHEN s.state='pending' THEN 'pending'
 WHEN s.state='rejected' THEN 'rejected'
 WHEN s.state='approved' AND p.id IS NULL THEN 'approved_missing_publication'
 WHEN p.expires_at IS NOT NULL AND p.expires_at<=now() THEN 'expired'
 WHEN p.published IS FALSE THEN 'withdrawn'
 WHEN p.published IS TRUE AND p.expires_at<=now()+interval '7 days' THEN 'expiring'
 WHEN p.published IS TRUE THEN 'published'
 ELSE 'other' END AS stage
 FROM public.pgi_customer_drafts d
 LEFT JOIN public.pgi_listing_submissions s ON s.draft_id=d.id
 LEFT JOIN public.pgi_public_listings p ON p.id=s.listing_id
), counts AS (SELECT stage,count(*) AS n FROM stages GROUP BY stage)
SELECT jsonb_build_object('counts',COALESCE((SELECT jsonb_object_agg(stage,n) FROM counts),'{}'::jsonb),'total',(SELECT count(*) FROM stages),'renewal_requests',(SELECT count(*) FROM public.pgi_commercial_requests WHERE offer='renewal' AND state='new'),'unlinked_publications',(SELECT count(*) FROM public.pgi_public_listings p WHERE NOT EXISTS(SELECT 1 FROM public.pgi_listing_submissions s WHERE s.listing_id=p.id))))); END $function$;
REVOKE ALL ON FUNCTION public.pgi_cockpit() FROM PUBLIC,anonymous;
GRANT EXECUTE ON FUNCTION public.pgi_cockpit() TO authenticated;
