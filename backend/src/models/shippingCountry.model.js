import mongoose from "mongoose";

/**
 * ShippingCountry — one row per destination country with its shipping zone,
 * enable/disable flag, editable fallback rates (INR per parcel), delivery-day
 * estimates, optional country markup override and optional postal-prefix
 * overrides (e.g. US ZIP starting "98" → Washington state rate).
 */
const postalOverrideSchema = new mongoose.Schema(
  {
    prefix: { type: String, required: true, trim: true },
    economyInr: { type: Number, min: 0, default: null },
    expressInr: { type: Number, min: 0, default: null },
    etaEconomyMin: { type: Number, min: 0, default: null },
    etaEconomyMax: { type: Number, min: 0, default: null },
    etaExpressMin: { type: Number, min: 0, default: null },
    etaExpressMax: { type: Number, min: 0, default: null },
  },
  { _id: true }
);

const shippingCountrySchema = new mongoose.Schema(
  {
    code: { type: String, required: true, uppercase: true, trim: true, unique: true, index: true },
    name: { type: String, required: true, trim: true },
    zone: { type: String, required: true, trim: true, index: true },
    enabled: { type: Boolean, default: true, index: true },
    fallbackEconomyInr: { type: Number, min: 0, default: 0 },
    fallbackExpressInr: { type: Number, min: 0, default: 0 },
    fallbackEtaEconomyMin: { type: Number, min: 0, default: 6 },
    fallbackEtaEconomyMax: { type: Number, min: 0, default: 12 },
    fallbackEtaExpressMin: { type: Number, min: 0, default: 3 },
    fallbackEtaExpressMax: { type: Number, min: 0, default: 5 },
    markupPercent: { type: Number, min: 0, default: null },
    postalOverrides: { type: [postalOverrideSchema], default: [] },
  },
  { timestamps: true }
);

export const ShippingCountry = mongoose.model("ShippingCountry", shippingCountrySchema);
