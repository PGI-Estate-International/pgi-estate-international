CREATE TABLE IF NOT EXISTS public.pgi_direction_ai_usage(day date PRIMARY KEY, requests integer NOT NULL CHECK(requests BETWEEN 1 AND 20));

ALTER TABLE public.pgi_direction_ai_usage ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.pgi_direction_ai_usage FROM PUBLIC,anonymous,authenticated;

CREATE OR REPLACE FUNCTION public.pgi_direction_ai_context(p_period text,p_reserve boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog' AS $f$
DECLARE localday date:=(now() AT TIME ZONE 'Europe/Paris')::date; utcday date:=(now() AT TIME ZONE 'UTC')::date; firstday date; lastday date; startts timestamptz; endts timestamptz; result jsonb; reserved integer; c jsonb;
BEGIN
IF NOT public.pgi_is_moderator() THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
CASE p_period WHEN 'today' THEN firstday:=localday;lastday:=localday; WHEN 'yesterday' THEN firstday:=localday-1;lastday:=localday-1; WHEN 'week' THEN firstday:=date_trunc('week',localday::timestamp)::date;lastday:=localday; WHEN 'month' THEN firstday:=date_trunc('month',localday::timestamp)::date;lastday:=localday; WHEN 'last_month' THEN firstday:=(date_trunc('month',localday::timestamp)-interval '1 month')::date;lastday:=date_trunc('month',localday::timestamp)::date-1; WHEN '30d' THEN firstday:=localday-29;lastday:=localday; WHEN 'all' THEN firstday:=DATE '2000-01-01';lastday:=localday; ELSE RAISE EXCEPTION 'invalid_period'; END CASE;
startts:=firstday::timestamp AT TIME ZONE 'Europe/Paris';endts:=(lastday+1)::timestamp AT TIME ZONE 'Europe/Paris';
IF p_reserve IS TRUE THEN INSERT INTO public.pgi_direction_ai_usage(day,requests) VALUES(utcday,1) ON CONFLICT(day) DO UPDATE SET requests=public.pgi_direction_ai_usage.requests+1 WHERE public.pgi_direction_ai_usage.requests<20 RETURNING requests INTO reserved; END IF;
SELECT public.pgi_cockpit() INTO c;
SELECT jsonb_build_object('period',p_period,'from',CASE WHEN p_period='all' THEN NULL ELSE firstday END,'to',lastday,'as_of',now(),'model_allowed',reserved IS NOT NULL,'remaining',20-COALESCE((SELECT requests FROM public.pgi_direction_ai_usage WHERE day=utcday),0),
'registrations',(SELECT count(*) FROM neon_auth."user" WHERE "emailVerified" IS TRUE AND lower(email)<>'contact.pgi.estate@gmail.com' AND "createdAt">=startts AND "createdAt"<endts),
'verified_total',(SELECT count(*) FROM neon_auth."user" WHERE "emailVerified" IS TRUE AND lower(email)<>'contact.pgi.estate@gmail.com'),
'pending_review',(SELECT count(*) FROM neon_auth."user" u LEFT JOIN public.pgi_client_admin a ON a.user_id=u.id WHERE u."emailVerified" IS TRUE AND u.banned IS NOT TRUE AND lower(u.email)<>'contact.pgi.estate@gmail.com' AND COALESCE(a.review_state,'pending')='pending'),
'validated_total',(SELECT count(*) FROM public.pgi_client_admin a JOIN neon_auth."user" u ON u.id=a.user_id WHERE a.review_state='approved' AND u."emailVerified" IS TRUE AND u.banned IS NOT TRUE AND lower(u.email)<>'contact.pgi.estate@gmail.com'),
'crm_synced_clients',(SELECT count(*) FROM public.pgi_client_admin a JOIN neon_auth."user" u ON u.id=a.user_id WHERE a.crm_contact_id IS NOT NULL AND u."emailVerified" IS TRUE AND lower(u.email)<>'contact.pgi.estate@gmail.com'),
'commercial_requests_period',(SELECT count(*) FROM public.pgi_commercial_requests WHERE created_at>=startts AND created_at<endts),
'commercial_pending',(SELECT count(*) FROM public.pgi_commercial_requests WHERE state='new'),
'publications_period',(SELECT count(*) FROM public.pgi_public_listings WHERE published_at>=startts AND published_at<endts),
'active_listings',c->'active','pending_listings',c->'pending','expiring_listings',c->'expiring','drafts',c->'drafts','markets',c->'markets',
'crm',CASE WHEN c->'crm' IS NOT NULL AND c->'crm'<>'null'::jsonb THEN jsonb_build_object('as_of',c->'crm'->'refreshed_at','contacts',c->'crm'->'contacts','companies',c->'crm'->'companies','deals',c->'crm'->'deals','tickets',c->'crm'->'tickets','qualified',c->'crm'->'qualified','open_deals',c->'crm'->'open_deals','won_deals',c->'crm'->'won_deals') ELSE NULL END,
'revenue',NULL,'revenue_status','no_verified_payment_ledger','payment_status','stripe_not_activated') INTO result;
RETURN result; END $f$;

REVOKE ALL ON FUNCTION public.pgi_direction_ai_context(text,boolean) FROM PUBLIC,anonymous,authenticated;

GRANT EXECUTE ON FUNCTION public.pgi_direction_ai_context(text,boolean) TO authenticated;
