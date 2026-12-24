-- Isolated production-like QA only. The constraint replacement is atomic and
-- preserves exactly the original seven allowed service kinds, adding immersive.
-- Prices remain disabled until Stripe, order binding, fulfillment and renewal pass.
ALTER TABLE pgi_ops.offer_catalog DROP CONSTRAINT offer_catalog_service_kind_check, ADD CONSTRAINT offer_catalog_service_kind_check CHECK(service_kind IN ('publication','photo','renewal','bump','premium','credits','plan','immersive'));
INSERT INTO pgi_ops.offer_catalog(code,amount_minor,currency,duration_days,units,service_kind,defined,checkout_enabled) VALUES
 ('immersive_video',290,'EUR',NULL,1,'immersive',true,false),
 ('immersive_360',490,'EUR',NULL,1,'immersive',true,false),
 ('immersive_3d',690,'EUR',NULL,1,'immersive',true,false),
 ('immersive_pack',990,'EUR',NULL,1,'immersive',true,false);
