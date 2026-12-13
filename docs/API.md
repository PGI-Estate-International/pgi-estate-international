# REST API V1 — implementation contract, pre-commercial

Base `/api/v1`. JSON except WebP upload/download. Account routes require an authenticated cookie; write routes require matching Origin. Standard failures return `{"code":"..."}`. Professional bearer-key routes below are implemented but globally disabled by default; OAuth and MCP are not implemented. Public catalog returns no listings while commercial flag is false. No cross-origin access.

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

## Professional integration (disabled by default)

Owner session routes: GET, POST, DELETE `/me/integrations/keys` (tenant required when ambiguous). POST accepts `{ "tenantId": "…", "name": "CRM", "scopes": ["catalog:read", "catalog:write"], "days": 90 }`; the token is returned only once. DELETE accepts `id`, `tenantId`. Only trusted, provisioned professional entitlements are eligible. No self-granted plan.

API routes require `Authorization: Bearer <key>`. No token in a URL. GET `/integrations/listings?limit=50&offset=0` is tenant scoped. POST `/integrations/import` requires `Idempotency-Key` and JSON `{ "items": [{ "source": "crm", "externalId": "property-1", "listing": { …draft fields… } }] }`. Updates require the current version unless content is unchanged. Imports create drafts only; per-row status is created, updated, unchanged or error. Maximum 25 items and 64 KiB request, rate limit 120 requests/hour/key; no deletion by omission. A completed request can be replayed with identical data; different data under the same key is rejected. An interrupted reservation can return import_in_progress; reconcile by listing/external ID and use a new request ID, never blindly retry with changed data. XML, MCP and production entitlement billing are not yet implemented.

GET/POST `/me/listings/{id}/translations`: list approved and pending translations, propose a human translation using version, locale, title, description. GET/POST `/admin/translations`: staff review queue, approve/reject with listingId, version, locale, createdAt, action, verified; translations are version-bound, original content unchanged. GET `/admin/finance?from=<epoch-ms>&to=<epoch-ms>`: admin only, test order/journal aggregates grouped by currency, no profit, tax, MRR or statutory accounting claim.

POST `/integrations/import.csv` accepts UTF-8 `text/csv` with the same bearer and idempotency headers. Required headers: `source,externalId,country,city,type,transaction_type,price_minor,currency,area_m2,title,description,original_lang`; optional `version`. Quoted commas, escaped quotes and multiline text supported. Whole-file structural errors return 400; valid rows use the same per-item draft validation as JSON. No implicit formulas or URL retrieval.
