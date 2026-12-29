import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiError.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { User } from "../models/user.model.js";
import { Cart } from "../models/cart.model.js";
import { Product } from "../models/product.model.js";
import { Order } from "../models/order.model.js";
import { ShippingCountry } from "../models/shippingCountry.model.js";
import {
  getConfig,
  seedCountriesIfEmpty,
  listCountries,
  createQuote,
  publicQuote,
} from "../utils/shipping/engine.js";
import { providerStatuses, PROVIDER_KEYS } from "../utils/shipping/providers.js";
import { CUSTOMS_NOTE, SHIPPING_ZONES } from "../utils/shipping/defaults.js";

/**
 * Loads the signed-in user's cart lines with live product shipping data.
 * Returns { items, subtotal } — the ONLY source of weight and value, so a
 * customer cannot change parcel weight from the browser.
 */
const loadCartForShipping = async (userId) => {
  const cart = await Cart.findOne({ user: userId });
  if (!cart || cart.items.length === 0) throw new ApiError(400, "Cart is empty");
  const items = [];
  let subtotal = 0;
  for (const line of cart.items) {
    // eslint-disable-next-line no-await-in-loop
    const product = await Product.findOne({ _id: line.product, isDeleted: false });
    if (!product) throw new ApiError(409, "A product in your cart is no longer available");
    const variant = product.findVariant(line.sku);
    if (!variant || !variant.isActive) throw new ApiError(409, `${line.sku} is no longer available`);
    const unitPrice = product.priceFor(variant);
    subtotal += unitPrice * line.quantity;
    items.push({
      quantity: line.quantity,
      weightGrams: product.weightGrams,
      costPrice: product.costPrice,
      unitPrice,
    });
  }
  return { items, subtotal };
};

// ─── Public (signed-in shopper) ──────────────────────────────────────────────
/** GET /shipping/countries — enabled destination countries for the selector. */
const getShippingCountries = asyncHandler(async (_req, res) => {
  await seedCountriesIfEmpty();
  const rows = await listCountries({ enabledOnly: true });
  return res.status(200).json(
    new ApiResponse(
      200,
      {
        countries: rows.map((c) => ({ code: c.code, name: c.name, zone: c.zone })),
        customsNote: CUSTOMS_NOTE,
      },
      "Shipping countries fetched"
    )
  );
});

/** POST /shipping/rates { addressId } — live/fallback options for the cart. */
const getShippingRates = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);
  ensureAddress(user, req.body.addressId);
  const address = user.addresses.id(req.body.addressId);
  // Domestic India keeps free shipping from the existing store.
  const [cfg, cart] = await Promise.all([getConfig(), loadCartForShipping(req.user._id)]);
  const quote = await createQuote({
    userId: req.user._id,
    address,
    items: cart.items,
    subtotal: cart.subtotal,
    cfg,
  });
  return res.status(200).json(new ApiResponse(200, publicQuote(quote, cfg), "Shipping rates fetched"));
});

const ensureAddress = (user, addressId) => {
  if (!user) throw new ApiError(404, "User not found");
  const address = user.addresses.id(addressId);
  if (!address) throw new ApiError(404, "Shipping address not found");
  return address;
};

// ─── Admin ───────────────────────────────────────────────────────────────────
/** GET /shipping/admin/overview */
const adminGetOverview = asyncHandler(async (_req, res) => {
  await seedCountriesIfEmpty();
  const [cfg, countries] = await Promise.all([getConfig(), listCountries()]);
  return res.status(200).json(
    new ApiResponse(
      200,
      {
        config: cfg,
        countries,
        zones: SHIPPING_ZONES,
        providers: providerStatuses(cfg),
        customsNote: CUSTOMS_NOTE,
      },
      "Shipping settings fetched"
    )
  );
});

/** PATCH /shipping/admin/config — deep-merge validated partial settings. */
const adminUpdateConfig = asyncHandler(async (req, res) => {
  const cfg = await getConfig();
  const body = req.body || {};
  const merge = (target, patch) => {
    for (const [k, v] of Object.entries(patch || {})) {
      if (v === undefined) continue;
      if (v && typeof v === "object" && !Array.isArray(v) && target?.[k] && typeof target[k] === "object") {
        merge(target[k], v);
      } else {
        target[k] = v;
      }
    }
  };
  for (const section of ["origin", "parcel", "volumetricDivisors", "pricing"]) {
    if (body[section]) merge(cfg[section], body[section]);
  }
  if (body.providers) {
    for (const key of PROVIDER_KEYS) {
      if (body.providers[key] && typeof body.providers[key].enabled === "boolean") {
        cfg.providers[key].enabled = body.providers[key].enabled;
      }
    }
  }
  if (body.quoteTtlMinutes !== undefined) cfg.quoteTtlMinutes = body.quoteTtlMinutes;
  await cfg.save();
  return res.status(200).json(
    new ApiResponse(200, { config: cfg, providers: providerStatuses(cfg) }, "Shipping settings saved")
  );
});

/** POST /shipping/admin/countries */
const adminCreateCountry = asyncHandler(async (req, res) => {
  const exists = await ShippingCountry.exists({ code: req.body.code });
  if (exists) throw new ApiError(409, `Country ${req.body.code} already exists`);
  const country = await ShippingCountry.create(req.body);
  return res.status(201).json(new ApiResponse(201, { country }, "Shipping country added"));
});

/** PATCH /shipping/admin/countries/:id */
const adminUpdateCountry = asyncHandler(async (req, res) => {
  const country = await ShippingCountry.findById(req.params.id);
  if (!country) throw new ApiError(404, "Shipping country not found");
  for (const [k, v] of Object.entries(req.body || {})) {
    if (v === undefined) continue;
    country[k] = v;
  }
  await country.save();
  return res.status(200).json(new ApiResponse(200, { country }, "Shipping country updated"));
});

/** DELETE /shipping/admin/countries/:id — removes the destination row only. */
const adminDeleteCountry = asyncHandler(async (req, res) => {
  const country = await ShippingCountry.findByIdAndDelete(req.params.id);
  if (!country) throw new ApiError(404, "Shipping country not found");
  return res.status(200).json(new ApiResponse(200, { id: req.params.id }, "Shipping country removed"));
});

/** GET /shipping/admin/orders — estimated vs actual shipping cost + margin. */
const adminGetOrderReport = asyncHandler(async (req, res) => {
  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
  const orders = await Order.find({ "selectedShipping.serviceCode": { $ne: "" } })
    .sort({ createdAt: -1 })
    .limit(limit)
    .select("orderNumber createdAt user total subtotal discount shippingFee taxInr shippingAddress selectedShipping shippingInternal")
    .populate("user", "name email")
    .lean();

  const rows = orders.map((o) => {
    const si = o.shippingInternal || {};
    const estCourier = Number(si.estimatedCourierCostInr ?? o.selectedShipping?.courierCostInr ?? 0);
    const actualCourier = si.actualCourierCostInr === null || si.actualCourierCostInr === undefined ? null : Number(si.actualCourierCostInr);
    const usedCourier = actualCourier !== null ? actualCourier : estCourier;
    const totalCost =
      Number(si.productionCostInr || 0) +
      Number(si.packagingCostInr || 0) +
      usedCourier +
      Number(si.shippingGstInr || 0) +
      Number(si.gatewayFeeInr || 0) +
      Number(si.otherCostInr || 0);
    const revenue = Number(o.subtotal || 0) - Number(o.discount || 0) + Number(o.shippingFee || 0) + Number(o.taxInr || 0);
    return {
      orderId: o._id,
      orderNumber: o.orderNumber,
      createdAt: o.createdAt,
      customer: o.user ? { name: o.user.name, email: o.user.email } : null,
      destination: o.shippingAddress
        ? {
            country: o.shippingAddress.country || "India",
            countryCode: o.shippingAddress.countryCode || "IN",
            city: o.shippingAddress.city,
            postalCode: o.shippingAddress.pincode,
          }
        : null,
      carrier: o.selectedShipping?.carrier || "",
      serviceName: o.selectedShipping?.serviceName || "",
      tier: o.selectedShipping?.tier || "",
      source: o.selectedShipping?.source || "",
      customerChargeInr: Number(o.shippingFee || 0),
      estimatedCourierCostInr: estCourier,
      actualCourierCostInr: actualCourier,
      productionCostInr: Number(si.productionCostInr || 0),
      packagingCostInr: Number(si.packagingCostInr || 0),
      shippingGstInr: Number(si.shippingGstInr || 0),
      gatewayFeeInr: Number(si.gatewayFeeInr || 0),
      totalCostInr: Math.round(totalCost),
      contributionMarginInr: Math.round(revenue - totalCost),
      orderTotalInr: Number(o.total || 0),
      paymentStatus: null,
    };
  });

  const summary = rows.reduce(
    (acc, r) => {
      acc.orders += 1;
      acc.customerShippingInr += r.customerChargeInr;
      acc.estimatedCourierCostInr += r.estimatedCourierCostInr;
      acc.actualKnownCourierCostInr += r.actualCourierCostInr !== null ? r.actualCourierCostInr : r.estimatedCourierCostInr;
      acc.contributionMarginInr += r.contributionMarginInr;
      return acc;
    },
    { orders: 0, customerShippingInr: 0, estimatedCourierCostInr: 0, actualKnownCourierCostInr: 0, contributionMarginInr: 0 }
  );

  return res.status(200).json(new ApiResponse(200, { rows, summary }, "Shipping cost report fetched"));
});

/** PATCH /shipping/admin/orders/:id/actual-cost { actualCostInr } */
const adminSetActualCost = asyncHandler(async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) throw new ApiError(404, "Order not found");
  const actual = req.body.actualCostInr;
  if (!order.shippingInternal) order.shippingInternal = {};
  order.shippingInternal.actualCourierCostInr = actual === null || actual === undefined ? null : Number(actual);
  await order.save();
  return res.status(200).json(
    new ApiResponse(
      200,
      {
        orderId: order._id,
        actualCourierCostInr: order.shippingInternal.actualCourierCostInr,
      },
      "Actual shipping cost saved"
    )
  );
});

export {
  getShippingCountries,
  getShippingRates,
  adminGetOverview,
  adminUpdateConfig,
  adminCreateCountry,
  adminUpdateCountry,
  adminDeleteCountry,
  adminGetOrderReport,
  adminSetActualCost,
  loadCartForShipping,
};
