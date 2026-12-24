-- Run exclusively on isolated QA; the fixture rolls back inside the block.
DO $qa$ DECLARE a uuid; b uuid; n uuid:=gen_random_uuid(); y uuid:=gen_random_uuid(); x uuid:=gen_random_uuid(); q jsonb; days int; BEGIN
 SELECT id,publication_days INTO a,days FROM public.pgi_customer_drafts ORDER BY id LIMIT 1;
 SELECT id INTO b FROM public.pgi_customer_drafts WHERE id<>a ORDER BY id LIMIT 1;
 IF a IS NULL OR b IS NULL OR days NOT IN (30,90,180) THEN RAISE EXCEPTION 'fixture_unavailable'; END IF;
 INSERT INTO pgi_immersive.media_revision(id,draft_id,kind,provider,provider_id,rights_confirmed,review_state,reviewed_at,available,duration_seconds) VALUES(n,a,'video','native',gen_random_uuid()::text,true,'approved',now(),true,30),(y,a,'video','youtube','QATest00001',true,'approved',now(),true,30),(x,b,'video','youtube','QATest00002',true,'approved',now(),true,30);
 IF pgi_immersive.sale_media_ready(n) OR NOT pgi_immersive.sale_media_ready(y) THEN RAISE EXCEPTION 'invalid_initial_gate'; END IF;
 INSERT INTO pgi_immersive.draft_selection(draft_id,sku,media_ids,price_eur_minor,duration_days) VALUES(a,'immersive_video',ARRAY[n],290,days);
 UPDATE pgi_ops.offer_catalog SET checkout_enabled=true WHERE code='immersive_video';
 q:=pgi_immersive.selection_quote(a); IF q->>'immersive_ready'<>'false' OR q->>'immersive_due_minor'<>'290' THEN RAISE EXCEPTION 'old_selection_unremovable'; END IF;
 BEGIN PERFORM pgi_immersive.review_native_fallback(n,x); RAISE EXCEPTION 'unexpected_cross_draft_allowed'; EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'fallback_not_approved' THEN RAISE; END IF; END;
 IF pgi_immersive.review_native_fallback(n,y) IS DISTINCT FROM true THEN RAISE EXCEPTION 'fallback_link_return_failed'; END IF; IF pgi_immersive.fallback_provider_id(n) IS DISTINCT FROM 'QATest00001' THEN RAISE EXCEPTION 'fallback_lookup_failed'; END IF; IF pgi_immersive.sale_media_ready(n) IS DISTINCT FROM true THEN RAISE EXCEPTION 'fallback_gate_failed'; END IF;
 q:=pgi_immersive.selection_quote(a); IF q->>'immersive_ready'<>'true' THEN RAISE EXCEPTION 'ready_gate_failed'; END IF;
 UPDATE pgi_immersive.media_revision SET available=false,review_state='withdrawn' WHERE id=y;
 q:=pgi_immersive.selection_quote(a); IF q->>'immersive_ready'<>'false' OR q->>'immersive_due_minor'<>'290' OR pgi_immersive.sale_media_ready(n) THEN RAISE EXCEPTION 'lost_fallback_not_protected'; END IF;
 IF public.pgi_immersive_public(gen_random_uuid())<>'[]'::jsonb THEN RAISE EXCEPTION 'public_leak'; END IF;
 RAISE EXCEPTION 'QA_ROLLBACK_OK';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'QA_ROLLBACK_OK' THEN RAISE; END IF;
 END $qa$;
