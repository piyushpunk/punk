/**
 * Shipping provider adapters — live rate quotes.
 *
 * ALL credentials come from Render environment variables and never leave the
 * server. Each adapter returns normalized options with the courier cost in the
 * currency the carrier quoted; the engine converts to INR.
 *
 * IMPORTANT: carrier endpoints and response shapes can change. Every path is
 * configurable with an env var. Responses are validated strictly: anything
 * that is not a positive numeric rate with a service name is rejected, which
 * makes the engine fall back to the admin-set zone rate (labeled "fallback").
 * A fallback rate is never shown to the customer as a live quote.
 *
 * Provider status:
 *  - Shiprocket X : login + rates API. Needs an active Shiprocket account with
 *                   X (international) enabled. SHIPROCKET_X_RATES_PATH defaults
 *                   to "shiprocket-x/rates" and MUST be checked against the
 *                   current Shiprocket API docs for your account.
 *  - DHL Express  : MyDHL API. Needs DHL developer API key/secret + a DHL
 *                   shipper account number.
 *  - UPS          : Rating API via OAuth client credentials. Needs UPS client
 *                   id/secret + a UPS shipper account number.
 *  - India Post   : No public self-service international rate API. Kept as a
 *                   fallback-rate-only provider (marked not available live).
 */

const PROVIDER_LABELS = {
  shiprocket: "Shiprocket X",
  dhl: "DHL Express",
  ups: "UPS",
  indiapost: "India Post International",
};

export const PROVIDER_KEYS = Object.keys(PROVIDER_LABELS);
export const providerLabel = (key) => PROVIDER_LABELS[key] || key;

const timeoutSignal = (ms = 8000) => AbortSignal.timeout(ms);

async function fetchJson(url, options = {}, timeoutMs = 8000) {
  const res = await fetch(url, { ...options, signal: timeoutSignal(timeoutMs) });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) {
    const detail = json?.message || json?.error?.message || text.slice(0, 120) || res.statusText;
    throw new Error(`HTTP ${res.status}: ${detail}`);
  }
  if (!json) throw new Error("Invalid JSON response");
  return json;
}

const toNumber = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const etaFromDate = (iso) => {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return Math.max(0, Math.ceil((t - Date.now()) / 86400000));
};

// ─── Shiprocket X ────────────────────────────────────────────────────────────
let srTokenCache = { token: null, at: 0 };

async function shiprocketToken() {
  if (process.env.SHIPROCKET_API_TOKEN) return process.env.SHIPROCKET_API_TOKEN;
  const email = process.env.SHIPROCKET_API_EMAIL;
  const password = process.env.SHIPROCKET_API_PASSWORD;
  if (!email || !password) return null;
  // Token is valid for ~9 days; refresh after 8 days.
  if (srTokenCache.token && Date.now() - srTokenCache.at < 8 * 86400000) return srTokenCache.token;
  const base = (process.env.SHIPROCKET_API_BASE || "https://apiv2.shiprocket.in/v1/external").replace(/\/+$/, "");
  const data = await fetchJson(`${base}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const token = data?.token;
  if (!token) throw new Error("Shiprocket login returned no token");
  srTokenCache = { token, at: Date.now() };
  return token;
}

async function shiprocketRates(ctx) {
  const token = await shiprocketToken();
  if (!token) return [];
  const base = (process.env.SHIPROCKET_API_BASE || "https://apiv2.shiprocket.in/v1/external").replace(/\/+$/, "");
  // Path is configurable: verify it in the current Shiprocket API docs.
  const path = (process.env.SHIPROCKET_X_RATES_PATH || "shiprocket-x/rates").replace(/^\/+/, "");
  const body = {
    pickup_postcode: ctx.origin.pincode,
    delivery_country: ctx.destination.countryCode,
    delivery_postcode: ctx.destination.postalCode,
    delivery_city: ctx.destination.city || undefined,
    delivery_state: ctx.destination.state || undefined,
    weight: Number((ctx.billableGrams / 1000).toFixed(3)), // kg
    length: ctx.dims.lengthCm,
    width: ctx.dims.widthCm,
    height: ctx.dims.heightCm,
    cod: 0,
    declared_value: ctx.declaredValueInr,
    is_return: 0,
  };
  const json = await fetchJson(`${base}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const rawList =
    (Array.isArray(json?.data) && json.data) ||
    json?.data?.shiprocket_x ||
    json?.data?.couriers ||
    json?.data?.available_courier_companies ||
    json?.data?.rates ||
    json?.couriers ||
    [];
  if (!Array.isArray(rawList) || rawList.length === 0) throw new Error("No courier rates in response");

  const options = [];
  for (const c of rawList) {
    const cost = toNumber(c.rate ?? c.total_charge ?? c.courier_charge ?? c.price ?? c.shipping_charge);
    const name = c.courier_name || c.courier_company || c.name || c.service_name;
    if (cost === null || cost <= 0 || !name) continue; // validate response
    const etdRaw = c.etd || c.estimated_delivery_days || c.delivery_days || "";
    const days = toNumber(String(etdRaw).replace(/[^\d.]/g, ""));
    const isExpress = /express|priority|fast/i.test(`${name} ${c.tier || ""}`);
    options.push({
      carrier: "Shiprocket X",
      serviceCode: String(c.id ?? c.courier_id ?? c.code ?? name),
      serviceName: String(name),
      tier: isExpress ? "express" : "economy",
      cost,
      currency: "INR",
      etaMinDays: days !== null ? Math.max(1, Math.round(days) - 1) : null,
      etaMaxDays: days !== null ? Math.round(days) + 1 : null,
      trackingSupported: true,
    });
  }
  if (!options.length) throw new Error("No valid rates in response");
  return options;
}

// ─── DHL Express (MyDHL API) ────────────────────────────────────────────────
async function dhlRates(ctx) {
  const key = process.env.DHL_API_KEY;
  const secret = process.env.DHL_API_SECRET;
  const account = process.env.DHL_ACCOUNT_NUMBER;
  if (!key || !secret || !account) return [];
  const base = (process.env.DHL_API_BASE || "https://express.api.dhl.com/mydhlapi").replace(/\/+$/, "");
  const codes = (process.env.DHL_PRODUCT_CODES || "P,N,T,U")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const body = {
    customerDetails: {
      shipperDetails: {
        postalCode: ctx.origin.pincode,
        cityName: ctx.origin.city,
        countryCode: ctx.origin.countryCode || "IN",
      },
      receiverDetails: {
        postalCode: ctx.destination.postalCode,
        cityName: ctx.destination.city || undefined,
        countryCode: ctx.destination.countryCode,
      },
    },
    accounts: [{ typeCode: "shipper", number: account }],
    products: codes.map((productCode) => ({ productCode, localProductCode: productCode })),
    plannedShippingDateAndTime: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 19) + " GMT+00:00",
    unitOfMeasurement: "metric",
    isCustomsDeclarable: ctx.destination.countryCode !== "IN",
    requestAllValueAddedServices: false,
    returnStandardProductsOnly: false,
    packagingTypeCode: "3BX",
    monetaryAmount: [{ typeCode: "declaredValue", value: ctx.declaredValueInr, currency: "INR" }],
  };
  const auth = Buffer.from(`${key}:${secret}`).toString("base64");
  const json = await fetchJson(`${base}/rates`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Basic ${auth}` },
    body: JSON.stringify(body),
    signal: timeoutSignal(),
  }, 9000);
  const list = Array.isArray(json?.products) ? json.products : [];
  if (!list.length) throw new Error("No DHL products in response");
  const options = [];
  for (const p of list) {
    const priceEntry = Array.isArray(p.totalPrice) ? p.totalPrice[0] : p.totalPrice;
    const cost = toNumber(priceEntry?.price ?? priceEntry?.priceValue ?? p.price);
    if (cost === null || cost <= 0) continue;
    const currency = String(priceEntry?.priceCurrency || priceEntry?.currency || "USD").toUpperCase();
    const days = etaFromDate(p.deliveryCapability?.estimatedDeliveryDateAndTime);
    const name = p.productName || p.localProductName || p.productCode;
    const isExpress = !/economy/i.test(name);
    options.push({
      carrier: "DHL Express",
      serviceCode: String(p.productCode || name),
      serviceName: String(name),
      tier: isExpress ? "express" : "economy",
      cost,
      currency,
      etaMinDays: days,
      etaMaxDays: days !== null ? days + 1 : null,
      trackingSupported: true,
    });
  }
  if (!options.length) throw new Error("No valid DHL rates in response");
  return options;
}

// ─── UPS (Rating API, OAuth 2.0 client credentials) ─────────────────────────
let upsTokenCache = { token: null, at: 0 };

async function upsToken() {
  const id = process.env.UPS_CLIENT_ID;
  const secret = process.env.UPS_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (upsTokenCache.token && Date.now() - upsTokenCache.at < 50 * 60 * 1000) return upsTokenCache.token;
  const base = (process.env.UPS_API_BASE || "https://onlinetools.ups.com").replace(/\/+$/, "");
  const auth = Buffer.from(`${id}:${secret}`).toString("base64");
  const res = await fetch(`${base}/security/v1/oauth/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    signal: timeoutSignal(),
  });
  if (!res.ok) throw new Error(`UPS OAuth HTTP ${res.status}`);
  const json = await res.json();
  if (!json?.access_token) throw new Error("UPS OAuth returned no token");
  upsTokenCache = { token: json.access_token, at: Date.now() };
  return json.access_token;
}

async function upsRates(ctx) {
  const account = process.env.UPS_ACCOUNT_NUMBER;
  if (!account) return [];
  const token = await upsToken();
  if (!token) return [];
  const base = (process.env.UPS_API_BASE || "https://onlinetools.ups.com").replace(/\/+$/, "");
  const version = process.env.UPS_API_VERSION || "v2403";
  // 07 = Worldwide Express (express), 11 = Worldwide Expedited (economy)
  const services = (process.env.UPS_SERVICE_CODES || "07,11")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const options = [];
  for (const serviceCode of services) {
    // eslint-disable-next-line no-await-in-loop
    try {
      const json = await fetchJson(
        `${base}/api/rating/${version}/Rate`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            RateRequest: {
              Request: { RequestOption: "Shoptimeintransit" },
              Shipment: {
                Shipper: {
                  ShipperNumber: account,
                  Address: { PostalCode: ctx.origin.pincode, CountryCode: ctx.origin.countryCode || "IN" },
                },
                ShipTo: {
                  Address: {
                    PostalCode: ctx.destination.postalCode,
                    CountryCode: ctx.destination.countryCode,
                    City: ctx.destination.city || undefined,
                    StateProvinceCode: ctx.destination.state || undefined,
                  },
                },
                ShipFrom: {
                  Address: { PostalCode: ctx.origin.pincode, CountryCode: ctx.origin.countryCode || "IN" },
                },
                Service: { Code: serviceCode },
                Package: {
                  PackagingType: { Code: "02" },
                  Dimensions: {
                    UnitOfMeasurement: { Code: "CM" },
                    Length: String(ctx.dims.lengthCm),
                    Width: String(ctx.dims.widthCm),
                    Height: String(ctx.dims.heightCm),
                  },
                  PackageWeight: {
                    UnitOfMeasurement: { Code: "KGS" },
                    Weight: String((ctx.billableGrams / 1000).toFixed(3)),
                  },
                },
              },
            },
          }),
        },
        9000
      );
      const rated = json?.RateResponse?.RatedShipment;
      const list = Array.isArray(rated) ? rated : rated ? [rated] : [];
      for (const r of list) {
        const cost = toNumber(r?.TotalCharges?.MonetaryValue ?? r?.TotalCharges);
        if (cost === null || cost <= 0) continue;
        const currency = String(r?.TotalCharges?.CurrencyCode || "USD").toUpperCase();
        const bizDays = toNumber(r?.TimeInTransit?.ServiceSummary?.EstimatedArrival?.BusinessDaysInTransit);
        const name = r?.Service?.Code === serviceCode ? serviceNameForUps(serviceCode) : serviceNameForUps(r?.Service?.Code || serviceCode);
        const tier = serviceCode === "11" ? "economy" : "express";
        options.push({
          carrier: "UPS",
          serviceCode: String(r?.Service?.Code || serviceCode),
          serviceName: name,
          tier,
          cost,
          currency,
          etaMinDays: bizDays !== null ? Math.max(0, Math.round(bizDays) - 1) : null,
          etaMaxDays: bizDays !== null ? Math.round(bizDays) + 1 : null,
          trackingSupported: true,
        });
      }
    } catch {
      // try the next service code; a single failed service must not kill the rest
    }
  }
  if (!options.length) throw new Error("No valid UPS rates in response");
  return options;
}

const serviceNameForUps = (code) =>
  ({ "07": "UPS Worldwide Express", "11": "UPS Worldwide Expedited", "65": "UPS Worldwide Saver" }[code] ||
  `UPS Service ${code}`);

// ─── Registry ────────────────────────────────────────────────────────────────
const ADAPTERS = {
  shiprocket: shiprocketRates,
  dhl: dhlRates,
  ups: upsRates,
  indiapost: async () => [], // no public international rating API
};

/** True when the env credentials for a live quote exist. */
export function isProviderConfigured(key) {
  switch (key) {
    case "shiprocket":
      return Boolean(
        process.env.SHIPROCKET_API_TOKEN ||
          (process.env.SHIPROCKET_API_EMAIL && process.env.SHIPROCKET_API_PASSWORD)
      );
    case "dhl":
      return Boolean(process.env.DHL_API_KEY && process.env.DHL_API_SECRET && process.env.DHL_ACCOUNT_NUMBER);
    case "ups":
      return Boolean(process.env.UPS_CLIENT_ID && process.env.UPS_CLIENT_SECRET && process.env.UPS_ACCOUNT_NUMBER);
    default:
      return false;
  }
}

/** Status list for the admin dashboard (no secrets exposed). */
export function providerStatuses(cfg) {
  return PROVIDER_KEYS.map((key) => ({
    key,
    label: providerLabel(key),
    enabled: Boolean(cfg?.providers?.[key]?.enabled),
    configured: isProviderConfigured(key),
    liveAvailable: key === "indiapost" ? false : isProviderConfigured(key),
    note:
      key === "indiapost"
        ? "No public international rating API. Uses the admin fallback rate only."
        : isProviderConfigured(key)
          ? "Live credentials found in server environment."
          : "No server credentials. Uses the admin fallback rate only.",
  }));
}

/**
 * Ask one provider for live options. Returns [] when not configured.
 * Throws when the provider is configured but the call/response failed.
 */
export async function quoteProvider(key, ctx) {
  const adapter = ADAPTERS[key];
  if (!adapter || !isProviderConfigured(key)) return [];
  return adapter(ctx);
}
