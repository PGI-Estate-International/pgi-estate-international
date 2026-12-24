-- QA only. The existing ranked catalogue remains the same view/security mode.
-- Old clients requesting exact fields incur no additional query. New clients
-- request only a tiny paid/approved media descriptor, never the media bytes.
DO $guard$
DECLARE f text; options text[]; a text:='    advertiser_type';
BEGIN
 SELECT pg_get_viewdef('public.pgi_ranked_catalogue'::regclass,true) INTO STRICT f;
 SELECT reloptions INTO STRICT options FROM pg_class WHERE oid='public.pgi_ranked_catalogue'::regclass;
 IF options IS DISTINCT FROM ARRAY['security_invoker=true'] OR (length(f)-length(replace(f,a,'')))<>length(a) OR strpos(f,'immersive_media')>0 OR strpos(f,'FROM pgi_public_listings')=0 THEN RAISE EXCEPTION 'catalogue_projection_changed'; END IF;
 EXECUTE 'CREATE OR REPLACE VIEW public.pgi_ranked_catalogue WITH (security_invoker=true) AS '||replace(f,a,a||', public.pgi_immersive_public(id) AS immersive_media');
END $guard$;
GRANT EXECUTE ON FUNCTION public.pgi_immersive_public(uuid) TO anonymous,authenticated;
