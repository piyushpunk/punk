import mongoose from "mongoose";
import { OrderStatus, LEGAL_ORDER_TRANSITIONS } from "../constants.js";

/**
 * Order — immutable snapshot lines.
 * After creation only `currentStatus` and `statusTimeline` mutate; every other
 * field (items, prices, address, totals) is frozen at checkout time.
 */
const orderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true,
    },
    name: { type: String, required: true },
    image: { type: String, default: "" },
    sku: { type: String, required: true },
    size: { type: String, required: true },
    color: { type: String, default: "" },
    quantity: { type: Number, required: true, min: 1 },
    priceAtOrder: { type: Number, required: true, min: 0 },
  },
  { _id: true }
);

const statusTimelineSchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: OrderStatus,
      required: true,
    },
    note: { type: String, default: "" },
    // populated when a status change carries shipment tracking (shipped)
    trackingNumber: { type: String, default: "" },
    trackingUrl: { type: String, default: "" },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: true }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: [(v) => v.length > 0, "Order must contain at least one item"],
    },
    shippingAddress: {
      type: {
        label: { type: String, default: "" },
        line1: { type: String, required: true },
        line2: { type: String, default: "" },
        city: { type: String, required: true },
        state: { type: String, required: true },
        pincode: { type: String, required: true },
        country: { type: String, default: "India" },
        countryCode: { type: String, default: "IN", uppercase: true },
      },
      required: true,
    },
    couponApplied: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Coupon",
      default: null,
    },
    subtotal: { type: Number, required: true, min: 0 },
    discount: { type: Number, required: true, min: 0, default: 0 },
    shippingFee: { type: Number, required: true, min: 0, default: 0 },
    taxInr: { type: Number, min: 0, default: 0 },
    total: { type: Number, required: true, min: 0 },
    // Selected shipping service + quote snapshot (customer-visible parts only;
    // courierCostInr is stripped before any customer response).
    selectedShipping: {
      type: {
        quoteId: { type: mongoose.Schema.Types.ObjectId, ref: "ShippingQuote", default: null },
        serviceCode: { type: String, default: "" },
        carrier: { type: String, default: "" },
        serviceName: { type: String, default: "" },
        tier: { type: String, enum: ["economy", "express", ""], default: "" },
        source: { type: String, enum: ["live", "fallback", ""], default: "" },
        etaMinDays: { type: Number, default: null },
        etaMaxDays: { type: Number, default: null },
        customerChargeInr: { type: Number, default: 0, min: 0 },
        courierCostInr: { type: Number, default: 0, min: 0 }, // internal estimate
        trackingSupported: { type: Boolean, default: false },
      },
      default: null,
    },
    // Internal cost breakdown + actual courier invoice — ADMIN ONLY.
    shippingInternal: {
      type: {
        estimatedCourierCostInr: { type: Number, default: 0 },
        actualCourierCostInr: { type: Number, default: null },
        productionCostInr: { type: Number, default: 0 },
        packagingCostInr: { type: Number, default: 0 },
        shippingGstInr: { type: Number, default: 0 },
        gatewayFeeInr: { type: Number, default: 0 },
        otherCostInr: { type: Number, default: 0 },
        totalCostInr: { type: Number, default: 0 },
        contributionMarginInr: { type: Number, default: 0 },
      },
      default: null,
    },
    currentStatus: {
      type: String,
      enum: OrderStatus,
      default: "pending_payment",
      index: true,
    },
    statusTimeline: {
      type: [statusTimelineSchema],
      default: [],
    },
    // Latest courier tracking (set on the "shipped" transition)
    trackingNumber: { type: String, default: "" },
    trackingUrl: { type: String, default: "" },
    // Set true after the confirmation email for this order went out —
    // makes payment-webhook vs client-verify double-fires idempotent.
    confirmationEmailSent: { type: Boolean, default: false },
    payment: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Payment",
      default: null,
    },
  },
  { timestamps: true }
);

/** Appends a timeline entry and sets currentStatus in one update. */
orderSchema.methods.recordStatus = function (status, note = "", changedBy = null, extra = {}) {
  this.currentStatus = status;
  this.statusTimeline.push({
    status,
    note,
    changedBy,
    timestamp: new Date(),
    trackingNumber: extra.trackingNumber || "",
    trackingUrl: extra.trackingUrl || "",
  });
  // Latest tracking info lives at the top level too, so the customer UI and
  // emails don't have to scan the timeline for the current courier details.
  if (extra.trackingNumber) this.trackingNumber = extra.trackingNumber;
  if (extra.trackingUrl) this.trackingUrl = extra.trackingUrl;
};

/** Guard used by the admin status endpoint — enforces the legal transition map. */
orderSchema.methods.canTransitionTo = function (nextStatus) {
  return (LEGAL_ORDER_TRANSITIONS[this.currentStatus] || []).includes(nextStatus);
};

export const Order = mongoose.model("Order", orderSchema);
