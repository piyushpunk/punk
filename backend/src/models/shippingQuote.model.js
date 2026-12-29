import mongoose from "mongoose";

/**
 * ShippingQuote — server-side record of the rates shown to a customer at
 * checkout. Checkout trusts only the price stored here (never a client-sent
 * price), and only while the quote has not expired.
 * MongoDB TTL index removes expired quotes automatically.
 */
const quoteOptionSchema = new mongoose.Schema(
  {
    serviceCode: { type: String, required: true },
    carrier: { type: String, required: true },
    serviceName: { type: String, required: true },
    tier: { type: String, enum: ["economy", "express"], required: true },
    courierCostInr: { type: Number, required: true, min: 0 }, // internal
    customerChargeInr: { type: Number, required: true, min: 0 },
    etaMinDays: { type: Number, min: 0, default: null },
    etaMaxDays: { type: Number, min: 0, default: null },
    source: { type: String, enum: ["live", "fallback"], required: true },
    trackingSupported: { type: Boolean, default: false },
  },
  { _id: false }
);

const shippingQuoteSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    destination: {
      countryCode: { type: String, required: true, uppercase: true },
      country: { type: String, default: "" },
      state: { type: String, default: "" },
      city: { type: String, default: "" },
      postalCode: { type: String, default: "" },
    },
    parcel: {
      totalItems: { type: Number, default: 0 },
      actualWeightGrams: { type: Number, default: 0 },
      parcels: { type: Number, default: 1 },
      lengthCm: { type: Number, default: 0 },
      widthCm: { type: Number, default: 0 },
      heightCm: { type: Number, default: 0 },
    },
    options: { type: [quoteOptionSchema], default: [] },
    warnings: { type: [String], default: [] },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true }
);

export const ShippingQuote = mongoose.model("ShippingQuote", shippingQuoteSchema);
