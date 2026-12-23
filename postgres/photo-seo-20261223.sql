-- 2026-12-23 : canonical SEO filenames use only already-public title and city.\n-- Apply to the current production schema after the sitemap content_version/location migration.\nCREATE OR REPLACE FUNCTION public.pgi_sitemap_public(p_page integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ BEGIN
 IF p_page IS NULL OR p_page<0 OR p_page>1000 THEN RAISE EXCEPTION 'invalid_page' USING ERRCODE='22023'; END IF;
 IF p_page=0 THEN
  RETURN jsonb_build_object(
   'count',(SELECT count(*) FROM public.pgi_public_listings WHERE published AND (expires_at IS NULL OR expires_at>now())),
   'locations',COALESCE((SELECT jsonb_agg(to_jsonb(q)) FROM (
    SELECT country, CASE WHEN GROUPING(city)=1 THEN NULL ELSE city END AS city, count(*) AS count
    FROM public.pgi_public_listings
    WHERE published AND (expires_at IS NULL OR expires_at>now()) AND country IS NOT NULL
    GROUP BY GROUPING SETS ((country),(country,city))
    HAVING count(*)>=3 AND (GROUPING(city)=1 OR (city IS NOT NULL AND length(trim(city))>0))
    ORDER BY GROUPING(city) DESC,country,city NULLS FIRST
    LIMIT 200
   ) q),'[]'::jsonb)
  );
 END IF;
 RETURN jsonb_build_object('items',COALESCE((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT id,published_at,photo_slots,title,city,pg_catalog.md5(pg_catalog.jsonb_build_array(country,city,postal_code,type,transaction_type,currency,price_minor,area_m2,rooms,bedrooms,amenities,energy_class,title,description,photo_count,photo_slots,price_per_m2_minor,advertiser_type,EXTRACT(EPOCH FROM expires_at))::text) AS content_version FROM public.pgi_public_listings WHERE published AND (expires_at IS NULL OR expires_at>now()) ORDER BY id LIMIT 1000 OFFSET (p_page-1)*1000) q),'[]'::jsonb));
END $function$;

CREATE OR REPLACE FUNCTION public.pgi_photo_public(p_listing uuid, p_slot integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$ SELECT jsonb_build_object('image',p.image_data,'title',l.title,'city',l.city) FROM public.pgi_public_listings l JOIN public.pgi_listing_submissions s ON s.listing_id=l.id JOIN public.pgi_draft_photos p ON p.draft_id=s.draft_id WHERE l.id=p_listing AND l.published AND (l.expires_at IS NULL OR l.expires_at>now()) AND s.state='approved' AND p.slot=p_slot $function$;
