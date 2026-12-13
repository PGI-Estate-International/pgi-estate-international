# REST API V1 — implementation contract, pre-commercial

Base `/api/v1`. JSON except WebP upload/download. Account routes require an authenticated cookie; write routes require matching Origin. Standard failures return `{"code":"..."}`. API keys, OAuth and MCP are not yet enabled. Public catalog returns no listings while commercial flag is false. No cross-origin access.

| Method | Path | Purpose |
|---|---|---|
| GET | /health | Readiness flags, not a production SLA |
| GET | /markets | Candidate markets and enabled rule versions |
| GET | /listings | Published catalog; country, city, type, transaction, currency, minPrice, maxPrice, minArea, maxArea, minBeds, minRooms, minBaths, features, sort, limit, offset |
| GET | /listings/{id} | Public facts and photos, only active/unexpired/current-rule listings |
| GET | /listings/{id}/translation?locale=it | Current-version cached translation or explicit unavailable |
| GET | /offers | Enabled price catalog, not authorization to pay |
| POST | /auth/request | email, locale, currency; sends one-time link only if configured |
| POST | /auth/verify | token; consumes once, returns session cookie |
| POST | /auth/logout | Revoke session |
| GET | /me | Verified account and authorized memberships |
| GET, POST | /me/listings | Read owned drafts/listings or create draft |
| GET, PATCH | /me/listings/{id} | Owned listing, update with version |
| POST | /me/listings/{id}/submit | Submit to review with version |
| POST | /me/listings/{id}/state | Controlled lifecycle transition with version/state |
| GET, POST | /me/listings/{id}/photos | List photos / upload binary image/webp |
| DELETE | /me/listings/{id}/photos/{photoId} | Remove photo in editable state |
| GET | /media/{photoId} | Public only for eligible active listing, otherwise tenant membership required |
| GET, POST | /me/favorites | Read favorites; add/remove with id and optional remove |
| GET, POST, DELETE | /me/alerts | Saved searches; delivery not enabled |
| GET, POST | /me/contacts | Inbox or send listing message |
| GET, POST | /me/contacts/{id}/replies | Read/reply as authorized participant |
| GET | /me/billing | Owned order records; no live payment |
| POST | /me/checkout | TEST only, eligible listing/version/idempotencyKey |
| POST | /payments/stripe-test-webhook | Signed Stripe test event only |
| GET | /admin/overview | Authorized admin counts and currency-separated orders |
| GET | /admin/review | Authorized staff review queue |
| POST | /admin/review/{id}/approve | Staff, current version, ruleVersion, legalVerified |
| POST | /admin/review/{id}/reject | Staff, current version |

Draft schema: country (ISO-like code in market table), city, type, transaction_type, price_minor (safe integer, original currency units), currency, area_m2 (positive number), title, description, original_lang, optional tenantId. All IDs opaque. No client may choose its own account role, market activation, payment amount or legal approval. Prices in minor currency units, no implicit FX. Free publication 30 days after review, once per verified account and tenant. These controls are not a complete country-specific legal engine or fraud system. Real activation blocked by deployment policy.
