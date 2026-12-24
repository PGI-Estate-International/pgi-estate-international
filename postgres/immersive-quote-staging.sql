-- Production-like QA only. Existing no-media quotes remain byte-identical in JSONB.
CREATE FUNCTION pgi_immersive.selection_quote(p_draft uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive AS $$
DECLARE s record; n int; total int:=0; lines jsonb:='[]'::jsonb; ready boolean:=true; days int;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pgi_immersive.draft_selection WHERE draft_id=p_draft) THEN RETURN NULL; END IF;
 SELECT publication_days INTO days FROM public.pgi_customer_drafts WHERE id=p_draft;
 FOR s IN SELECT x.*,c.checkout_enabled,c.amount_minor,c.defined FROM pgi_immersive.draft_selection x LEFT JOIN pgi_ops.offer_catalog c ON c.code=x.sku AND c.service_kind='immersive' WHERE x.draft_id=p_draft ORDER BY x.sku LOOP
  IF s.defined IS DISTINCT FROM true OR s.amount_minor IS DISTINCT FROM s.price_eur_minor OR s.duration_days IS DISTINCT FROM days THEN RAISE EXCEPTION 'immersive_quote_changed' USING ERRCODE='22023'; END IF;
  SELECT count(*) INTO n FROM pgi_immersive.media_revision WHERE id=ANY(s.media_ids) AND review_state='approved' AND available AND rights_confirmed AND draft_id=p_draft;
  IF n<>cardinality(s.media_ids) THEN RAISE EXCEPTION 'immersive_review_required' USING ERRCODE='22023'; END IF;
  total:=total+s.price_eur_minor; ready:=ready AND s.checkout_enabled IS TRUE;
  lines:=lines||jsonb_build_array(jsonb_build_object('sku',s.sku,'media_ids',s.media_ids,'unit_minor',s.price_eur_minor,'duration_days',s.duration_days,'quantity',1));
 END LOOP;
 RETURN jsonb_build_object('immersive_revision',pgi_immersive.selection_digest(p_draft),'immersive_due_minor',total,'immersive_ready',ready,'immersive_lines',lines);
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.selection_quote(uuid) FROM PUBLIC, anonymous, authenticated;
-- Fail if the exact existing function changes. Do not copy or overwrite unrelated code.
DO $guard$
DECLARE f text; a text:='surcharge integer:=0; BEGIN'; b text:='''UTF8'')),''hex''); RETURN jsonb_build_object(''draft_id'',d.id'; c text:='false)||vis; END';
BEGIN
 SELECT pg_get_functiondef('pgi_ops.draft_price_snapshot(uuid,text)'::regprocedure) INTO STRICT f;
 IF strpos(f,'pgi_immersive.selection_quote')>0 OR (length(f)-length(replace(f,a,'')))<>length(a) OR (length(f)-length(replace(f,b,'')))<>length(b) OR (length(f)-length(replace(f,c,'')))<>length(c) THEN RAISE EXCEPTION 'snapshot_anchor_changed'; END IF;
 f:=replace(f,a,'surcharge integer:=0; imm jsonb; BEGIN');
 f:=replace(f,b,'''UTF8'')),''hex''); imm:=pgi_immersive.selection_quote(p_draft); IF imm IS NOT NULL THEN revision:=encode(sha256(convert_to(revision||'':immersive:''||(imm->>''immersive_revision''),''UTF8'')),''hex''); surcharge:=surcharge+(imm->>''immersive_due_minor'')::integer; END IF; RETURN jsonb_build_object(''draft_id'',d.id');
 f:=replace(f,c,'false)||vis||COALESCE(imm,''{}''::jsonb); END');
 EXECUTE f;
END $guard$;
