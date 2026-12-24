-- Additive runtime surface, no customer PII or secrets exposed.
CREATE FUNCTION pgi_immersive.admin_candidates() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pgi_immersive AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC),'[]'::jsonb) FROM (
 SELECT m.id,m.draft_id,d.title,m.kind,m.provider,m.provider_id,m.duration_seconds,m.review_state,m.created_at,
 CASE WHEN m.provider='native' THEN EXISTS(SELECT 1 FROM pgi_immersive.native_upload u WHERE u.media_id=m.id AND u.state='checked') ELSE true END AS verified_object
 FROM pgi_immersive.media_revision m JOIN public.pgi_customer_drafts d ON d.id=m.draft_id WHERE m.review_state='pending' ORDER BY m.created_at DESC LIMIT 100
 ) x
$$;
REVOKE ALL ON FUNCTION pgi_immersive.admin_candidates() FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION pgi_immersive.reserve_admin_native_view(p_media uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pgi_immersive AS $$
DECLARE r pgi_immersive.native_upload%ROWTYPE;m date:=date_trunc('month',now() AT TIME ZONE 'UTC')::date;u pgi_immersive.media_usage_snapshot%ROWTYPE;b bigint;
BEGIN
 SELECT * INTO r FROM pgi_immersive.native_upload WHERE media_id=p_media AND state='checked';
 IF NOT FOUND THEN RAISE EXCEPTION 'object_not_checked';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('pgi-immersive-view:'||m::text,0));
 SELECT * INTO u FROM pgi_immersive.media_usage_snapshot WHERE month=m AND checked_at>=now()-interval '1 hour' AND checked_at<=now();
 IF NOT FOUND THEN RAISE EXCEPTION 'usage_snapshot_stale';END IF;
 SELECT reserved_bytes INTO b FROM pgi_immersive.view_budget WHERE month=m;
 b:=greatest(coalesce(b,0),u.provider_bytes)+2*r.actual_bytes;
 IF b>3500000000 THEN RAISE EXCEPTION 'view_budget';END IF;
 INSERT INTO pgi_immersive.view_budget(month,reserved_bytes) VALUES(m,b) ON CONFLICT(month) DO UPDATE SET reserved_bytes=excluded.reserved_bytes;
 RETURN jsonb_build_object('assetId',r.id,'bytes',r.actual_bytes);
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.reserve_admin_native_view(uuid) FROM PUBLIC,anonymous,authenticated;
-- Provider usage is a read-only observation from the dedicated media project.
CREATE FUNCTION pgi_immersive.record_storage_usage(p_provider_bytes bigint,p_checked_at timestamptz) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pgi_immersive AS $$
DECLARE m date:=date_trunc('month',now() AT TIME ZONE 'UTC')::date;
BEGIN
 IF p_provider_bytes IS NULL OR p_provider_bytes<0 OR p_checked_at IS NULL OR p_checked_at<now()-interval '15 minutes' OR p_checked_at>now() OR date_trunc('month',p_checked_at AT TIME ZONE 'UTC')::date<>m THEN RAISE EXCEPTION 'invalid_usage_snapshot'; END IF;
 INSERT INTO pgi_immersive.media_usage_snapshot(month,provider_bytes,checked_at) VALUES(m,p_provider_bytes,p_checked_at)
 ON CONFLICT(month) DO UPDATE SET provider_bytes=greatest(pgi_immersive.media_usage_snapshot.provider_bytes,excluded.provider_bytes),checked_at=excluded.checked_at
 WHERE pgi_immersive.media_usage_snapshot.checked_at<excluded.checked_at;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.record_storage_usage(bigint,timestamptz) FROM PUBLIC,anonymous,authenticated;
-- Only existing confirmed HubSpot links and orders containing immersive options.
-- Cumulative totals update on refund/dispute state changes as well as paid orders.
CREATE TABLE pgi_immersive.crm_sync_receipt(contact_id text PRIMARY KEY CHECK(contact_id ~ '^[0-9]{1,30}$'),digest text NOT NULL CHECK(digest ~ '^[a-f0-9]{64}$'),synced_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE pgi_immersive.crm_sync_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON pgi_immersive.crm_sync_receipt FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION pgi_immersive.crm_due_contacts() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pgi_ops,pgi_immersive AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('snapshot',snapshot,'digest',digest)),'[]') FROM (
 SELECT x.snapshot,encode(sha256(convert_to(x.snapshot::text,'UTF8')),'hex') AS digest
 FROM (SELECT DISTINCT pgi_immersive.crm_option_snapshot(a.crm_contact_id::text) AS snapshot FROM public.pgi_client_admin a
 JOIN pgi_ops.stripe_checkout_orders o ON o.user_id=a.user_id::text AND o.livemode
 JOIN pgi_ops.stripe_checkout_order_lines l ON l.order_id=o.id AND l.offer_code IN ('immersive_video','immersive_360','immersive_3d','immersive_pack')
 WHERE a.crm_contact_id IS NOT NULL AND a.crm_synced_at IS NOT NULL AND o.paid_at IS NOT NULL AND EXISTS(SELECT 1 FROM pgi_immersive.order_media m WHERE m.line_id=l.id)) x
 LEFT JOIN pgi_immersive.crm_sync_receipt r ON r.contact_id=x.snapshot->>'contactId'
 WHERE x.snapshot IS NOT NULL AND (r.digest IS NULL OR r.digest<>encode(sha256(convert_to(x.snapshot::text,'UTF8')),'hex'))
 ORDER BY x.snapshot->>'contactId' LIMIT 20) pending
$$;
REVOKE ALL ON FUNCTION pgi_immersive.crm_due_contacts() FROM PUBLIC,anonymous,authenticated;
CREATE FUNCTION pgi_immersive.crm_mark(p_contact text,p_digest text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pgi_immersive AS $$
DECLARE s jsonb;
BEGIN
 s:=pgi_immersive.crm_option_snapshot(p_contact);
 IF s IS NULL OR p_digest IS NULL OR p_digest<>encode(sha256(convert_to(s::text,'UTF8')),'hex') THEN RETURN false;END IF;
 INSERT INTO pgi_immersive.crm_sync_receipt(contact_id,digest) VALUES(p_contact,p_digest) ON CONFLICT(contact_id) DO UPDATE SET digest=excluded.digest,synced_at=now();
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION pgi_immersive.crm_mark(text,text) FROM PUBLIC,anonymous,authenticated;
-- This role is not a login yet. Provision its password separately through a
-- dedicated private runtime connection, never commit it or use the owner role.
DO $guard$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='pgi_immersive_runtime') THEN CREATE ROLE pgi_immersive_runtime NOLOGIN NOINHERIT; END IF;
 IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='pgi_immersive_runtime' AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls)) THEN RAISE EXCEPTION 'runtime_role_not_least_privilege'; END IF;
END $guard$;
GRANT USAGE ON SCHEMA pgi_immersive TO pgi_immersive_runtime;
GRANT EXECUTE ON FUNCTION pgi_immersive.claim_checked_copy(uuid),pgi_immersive.finalize_checked(uuid,int,int,int,int,text),pgi_immersive.reserve_native_view(uuid,uuid),pgi_immersive.reserve_admin_native_view(uuid),pgi_immersive.admin_candidates(),pgi_immersive.review_candidate(uuid,boolean,integer,boolean),pgi_immersive.paid_option_report(timestamptz,timestamptz),pgi_immersive.crm_option_snapshot(text),pgi_immersive.crm_due_contacts(),pgi_immersive.crm_mark(text,text),pgi_immersive.record_storage_usage(bigint,timestamptz) TO pgi_immersive_runtime;
