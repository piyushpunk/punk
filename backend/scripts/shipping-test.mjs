/**
 * Shipping engine test — no database needed.
 * 1) Fallback-rate calculation for the five required destinations.
 * 2) Volumetric vs actual weight rules.
 * 3) Internal cost/margin math.
 * 4) Live adapters (Shiprocket X, DHL, UPS) against MOCK HTTP responses.
 *    No real credentials are used here; mock data is clearly labeled.
 */
import assert from "node:assert/strict";
import {
  computeParcel,
  volumetricWeightGrams,
  billableWeightGrams,
  customerChargeFor,
  computeInternalCost,
  computeRateOptions,
} from "../src/utils/shipping/engine.js";
import { DEFAULT_CONFIG, FX_TO_INR } from "../src/utils/shipping/defaults.js";

const cfg = structuredClone(DEFAULT_CONFIG);
const dests = [
  ["US", "United States", "Washington", "Marysville", "98270", 1900, 4800],
  ["GB", "United Kingdom", "England", "London", "SW1A 1AA", 1600, 3900],
  ["CA", "Canada", "Ontario", "Toronto", "M5V 3L9", 1900, 4900],
  ["AU", "Australia", "NSW", "Sydney", "2000", 1900, 4600],
  ["DE", "Germany", "Berlin", "Berlin", "10115", 1650, 3900],
];

// 1. Parcel + volumetric math
const parcel = computeParcel([{ quantity: 1, weightGrams: null }], cfg);
assert.equal(parcel.actualWeightGrams, 500, "one shirt = 500 g default");
assert.equal(parcel.parcels, 1);
assert.equal(volumetricWeightGrams(parcel, 5000), 500, "25×20×5 / 5000 = 0.5 kg");
assert.equal(billableWeightGrams(parcel.actualWeightGrams, 250), 500, "higher of actual & volumetric");
assert.equal(volumetricWeightGrams(parcel, 6000), 416.6666666666667, "divisor is per courier");
const twoShirts = computeParcel([{ quantity: 2, weightGrams: null }], cfg);
assert.equal(twoShirts.actualWeightGrams, 1000, "multi-shirt weight scales");

// 2. Fallback rates for the five required destinations
console.log("\nFallback rates (INR per parcel, from seeded defaults — NOT live quotes):");
for (const [code, name, state, city, postal, eco, exp] of dests) {
  const country = { code, name, envelope: 0, fallbackEconomyInr: eco, fallbackExpressInr: exp, fallbackEtaEconomyMin: 6, fallbackEtaEconomyMax: 12, fallbackEtaExpressMin: 3, fallbackEtaExpressMax: 5, markupPercent: null, postalOverrides: [] };
  const { options, warnings } = await computeRateOptions({
    country,
    destination: { countryCode: code, country: name, state, city, postalCode: postal },
    parcel,
    items: [{ quantity: 1, costPrice: 450 }],
    declaredValueInr: 1499,
    cfg,
    skipLive: true,
  });
  assert.equal(options.length, 2, `${code}: economy + express`);
  assert.ok(options.every((o) => o.source === "fallback"), "labeled as fallback");
  console.log(
    `  ${name} (${postal}): economy ₹${options[0].customerChargeInr} (${options[0].etaMinDays}-${options[0].etaMaxDays} days), ` +
      `express ₹${options[1].customerChargeInr} (${options[1].etaMinDays}-${options[1].etaMaxDays} days)`
  );
}

// 3. Pricing buffer + internal cost (admin only)
assert.equal(customerChargeFor(1900, cfg, { markupPercent: null }), Math.ceil(1900 * 1.18 + 100), "18% markup + ₹100 buffer");
assert.equal(customerChargeFor(1900, cfg, { markupPercent: 10 }), Math.ceil(1900 * 1.28 + 100), "country markup adds");
assert.equal(customerChargeFor(0, cfg, {}), 0, "zero cost stays zero");
const c = computeInternalCost({ items: [{ quantity: 2, costPrice: 450 }], subtotal: 2998, discount: 0, shippingCharge: 2342, courierCostInr: 1900, parcels: 1, cfg });
assert.equal(c.productionCostInr, 900);
assert.equal(c.packagingCostInr, 25);
assert.equal(c.shippingGstInr, 342);
assert.equal(c.gatewayFeeInr, Math.round((2998 + 2342) * 0.0236));
assert.ok(c.contributionMarginInr < (2998 + 2342), "margin is revenue minus cost");

// 4. Live adapters against MOCK HTTP responses (no real credentials)
const realFetch = globalThis.fetch;
const jsonRes = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });
let calls = [];
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  calls.push({ url: u, body: opts.body });
  if (u.includes("/auth/login")) return jsonRes({ token: "mock-token" });
  if (u.includes("shiprocket-x/rates")) {
    return jsonRes({ data: [{ courier_name: "Shiprocket Surface", rate: 1500, etd: "8 days" }, { courier_name: "Shiprocket Express", rate: 3000, etd: "4 days" }] });
  }
  if (u.includes("mydhlapi/rates")) {
    return jsonRes({ products: [{ productCode: "P", productName: "EXPRESS WORLDWIDE", totalPrice: [{ price: 40, priceCurrency: "USD" }], deliveryCapability: { estimatedDeliveryDateAndTime: new Date(Date.now() + 4 * 86400000).toISOString() } }] });
  }
  if (u.includes("/security/v1/oauth/token")) return jsonRes({ access_token: "ups-token" });
  if (u.includes("/api/rating/")) {
    const reqCode = JSON.parse(opts.body)?.RateRequest?.Shipment?.Service?.Code || "07";
    return jsonRes({ RateResponse: { RatedShipment: { Service: { Code: reqCode }, TotalCharges: { CurrencyCode: "USD", MonetaryValue: "32.50" }, TimeInTransit: { ServiceSummary: { EstimatedArrival: { BusinessDaysInTransit: "4" } } } } } });
  }
  throw new Error("unexpected fetch " + u);
};

process.env.SHIPROCKET_API_EMAIL = "mock@example.com";
process.env.SHIPROCKET_API_PASSWORD = "mock";
process.env.DHL_API_KEY = "k";
process.env.DHL_API_SECRET = "s";
process.env.DHL_ACCOUNT_NUMBER = "123";
process.env.UPS_CLIENT_ID = "id";
process.env.UPS_CLIENT_SECRET = "sec";
process.env.UPS_ACCOUNT_NUMBER = "999";

const liveCfg = structuredClone(DEFAULT_CONFIG);
liveCfg.providers = { shiprocket: { enabled: true }, dhl: { enabled: true }, ups: { enabled: true }, indiapost: { enabled: false } };
const us = { code: "US", name: "United States", fallbackEconomyInr: 1900, fallbackExpressInr: 4800, fallbackEtaEconomyMin: 8, fallbackEtaEconomyMax: 13, fallbackEtaExpressMin: 4, fallbackEtaExpressMax: 6, markupPercent: null, postalOverrides: [] };
const live = await computeRateOptions({
  country: us,
  destination: { countryCode: "US", country: "United States", state: "Washington", city: "Marysville", postalCode: "98270" },
  parcel,
  items: [{ quantity: 1 }],
  declaredValueInr: 1499,
  cfg: liveCfg,
});
globalThis.fetch = realFetch;

const liveOpts = live.options.filter((o) => o.source === "live");
assert.ok(liveOpts.some((o) => o.carrier === "Shiprocket X" && o.tier === "economy"), "shiprocket economy");
assert.ok(liveOpts.some((o) => o.carrier === "DHL Express" && o.tier === "express"), "dhl express");
assert.ok(liveOpts.some((o) => o.carrier === "UPS" && o.tier === "express" && o.serviceName === "UPS Worldwide Express"), "ups express");
assert.ok(liveOpts.some((o) => o.carrier === "UPS" && o.tier === "economy" && o.serviceName === "UPS Worldwide Expedited"), "ups economy");
const dhl = liveOpts.find((o) => o.carrier === "DHL Express");
assert.equal(dhl.courierCostInr, Math.ceil(40 * FX_TO_INR.USD * (1 + cfg.pricing.currencyConversionBufferPercent / 100)), "USD→INR with conversion buffer");
console.log("\nMock live quotes (clearly mock HTTP, no real carrier call):");
for (const o of live.options) console.log(`  ${o.carrier} · ${o.serviceName} · ${o.tier} · cost ₹${o.courierCostInr} → customer ₹${o.customerChargeInr} · ${o.source}`);
// 1 shiprocket login + 1 rates, 1 dhl, 1 ups oauth + 2 ups rating calls (services 07, 11)
assert.equal(calls.length, 6, "expected live provider HTTP calls");
console.log("\nAll shipping engine tests passed.");
