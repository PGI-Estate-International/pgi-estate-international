CREATE OR REPLACE FUNCTION public.pgi_sitemap_public(p_page integer) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$ BEGIN IF p_page IS NULL OR p_page<0 OR p_page>1000 THEN RAISE EXCEPTION 'invalid_page' USING ERRCODE='22023'; END IF; IF p_page=0 THEN RETURN jsonb_build_object('count',(SELECT count(*) FROM public.pgi_public_listings WHERE published AND (expires_at IS NULL OR expires_at>now()))); END IF; RETURN jsonb_build_object('items',COALESCE((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT id,published_at FROM public.pgi_public_listings WHERE published AND (expires_at IS NULL OR expires_at>now()) ORDER BY id LIMIT 1000 OFFSET (p_page-1)*1000) q),'[]'::jsonb)); END $$;

REVOKE ALL ON FUNCTION public.pgi_sitemap_public(integer) FROM PUBLIC,anonymous;

GRANT EXECUTE ON FUNCTION public.pgi_sitemap_public(integer) TO anonymous,authenticated;
