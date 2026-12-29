# International Shipping Integration & Pricing System

## 1. Goal

Give customers in every destination country a clear, server-calculated shipping price at checkout, and protect PWIET/AKUMA margin: the customer shipping charge always covers the expected courier cost plus a configurable buffer.

## 2. Provider evaluation (as of this build)

| Provider | API | Status in this repo | Account / verification needed |
|---|---|---|---|
| **Shiprocket X** | `https://apiv2.shiprocket.in/v1/external` — `POST /auth/login` (email + password → bearer token), then the X rate endpoint. The rate path is configurable with `SHIPROCKET_X_RATES_PATH` (default `shiprocket-x/rates`). **Verify this path in the current Shiprocket API docs for your account before enabling.** | Adapter written. Live only when `SHIPROCKET_API_EMAIL` + `SHIPROCKET_API_PASSWORD` (or `SHIPROCKET_API_TOKEN`) are set on Render. | Active Shiprocket account with X / international enabled and international pickup enabled. |
| **DHL Express** | MyDHL API: `POST {DHL_API_BASE}/rates` (default `https://express.api.dhl.com/mydhlapi`), HTTP Basic auth with API key + secret. | Adapter written. Live only with `DHL_API_KEY`, `DHL_API_SECRET`, `DHL_ACCOUNT_NUMBER`. | DHL developer portal app + a DHL shipper account number. |
| **UPS** | OAuth 2.0 client credentials at `/security/v1/oauth/token`, then `POST /api/rating/{version}/Rate` (default `v2403`). | Adapter written. Live only with `UPS_CLIENT_ID`, `UPS_CLIENT_SECRET`, `UPS_ACCOUNT_NUMBER`. | UPS developer app with Rating scope + UPS shipper account. |
| **India Post International** | No public self-service international rate API found. Customer-facing postage tables are not an API. | Fallback-rate provider only (no live calls). | A business/partner agreement would be needed; not implemented. |

Notes:
- No courier price is hardcoded as a live quote. When live credentials are absent or a live call fails, the admin-set **fallback rate** is used and is labelled "Standard rate" at checkout and `source: "fallback"` in the order.
- Web research was unavailable during this build; confirm each provider's current endpoint/field names in its official developer portal before turning on live credentials.
- Exact response shapes are validated strictly (positive numeric rate + service name). Invalid payloads are rejected and fall back safely.

### Environment variables (set in Render only)

```
SHIPROCKET_API_EMAIL            (or SHIPROCKET_API_TOKEN)
SHIPROCKET_API_PASSWORD
SHIPROCKET_API_BASE             optional, default https://apiv2.shiprocket.in/v1/external
SHIPROCKET_X_RATES_PATH         optional, default shiprocket-x/rates — verify in docs

DHL_API_KEY
DHL_API_SECRET
DHL_ACCOUNT_NUMBER
DHL_API_BASE                    optional, default https://express.api.dhl.com/mydhlapi
DHL_PRODUCT_CODES               optional, default P,N,T,U

UPS_CLIENT_ID
UPS_CLIENT_SECRET
UPS_ACCOUNT_NUMBER
UPS_API_BASE                    optional, default https://onlinetools.ups.com
UPS_API_VERSION                 optional, default v2403
UPS_SERVICE_CODES               optional, default 07,11
```

No shipping credential is ever sent to the frontend.

## 3. Architecture

### Data
- `ShippingConfig` (singleton): origin PIN/city, default parcel (500 g, 25 × 20 × 5 cm), per-courier volumetric divisors, pricing buffers, provider on/off switches, quote TTL.
- `ShippingCountry`: one row per country — zone, enabled flag, fallback economy/express rates (INR per parcel), delivery-day estimates, optional markup override, optional postal-prefix overrides.
- `ShippingQuote`: server-side record of the rates shown to a customer (destination, parcel, options with internal courier cost, expiry with MongoDB TTL index).
- `Order`: now stores `shippingAddress.country/countryCode`, `taxInr`, `selectedShipping` (carrier, service, quote, customer charge, ETA, source), and `shippingInternal` (production, packaging, courier, shipping GST, gateway fee, total cost, margin, actual courier cost). Internal fields are stripped from every customer response.
- `Product`: optional `weightGrams` and `costPrice` (cost is stripped from public catalog responses).

### Calculation (server only)
1. Cart lines are reloaded from the database: weight = Σ quantity × (`product.weightGrams` or config default 500 g); parcels split at the configured max weight per parcel.
2. Volumetric weight = (L × W × H) ÷ courier divisor; billable = higher of actual and volumetric.
3. Live provider quotes are requested when enabled + configured. Each result is converted to INR with a currency buffer and multiplied by parcel count.
4. Customer charge = ceil(courier cost × (1 + global markup + country markup) + fixed buffer), floored at the minimum charge. Free above the optional threshold (0 = off by default) and always ₹0 for domestic India (rate 0).
5. A quote is saved for 15 minutes (configurable).

### Checkout safety
- `POST /shipping/rates { addressId }` returns a `quoteId` and customer-safe options only.
- `POST /orders/checkout { addressId, couponCode, shippingQuoteId, shippingServiceCode }` re-validates: quote owner, expiry, country, postal code, cart weight/item count, and that the service exists in the stored quote. The price comes from the stored quote, never from the request.
- If no quote is sent (old clients), checkout recalculates the fallback rate server-side.
- Orders created before this change still load normally (new fields are optional).

### API
| Method + Path | Access | Purpose |
|---|---|---|
| `GET /api/v1/shipping/countries` | signed-in | Enabled destination countries + customs note |
| `POST /api/v1/shipping/rates` | signed-in | Create quote for the cart + an address |
| `GET /api/v1/shipping/admin/overview` | admin | Config, countries, zones, provider status |
| `PATCH /api/v1/shipping/admin/config` | admin | Origin, parcel, divisors, pricing, providers |
| `POST /api/v1/shipping/admin/countries` | admin | Add destination country |
| `PATCH /api/v1/shipping/admin/countries/:id` | admin | Edit fallback rates, ETA, enable/disable, postal rules |
| `DELETE /api/v1/shipping/admin/countries/:id` | admin | Remove destination |
| `GET /api/v1/shipping/admin/orders` | admin | Estimated vs actual courier cost, margin per order |
| `PATCH /api/v1/shipping/admin/orders/:id/actual-cost` | admin | Record actual courier invoice |

## 4. Implementation stages

- **Stage 1 — Configuration & admin controls: done.** `/admin/shipping` page, config + country models and APIs.
- **Stage 2 — Live rate API: done for Shiprocket X, DHL, UPS adapters (configurable, validated, fallback on failure); India Post has no public API.**
- **Stage 3 — Checkout integration: done.** Country in address form, rate options with price/ETA, selection, totals updated, customs note, quote-based checkout.
- **Stage 4 — Tracking & cost reporting: partly done.** Order stores service, source, ETA, estimated cost, actual cost input, margin report. Automatic carrier tracking fetch is not implemented; admins still enter tracking number/URL on the "shipped" status. (Tracking API calls need live credentials and provider docs.)

## 5. Initial parcel defaults (editable in admin)

- Product: one oversized waffle-knit T-shirt.
- Packed weight: 500 g; dimensions 25 × 20 × 5 cm; origin Delhi 110001, India; internal currency INR.
- Volumetric divisors: Shiprocket 5000, DHL 5000, UPS 5000, India Post 6000, fallback 5000.

## 6. Test examples

`backend/scripts/shipping-test.mjs` runs without a database:

```
cd backend && node scripts/shipping-test.mjs
```

It prints fallback prices for Marysville WA 98270 (USA), UK, Canada, Australia and Germany, checks volumetric/billable weight math and internal cost math, and exercises the Shiprocket X / DHL / UPS adapters against clearly labelled MOCK HTTP responses (no real credentials or carrier calls).

## 7. Open items for the owner

1. Set `FRONTEND_URL` / `CORS_ORIGIN` and the shipping credentials in Render, then redeploy Render so the new backend code goes live.
2. Confirm the current Shiprocket X international rate endpoint path and response fields with your account (or Shiprocket support), then set `SHIPROCKET_X_RATES_PATH` if it differs.
3. Edit the country fallback rates in `/admin/shipping` to real negotiated rates — the seeded values are conservative defaults, not live quotes.
4. Optional: add `costPrice` per product (API supports it now) and fill `defaultProductionCostInr` for accurate margin reporting.
5. Optional: automated tracking-status sync once a provider account is live.
