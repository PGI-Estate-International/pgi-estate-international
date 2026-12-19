CREATE TABLE IF NOT EXISTS pgi_ops.cart_offer_selections (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id text NOT NULL,
 offer_code text NOT NULL REFERENCES pgi_ops.offer_catalog(code),
 listing_id uuid REFERENCES public.pgi_public_listings(id) ON DELETE RESTRICT,
 option_order_id uuid REFERENCES pgi_ops.listing_option_orders(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE NULLS NOT DISTINCT(user_id,offer_code,listing_id),
 CHECK ((listing_id IS NULL) = (option_order_id IS NULL))
);

ALTER TABLE pgi_ops.cart_offer_selections ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON pgi_ops.cart_offer_selections FROM PUBLIC, authenticated;

CREATE OR REPLACE FUNCTION public.pgi_cart_v2(p_action text DEFAULT 'get',p_draft uuid DEFAULT NULL,p_offer text DEFAULT NULL,p_selection uuid DEFAULT NULL,p_listing uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $fn$
DECLARE uid text; base jsonb; sel pgi_ops.cart_offer_selections%ROWTYPE; offer_row pgi_ops.offer_catalog%ROWTYPE; q jsonb; listings jsonb; selections jsonb; total bigint; selection_count int; result jsonb; changed boolean:=false; resolved_offer text;
BEGIN
 SELECT id::text INTO uid FROM neon_auth."user" WHERE id::text=auth.user_id() AND "emailVerified" IS TRUE AND banned IS NOT TRUE;
 IF uid IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
 IF p_action NOT IN ('get','add','remove','select','unselect','associate') THEN RAISE EXCEPTION 'invalid_action' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('pgi_cart:'||uid,0));
 IF p_action IN ('add','remove') THEN
   IF p_draft IS NULL OR p_offer IS NOT NULL OR p_selection IS NOT NULL OR p_listing IS NOT NULL THEN RAISE EXCEPTION 'invalid_action' USING ERRCODE='22023'; END IF;
   base:=public.pgi_cart_manage(p_action,p_draft);
   IF p_action='add' THEN
     SELECT pgi_ops.publication_offer(d.type,d.publication_days,d.transaction_type) INTO resolved_offer FROM public.pgi_customer_drafts d WHERE d.id=p_draft AND d.user_id=uid;
     DELETE FROM pgi_ops.cart_offer_selections WHERE user_id=uid AND offer_code=resolved_offer AND listing_id IS NULL;
   END IF;
 ELSE
   IF p_draft IS NOT NULL THEN RAISE EXCEPTION 'invalid_action' USING ERRCODE='22023'; END IF;
   IF p_action='select' THEN
     IF p_selection IS NOT NULL OR p_listing IS NOT NULL THEN RAISE EXCEPTION 'invalid_action' USING ERRCODE='22023'; END IF;
     SELECT * INTO offer_row FROM pgi_ops.offer_catalog WHERE code=p_offer AND defined AND code IN ('listing','stay30','business30','business90','business180','renewal','stay_renewal','bump','premium7','premium30');
     IF NOT FOUND THEN RAISE EXCEPTION 'unsupported_offer' USING ERRCODE='22023'; END IF;
     IF (SELECT count(*) FROM pgi_ops.cart_offer_selections WHERE user_id=uid)>=30 AND NOT EXISTS(SELECT 1 FROM pgi_ops.cart_offer_selections WHERE user_id=uid AND offer_code=p_offer AND listing_id IS NULL) THEN RAISE EXCEPTION 'cart_limit' USING ERRCODE='22023'; END IF;
     IF NOT (offer_row.service_kind='publication' AND EXISTS(SELECT 1 FROM pgi_ops.cart_entries c JOIN public.pgi_customer_drafts d ON d.id=c.draft_id AND d.user_id=uid WHERE c.user_id=uid AND c.active AND NOT EXISTS(SELECT 1 FROM public.pgi_listing_submissions s WHERE s.draft_id=d.id AND s.state='approved') AND pgi_ops.publication_offer(d.type,d.publication_days,d.transaction_type)=p_offer)) THEN
       INSERT INTO pgi_ops.cart_offer_selections(user_id,offer_code) VALUES(uid,p_offer) ON CONFLICT(user_id,offer_code,listing_id) DO NOTHING;
       changed:=FOUND;
     END IF;
   ELSIF p_action IN ('unselect','associate') THEN
     IF p_offer IS NOT NULL OR p_selection IS NULL OR (p_action='associate') IS DISTINCT FROM (p_listing IS NOT NULL) THEN RAISE EXCEPTION 'invalid_action' USING ERRCODE='22023'; END IF;
     SELECT * INTO sel FROM pgi_ops.cart_offer_selections WHERE id=p_selection AND user_id=uid FOR UPDATE;
     IF NOT FOUND THEN RAISE EXCEPTION 'not_owner' USING ERRCODE='42501'; END IF;
     IF p_action='unselect' THEN
       DELETE FROM pgi_ops.cart_offer_selections WHERE id=sel.id; changed:=FOUND;
     ELSE
       IF sel.offer_code NOT IN ('renewal','stay_renewal','bump','premium7','premium30') THEN RAISE EXCEPTION 'offer_requires_draft' USING ERRCODE='22023'; END IF;
       q:=pgi_ops.quote_listing_option(uid,p_listing,sel.offer_code);
       IF EXISTS(SELECT 1 FROM pgi_ops.cart_offer_selections WHERE user_id=uid AND offer_code=sel.offer_code AND listing_id=p_listing AND id<>sel.id) THEN
         DELETE FROM pgi_ops.cart_offer_selections WHERE id=sel.id;
       ELSE
         UPDATE pgi_ops.cart_offer_selections SET listing_id=p_listing,option_order_id=(q->>'order_id')::uuid,updated_at=now() WHERE id=sel.id;
       END IF;
       changed:=true;
     END IF;
   ELSIF p_offer IS NOT NULL OR p_selection IS NOT NULL OR p_listing IS NOT NULL THEN RAISE EXCEPTION 'invalid_action' USING ERRCODE='22023'; END IF;
   base:=public.pgi_cart_manage('get',NULL);
 END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object('id',s.id,'offer_code',s.offer_code,'amount_minor',o.amount_minor,'currency',o.currency,'duration_days',o.duration_days,'service_kind',o.service_kind,'listing_id',s.listing_id,'listing_title',l.title,'quote_id',q.id,'ready',COALESCE(q.status='quoted' AND q.quote_expires_at>now() AND q.amount_minor=o.amount_minor,false)) ORDER BY s.created_at,s.id),'[]'::jsonb),count(*)::int,COALESCE(sum(o.amount_minor),0) INTO selections,selection_count,total FROM pgi_ops.cart_offer_selections s JOIN pgi_ops.offer_catalog o ON o.code=s.offer_code AND o.defined LEFT JOIN pgi_ops.listing_option_orders q ON q.id=s.option_order_id AND q.user_id=uid LEFT JOIN public.pgi_public_listings l ON l.id=s.listing_id WHERE s.user_id=uid;
 IF selection_count>0 THEN SELECT COALESCE(jsonb_agg(jsonb_build_object('id',x.id,'title',x.title,'transaction_type',x.transaction_type,'type',x.type) ORDER BY x.title,x.id),'[]'::jsonb) INTO listings FROM (SELECT DISTINCT l.id,l.title,l.transaction_type,l.type FROM public.pgi_public_listings l JOIN public.pgi_listing_submissions s ON l.id=s.listing_id WHERE s.user_id=uid AND s.state='approved' AND l.published AND l.expires_at>now()-interval '30 days' ORDER BY l.title,l.id LIMIT 100)x; ELSE listings:='[]'::jsonb; END IF;
 RETURN base||jsonb_build_object('selections',selections,'eligible_listings',listings,'selection_count',selection_count,'count',(base->>'count')::int+selection_count,'total_due_minor',(base->>'total_due_minor')::bigint+total,'checkout_enabled',false,'selection_changed',changed);
END $fn$;

REVOKE ALL ON FUNCTION public.pgi_cart_v2(text,uuid,text,uuid,uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.pgi_cart_v2(text,uuid,text,uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.pgi_cart_count_v2() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO pg_catalog AS $fn$
DECLARE uid text; n bigint; base jsonb;
BEGIN
 SELECT id::text INTO uid FROM neon_auth."user" WHERE id::text=auth.user_id() AND "emailVerified" IS TRUE AND banned IS NOT TRUE;
 IF uid IS NULL THEN RAISE EXCEPTION 'not_authorized' USING ERRCODE='42501'; END IF;
 base:=public.pgi_cart_count();
 SELECT count(*) INTO n FROM pgi_ops.cart_offer_selections s JOIN pgi_ops.offer_catalog o ON o.code=s.offer_code AND o.defined WHERE s.user_id=uid;
 RETURN jsonb_build_object('count',(base->>'count')::bigint+n);
END $fn$;

REVOKE ALL ON FUNCTION public.pgi_cart_count_v2() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.pgi_cart_count_v2() TO authenticated;
