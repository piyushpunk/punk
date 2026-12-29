import mongoose from "mongoose";
import { DEFAULT_CONFIG } from "../utils/shipping/defaults.js";

/**
 * ShippingConfig — singleton document (key: "default") holding the origin
 * PIN, parcel defaults, volumetric divisors, pricing buffers and provider
 * on/off switches. Provider API secrets live ONLY in Render env vars.
 */
const shippingConfigSchema = new mongoose.Schema(
  {
    key: { type: String, default: "default", unique: true, index: true },
    origin: {
      pincode: { type: String, default: DEFAULT_CONFIG.origin.pincode, trim: true },
      city: { type: String, default: DEFAULT_CONFIG.origin.city, trim: true },
      state: { type: String, default: DEFAULT_CONFIG.origin.state, trim: true },
      country: { type: String, default: DEFAULT_CONFIG.origin.country, trim: true },
      countryCode: { type: String, default: DEFAULT_CONFIG.origin.countryCode, uppercase: true, trim: true },
    },
    parcel: {
      defaultWeightGrams: { type: Number, default: DEFAULT_CONFIG.parcel.defaultWeightGrams, min: 1 },
      maxWeightPerParcelGrams: { type: Number, default: DEFAULT_CONFIG.parcel.maxWeightPerParcelGrams, min: 1 },
      lengthCm: { type: Number, default: DEFAULT_CONFIG.parcel.lengthCm, min: 1 },
      widthCm: { type: Number, default: DEFAULT_CONFIG.parcel.widthCm, min: 1 },
      heightCm: { type: Number, default: DEFAULT_CONFIG.parcel.heightCm, min: 1 },
    },
    volumetricDivisors: {
      shiprocket: { type: Number, default: DEFAULT_CONFIG.volumetricDivisors.shiprocket, min: 1 },
      dhl: { type: Number, default: DEFAULT_CONFIG.volumetricDivisors.dhl, min: 1 },
      ups: { type: Number, default: DEFAULT_CONFIG.volumetricDivisors.ups, min: 1 },
      indiapost: { type: Number, default: DEFAULT_CONFIG.volumetricDivisors.indiapost, min: 1 },
      fallback: { type: Number, default: DEFAULT_CONFIG.volumetricDivisors.fallback, min: 1 },
    },
    pricing: {
      markupPercent: { type: Number, default: DEFAULT_CONFIG.pricing.markupPercent, min: 0 },
      fixedBufferInr: { type: Number, default: DEFAULT_CONFIG.pricing.fixedBufferInr, min: 0 },
      minShippingChargeInr: { type: Number, default: DEFAULT_CONFIG.pricing.minShippingChargeInr, min: 0 },
      freeShippingThresholdInr: { type: Number, default: DEFAULT_CONFIG.pricing.freeShippingThresholdInr, min: 0 },
      currencyConversionBufferPercent: { type: Number, default: DEFAULT_CONFIG.pricing.currencyConversionBufferPercent, min: 0 },
      packagingCostInr: { type: Number, default: DEFAULT_CONFIG.pricing.packagingCostInr, min: 0 },
      shippingGstPercent: { type: Number, default: DEFAULT_CONFIG.pricing.shippingGstPercent, min: 0 },
      paymentGatewayFeePercent: { type: Number, default: DEFAULT_CONFIG.pricing.paymentGatewayFeePercent, min: 0 },
      defaultProductionCostInr: { type: Number, default: DEFAULT_CONFIG.pricing.defaultProductionCostInr, min: 0 },
      taxPercent: { type: Number, default: DEFAULT_CONFIG.pricing.taxPercent, min: 0 },
    },
    providers: {
      shiprocket: { enabled: { type: Boolean, default: true } },
      dhl: { enabled: { type: Boolean, default: false } },
      ups: { enabled: { type: Boolean, default: false } },
      indiapost: { enabled: { type: Boolean, default: false } },
    },
    quoteTtlMinutes: { type: Number, default: DEFAULT_CONFIG.quoteTtlMinutes, min: 1, max: 120 },
  },
  { timestamps: true, minimize: false }
);

export const ShippingConfig = mongoose.model("ShippingConfig", shippingConfigSchema);
