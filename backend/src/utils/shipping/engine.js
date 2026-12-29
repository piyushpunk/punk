/**
 * Shipping engine — parcel math, volumetric weight, pricing buffer, internal
 * cost breakdown and quote validation. All money is INR unless a comment says
 * otherwise. Customer responses never include courier cost or internal costs.
 */
import { ApiError } from "../ApiError.js";
import { ShippingConfig } from "../../models/shippingConfig.model.js";
import { ShippingCountry } from "../../models/shippingCountry.model.js";
import { ShippingQuote } from "../../models/shippingQuote.model.js";
import { DEFAULT_COUNTRIES, FX_TO_INR } from "./defaults.js";
import { PROVIDER_KEYS, providerLabel, quoteProvider } from "./providers.js";

const num = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
export const roundInr = (v) => Math.ceil(Math.max(0, num(v)));

// ─── Config & country store ─────────────────────────────────────────────────
export async function getConfig() {
  let cfg = await ShippingConfig.findOne({ key: "default" });
  if (!cfg) {
    try {
      cfg = await ShippingConfig.create({ key: "default" });
    } catch (err) {
      if (err?.code === 11000) cfg = await ShippingConfig.findOne({ key: "default" });
      else throw err;
    }
  }
  return cfg;
}

export async function seedCountriesIfEmpty() {
  const count = await ShippingCountry.estimatedDocumentCount();
  if (count > 0) return;
  try {
    await ShippingCountry.insertMany(DEFAULT_COUNTRIES, { ordered: false });
  } catch (err) {
    // concurrent seed — ignore duplicate-key noise
    if (err?.code !== 11000 && !String(err?.message || "").includes("E11000")) throw err;
  }
}

export async function findCountry(code) {
  const cc = String(code || "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return null;
  return ShippingCountry.findOne({ code: cc });
}

export async function listCountries({ enabledOnly = false } = {}) {
  const filter = enabledOnly ? { enabled: true } : {};
  return ShippingCountry.find(filter).sort({ zone: 1, name: 1 });
}

/** Effective fallback rates for a country + postal code (longest prefix wins). */
export function effectiveFallbackRates(country, postalCode = "") {
  const zip = String(postalCode || "").trim().toUpperCase();
  let best = null;
  for (const rule of country.postalOverrides || []) {
    const prefix = String(rule.prefix || "").trim().toUpperCase();
    if (!prefix || !zip.startsWith(prefix)) continue;
    if (!best || prefix.length > String(best.prefix).length) best = rule;
  }
  return {
    economyInr: num(best?.economyInr ?? country.fallbackEconomyInr),
    expressInr: num(best?.expressInr ?? country.fallbackExpressInr),
    etaEconomyMin: num(best?.etaEconomyMin ?? country.fallbackEtaEconomyMin),
    etaEconomyMax: num(best?.etaEconomyMax ?? country.fallbackEtaEconomyMax),
    etaExpressMin: num(best?.etaExpressMin ?? country.fallbackEtaExpressMin),
    etaExpressMax: num(best?.etaExpressMax ?? country.fallbackEtaExpressMax),
    postalRule: best?.prefix || null,
  };
}

// ─── Parcel math ────────────────────────────────────────────────────────────
/**
 * items: [{ quantity, weightGrams?, costPrice? }] resolved from live products.
 * Total weight is the sum of per-item weights; parcels split at the configured
 * max weight per parcel.
 */
export function computeParcel(items, cfg) {
  const defaultWeight = num(cfg.parcel.defaultWeightGrams, 500);
  let totalItems = 0;
  let actualWeightGrams = 0;
  for (const it of items) {
    const qty = Math.max(0, num(it.quantity));
    totalItems += qty;
    actualWeightGrams += qty * (num(it.weightGrams) > 0 ? num(it.weightGrams) : defaultWeight);
  }
  const maxPerParcel = Math.max(1, num(cfg.parcel.maxWeightPerParcelGrams, 5000));
  const parcels = Math.max(1, Math.ceil(actualWeightGrams / maxPerParcel));
  return {
    totalItems,
    actualWeightGrams,
    parcels,
    lengthCm: num(cfg.parcel.lengthCm, 25),
    widthCm: num(cfg.parcel.widthCm, 20),
    heightCm: num(cfg.parcel.heightCm, 5),
  };
}

/** Volumetric weight in grams = (L × W × H) / divisor (kg) × 1000. */
export function volumetricWeightGrams(dims, divisor) {
  const d = Math.max(1, num(divisor, 5000));
  return ((num(dims.lengthCm) * num(dims.widthCm) * num(dims.heightCm)) / d) * 1000;
}

/** Billable weight uses the higher of actual and volumetric weight. */
export function billableWeightGrams(actualGrams, volGrams) {
  return Math.max(num(actualGrams), num(volGrams));
}

// ─── Pricing ────────────────────────────────────────────────────────────────
export function fxToInr(amount, currency, cfg) {
  const code = String(currency || "INR").toUpperCase();
  const rate = FX_TO_INR[code] ?? 1;
  const buffer = 1 + num(cfg.pricing.currencyConversionBufferPercent) / 100;
  return num(amount) * rate * buffer;
}

/** Customer shipping charge for one courier cost: cost + markup + buffer, floored. */
export function customerChargeFor(courierCostInr, cfg, country) {
  const cost = num(courierCostInr);
  if (cost <= 0) return 0;
  const markup = num(cfg.pricing.markupPercent) + num(country?.markupPercent);
  const raw = cost * (1 + markup / 100) + num(cfg.pricing.fixedBufferInr);
  return Math.max(roundInr(cfg.pricing.minShippingChargeInr), Math.ceil(raw));
}

/**
 * Internal cost breakdown — ADMIN ONLY. Never send this to a customer.
 */
export function computeInternalCost({ items, subtotal, discount, shippingCharge, courierCostInr, parcels, cfg }) {
  const p = cfg.pricing;
  let productionCostInr = 0;
  for (const it of items) {
    const unitCost = num(it.costPrice) > 0 ? num(it.costPrice) : num(p.defaultProductionCostInr);
    productionCostInr += Math.max(0, num(it.quantity)) * unitCost;
  }
  const packagingCostInr = num(p.packagingCostInr) * Math.max(1, num(parcels, 1));
  const shippingGstInr = Math.round(num(courierCostInr) * (num(p.shippingGstPercent) / 100));
  const taxable = Math.max(0, num(subtotal) - num(discount)) + num(shippingCharge);
  const gatewayFeeInr = Math.round(taxable * (num(p.paymentGatewayFeePercent) / 100));
  const otherCostInr = 0;
  const totalCostInr = productionCostInr + packagingCostInr + num(courierCostInr) + shippingGstInr + gatewayFeeInr + otherCostInr;
  return {
    productionCostInr,
    packagingCostInr,
    courierCostInr: Math.round(num(courierCostInr)),
    shippingGstInr,
    gatewayFeeInr,
    otherCostInr,
    totalCostInr: Math.round(totalCostInr),
    contributionMarginInr: Math.round(taxable - totalCostInr),
  };
}

// ─── Rate options ───────────────────────────────────────────────────────────
/**
 * Returns { options (internal, includes courierCostInr), warnings }.
 * Live provider quotes are used when enabled + configured; the admin fallback
 * rate is added for any tier without a live quote.
 */
export async function computeRateOptions({ country, destination, parcel, items, declaredValueInr, cfg, skipLive = false }) {
  const warnings = [];
  const rates = effectiveFallbackRates(country, destination.postalCode);
  const options = [];
  const liveTiers = new Set();

  if (!skipLive) {
    for (const key of PROVIDER_KEYS) {
      if (!cfg.providers?.[key]?.enabled) continue;
      // eslint-disable-next-line no-await-in-loop
      try {
        const divisor = cfg.volumetricDivisors?.[key] ?? cfg.volumetricDivisors?.fallback ?? 5000;
        const vol = volumetricWeightGrams(parcel, divisor);
        const billable = billableWeightGrams(parcel.actualWeightGrams, vol);
        // eslint-disable-next-line no-await-in-loop
        const raw = await quoteProvider(key, {
          origin: cfg.origin,
          destination,
          dims: parcel,
          actualWeightGrams: parcel.actualWeightGrams,
          volumetricGrams: vol,
          billableGrams: billable,
          declaredValueInr,
        });
        for (const r of raw) {
          const costInr = fxToInr(r.cost, r.currency, cfg) * parcel.parcels;
          if (!(costInr > 0)) continue;
          const charge = customerChargeFor(costInr, cfg, country);
          liveTiers.add(r.tier);
          options.push({
            serviceCode: `${key}:${r.serviceCode}`,
            carrier: providerLabel(key),
            serviceName: r.serviceName,
            tier: r.tier === "express" ? "express" : "economy",
            courierCostInr: Math.ceil(costInr),
            customerChargeInr: charge,
            etaMinDays: r.etaMinDays ?? null,
            etaMaxDays: r.etaMaxDays ?? null,
            source: "live",
            trackingSupported: Boolean(r.trackingSupported),
          });
        }
      } catch (err) {
        warnings.push(`${providerLabel(key)} live quote unavailable — fallback rate used.`);
        // eslint-disable-next-line no-console
        console.error(`shipping: ${key} live quote failed:`, err.message);
      }
    }
  }

  const addFallback = (tier) => {
    const baseRates = tier === "economy" ? rates.economyInr : rates.expressInr;
    const costInr = baseRates * parcel.parcels;
    if (costInr < 0) return;
    options.push({
      serviceCode: `fallback:${tier}`,
      carrier: tier === "economy" ? "PWIET Standard" : "PWIET Express",
      serviceName:
        tier === "economy"
          ? "Economy international (standard rate)"
          : "Express international (standard rate)",
      tier,
      courierCostInr: Math.ceil(costInr),
      customerChargeInr: customerChargeFor(costInr, cfg, country),
      etaMinDays: tier === "economy" ? rates.etaEconomyMin : rates.etaExpressMin,
      etaMaxDays: tier === "economy" ? rates.etaEconomyMax : rates.etaExpressMax,
      source: "fallback",
      trackingSupported: true,
    });
  };

  if (!liveTiers.has("economy")) addFallback("economy");
  if (!liveTiers.has("express")) addFallback("express");
  if (!options.length) throw new ApiError(400, "Shipping is not available to this country yet.");

  // cheapest first within each tier: economy before express
  options.sort((a, b) => (a.tier === b.tier ? a.customerChargeInr - b.customerChargeInr : a.tier === "economy" ? -1 : 1));
  return { options, warnings };
}

/** Customer-safe view of a quote option (no courier cost). */
export const publicOption = (o) => ({
  serviceCode: o.serviceCode,
  carrier: o.carrier,
  serviceName: o.serviceName,
  tier: o.tier,
  priceInr: o.customerChargeInr,
  etaMinDays: o.etaMinDays,
  etaMaxDays: o.etaMaxDays,
  source: o.source,
  trackingSupported: o.trackingSupported,
});

export const publicQuote = (quote, cfg = null) => ({
  quoteId: quote._id,
  destination: quote.destination,
  parcel: {
    totalItems: quote.parcel.totalItems,
    actualWeightGrams: quote.parcel.actualWeightGrams,
    parcels: quote.parcel.parcels,
  },
  options: quote.options.map(publicOption),
  warnings: quote.warnings || [],
  pricing: cfg
    ? {
        taxPercent: num(cfg.pricing?.taxPercent),
        freeShippingThresholdInr: num(cfg.pricing?.freeShippingThresholdInr),
      }
    : { taxPercent: 0, freeShippingThresholdInr: 0 },
  expiresAt: quote.expiresAt,
});

// ─── Quote lifecycle ────────────────────────────────────────────────────────
export async function createQuote({ userId, address, items, subtotal, cfg }) {
  await seedCountriesIfEmpty();
  const country = await findCountry(address.countryCode || "IN");
  if (!country) throw new ApiError(400, "We do not ship to this country yet.");
  if (!country.enabled) throw new ApiError(400, `Shipping to ${country.name} is temporarily disabled.`);

  const parcel = computeParcel(items, cfg);
  const destination = {
    countryCode: country.code,
    country: country.name,
    state: address.state || "",
    city: address.city || "",
    postalCode: String(address.pincode || "").trim(),
  };
  const { options, warnings } = await computeRateOptions({
    country,
    destination,
    parcel,
    items,
    declaredValueInr: Math.max(0, num(subtotal)),
    cfg,
  });
  if (!options.length) throw new ApiError(400, "No shipping service is available for this destination.");

  const ttlMinutes = Math.min(120, Math.max(1, num(cfg.quoteTtlMinutes, 15)));
  const quote = await ShippingQuote.create({
    user: userId,
    destination,
    parcel: {
      totalItems: parcel.totalItems,
      actualWeightGrams: parcel.actualWeightGrams,
      parcels: parcel.parcels,
      lengthCm: parcel.lengthCm,
      widthCm: parcel.widthCm,
      heightCm: parcel.heightCm,
    },
    options,
    warnings,
    expiresAt: new Date(Date.now() + ttlMinutes * 60000),
  });
  // Store only the id — never trust a client-supplied price.
  return quote;
}

/**
 * Checkout check: the quote must belong to the user, be unexpired, match the
 * address and the current cart weight, and contain the chosen service.
 */
export async function resolveQuoteForCheckout({ quoteId, serviceCode, userId, address, items, cfg }) {
  const quote = await ShippingQuote.findById(quoteId);
  if (!quote) throw new ApiError(400, "Shipping quote not found. Refresh shipping rates and try again.");
  if (quote.user.toString() !== String(userId)) throw new ApiError(403, "This shipping quote belongs to another user.");
  if (quote.expiresAt.getTime() <= Date.now()) throw new ApiError(400, "Shipping quote expired. Refresh shipping rates and try again.");

  const countryCode = String(address.countryCode || "IN").toUpperCase();
  if (quote.destination.countryCode !== countryCode) {
    throw new ApiError(400, "Delivery country changed. Refresh shipping rates and try again.");
  }
  if (String(address.pincode || "").trim() !== quote.destination.postalCode) {
    throw new ApiError(400, "Delivery postal code changed. Refresh shipping rates and try again.");
  }
  const parcel = computeParcel(items, cfg);
  if (parcel.actualWeightGrams !== quote.parcel.actualWeightGrams || parcel.totalItems !== quote.parcel.totalItems) {
    throw new ApiError(400, "Your cart changed. Refresh shipping rates and try again.");
  }
  const option = quote.options.find((o) => o.serviceCode === serviceCode);
  if (!option) throw new ApiError(400, "Selected shipping service is not available. Refresh shipping rates and try again.");
  return { quote, option, parcel };
}

/** Server-side fallback when a checkout arrives without a quote. */
export async function fallbackShippingForCheckout({ address, items, subtotal, cfg, preferredTier = "economy" }) {
  await seedCountriesIfEmpty();
  const country = await findCountry(address.countryCode || "IN");
  if (!country) throw new ApiError(400, "We do not ship to this country yet.");
  if (!country.enabled) throw new ApiError(400, `Shipping to ${country.name} is temporarily disabled.`);
  const parcel = computeParcel(items, cfg);
  // Existing clients send no quote: do not block checkout on a live API call.
  const { options } = await computeRateOptions({
    country,
    destination: { countryCode: country.code, country: country.name, state: address.state || "", city: address.city || "", postalCode: address.pincode || "" },
    parcel,
    items,
    declaredValueInr: Math.max(0, num(subtotal)),
    cfg,
    skipLive: true,
  });
  const option = options.find((o) => o.tier === preferredTier) || options[0];
  return { option, parcel, country };
}
