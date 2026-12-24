-- Real Stripe products/prices verified 2026-12-24; only QA migration at present.
-- No billing, no subscription, no public activation. Existing products untouched.
INSERT INTO pgi_ops.stripe_price_catalog(offer_code,stripe_account,stripe_product,stripe_price,amount_minor,currency,livemode) VALUES
 ('immersive_video','acct_1UmytlL1YDD20vyK','pgi_estate_immersive_video','price_1Uq4MLL1YDD20vyKsuD1AHtk',290,'EUR',true),
 ('immersive_360','acct_1UmytlL1YDD20vyK','pgi_estate_immersive_360','price_1Uq4MPL1YDD20vyKuQihqTNF',490,'EUR',true),
 ('immersive_3d','acct_1UmytlL1YDD20vyK','pgi_estate_immersive_3d','price_1Uq4MQL1YDD20vyKw5moVzC6',690,'EUR',true),
 ('immersive_pack','acct_1UmytlL1YDD20vyK','pgi_estate_immersive_pack','price_1Uq4MQL1YDD20vyKMjwJwCkj',990,'EUR',true);
