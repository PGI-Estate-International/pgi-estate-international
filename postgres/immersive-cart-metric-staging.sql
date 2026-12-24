-- Only add metadata to an existing changed-cart delta when options are present.
-- The old cart delta remains byte-identical where no immersive selections exist.
DO $guard$
DECLARE f text; a text:='INSERT INTO pgi_ops.cart_events(user_id,action,offer_code,value_minor)';
BEGIN
 SELECT pg_get_functiondef('public.pgi_cart_manage(text,uuid)'::regprocedure) INTO STRICT f;
 IF (length(f)-length(replace(f,a,'')))<>length(a) THEN RAISE EXCEPTION 'cart_metric_anchor_changed'; END IF;
 EXECUTE replace(f,a,'IF q ? ''immersive_lines'' THEN delta:=delta||jsonb_build_object(''immersive_lines'',q->''immersive_lines''); END IF; '||a);
END $guard$;
