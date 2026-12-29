import { z } from "zod";
import {
  UserRole,
  OrderStatus,
  CouponType,
  InventoryChangeType,
} from "../constants.js";

// ─── Primitives ──────────────────────────────────────────────────────────────
const objectId = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Must be a valid id");

const variantSchema = z.object({
  size: z.string().trim().min(1, "size is required"),
  color: z.string().trim().min(1, "color is required"),
  stock: z.coerce.number().int().min(0).default(0),
  priceOverride: z.coerce.number().min(0).nullish().default(null),
  sku: z.string().trim().optional(), // auto-generated when omitted
});

// ─── Auth ────────────────────────────────────────────────────────────────────
export const registerSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, "name must be at least 2 characters"),
    email: z.string().trim().email("valid email is required"),
    password: z.string().min(8, "password must be at least 8 characters"),
    phone: z.string().trim().optional(),
  }),
});

export const loginSchema = z.object({
  body: z.object({
    email: z.string().trim().email("valid email is required"),
    password: z.string().min(1, "password is required"),
  }),
});

export const forgotPasswordSchema = z.object({
  body: z.object({
    email: z.string().trim().email("valid email is required"),
  }),
});

export const resendVerificationSchema = z.object({
  body: z.object({
    email: z.string().trim().email("valid email is required"),
  }),
});

export const resetPasswordSchema = z.object({
  body: z.object({
    token: z.string().min(10, "reset token is required"),
    newPassword: z.string().min(8, "new password must be at least 8 characters"),
  }),
});

// ─── Users ───────────────────────────────────────────────────────────────────
export const updateProfileSchema = z.object({
  body: z
    .object({
      name: z.string().trim().min(2).optional(),
      phone: z.string().trim().optional(),
      username: z.string().trim().min(3).optional(),
    })
    .strip(),
});

export const addAddressSchema = z.object({
  body: z
    .object({
      label: z.string().trim().optional(),
      line1: z.string().trim().min(4, "line1 is required"),
      line2: z.string().trim().optional(),
      city: z.string().trim().min(2, "city is required"),
      state: z.string().trim().min(2, "state is required"),
      // India keeps the 6-digit PIN; international addresses use 2-12 chars.
      pincode: z
        .string()
        .trim()
        .min(2, "postal code is required")
        .max(12, "postal code is too long")
        .regex(/^[A-Za-z0-9][A-Za-z0-9 -]*$/, "postal code is invalid"),
      country: z.string().trim().min(2).max(80).optional(),
      countryCode: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{2}$/, "country code must be 2 letters")
        .optional(),
      isDefault: z.boolean().optional(),
    })
    .superRefine((b, ctx) => {
      if ((b.countryCode || "IN") === "IN" && !/^\d{6}$/.test(b.pincode)) {
        ctx.addIssue({ code: "custom", path: ["pincode"], message: "Indian pincode must be 6 digits" });
      }
    }),
});

export const idParamSchema = z.object({
  params: z.object({ id: objectId }),
});

export const removeProductImageSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ url: z.string().min(1, "image url is required") }),
});

export const slugParamSchema = z.object({
  params: z.object({ slug: z.string().trim().min(1) }),
});

export const productIdParamSchema = z.object({
  params: z.object({ productId: objectId }),
});

export const changePasswordSchema = z.object({
  body: z.object({
    oldPassword: z.string().min(1, "old password is required"),
    newPassword: z.string().min(8, "new password must be at least 8 characters"),
  }),
});

export const adminListUsersSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    search: z.string().trim().optional(),
    role: z.enum(UserRole).optional(),
  }),
});

export const banUserSchema = z.object({
  body: z.object({
    isBanned: z.boolean(),
  }),
});

// ─── Categories ──────────────────────────────────────────────────────────────
export const createCategorySchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, "name is required"),
    parentCategory: objectId.nullish(),
  }),
});

export const updateCategorySchema = z.object({
  params: z.object({ id: objectId }),
  body: z
    .object({
      name: z.string().trim().min(2).optional(),
      parentCategory: objectId.nullish(),
    })
    .strip(),
});

// ─── Brands ──────────────────────────────────────────────────────────────────
export const createBrandSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, "name is required"),
    logoUrl: z.string().url("logoUrl must be a URL").optional(),
  }),
});

export const updateBrandSchema = z.object({
  params: z.object({ id: objectId }),
  body: z
    .object({
      name: z.string().trim().min(2).optional(),
      logoUrl: z.string().url().optional(),
    })
    .strip(),
});

// ─── Products ────────────────────────────────────────────────────────────────
export const createProductSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, "name is required"),
    description: z.string().trim().optional(),
    category: objectId,
    brand: objectId,
    basePrice: z.coerce.number().min(0, "basePrice must be >= 0"),
    weightGrams: z.coerce.number().min(1).max(50000).nullish(),
    costPrice: z.coerce.number().min(0).nullish(),
    variants: z.array(variantSchema).min(1, "at least one variant is required"),
    isFeatured: z.boolean().optional(),
    collections: z.array(z.string().trim().toLowerCase()).optional(),
  }),
});

export const updateProductSchema = z.object({
  params: z.object({ id: objectId }),
  body: z
    .object({
      name: z.string().trim().min(2).optional(),
      description: z.string().trim().optional(),
      category: objectId.optional(),
      brand: objectId.optional(),
      basePrice: z.coerce.number().min(0).optional(),
      weightGrams: z.coerce.number().min(1).max(50000).nullish(),
      costPrice: z.coerce.number().min(0).nullish(),
      isFeatured: z.boolean().optional(),
      collections: z.array(z.string().trim().toLowerCase()).optional(),
      variants: z.array(variantSchema).min(1).optional(),
    })
    .strip(),
});

export const listProductsSchema = z.object({
  query: z.object({
    category: z.string().trim().optional(), // category slug
    brand: z.string().trim().optional(), // brand slug
    size: z.string().trim().optional(),
    color: z.string().trim().optional(),
    minPrice: z.coerce.number().min(0).optional(),
    maxPrice: z.coerce.number().min(0).optional(),
    search: z.string().trim().optional(),
    sort: z
      .enum(["newest", "price-asc", "price-desc", "rating"])
      .optional()
      .default("newest"),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(60).optional(),
    featured: z.enum(["true", "false"]).optional(),
  }),
});

export const adjustStockSchema = z.object({
  body: z.object({
    productId: objectId,
    sku: z.string().trim().min(1, "sku is required"),
    quantityChange: z.coerce.number().int().refine((v) => v !== 0, "quantityChange cannot be 0"),
    changeType: z.enum(InventoryChangeType).optional().default("adjustment"),
  }),
});

export const skuParamSchema = z.object({
  params: z.object({ sku: z.string().trim().min(1) }),
});

export const paymentCreateSchema = z.object({
  body: z.object({ paymentId: objectId }),
});

// ─── Cart ────────────────────────────────────────────────────────────────────
export const addItemSchema = z.object({
  body: z.object({
    productId: objectId,
    sku: z.string().trim().min(1, "sku is required"),
    quantity: z.coerce.number().int().min(1).default(1),
  }),
});

export const updateItemSchema = z.object({
  params: z.object({ sku: z.string().trim().min(1) }),
  body: z.object({
    quantity: z.coerce.number().int().min(1),
  }),
});

// ─── Coupons ─────────────────────────────────────────────────────────────────
export const createCouponSchema = z.object({
  body: z.object({
    code: z.string().trim().min(3, "code is required").transform((v) => v.toUpperCase()),
    discountType: z.enum(CouponType),
    discountValue: z.coerce.number().min(1, "discountValue must be >= 1"),
    minOrderValue: z.coerce.number().min(0).optional(),
    expiryDate: z.coerce.date().refine((d) => d > new Date(), "expiryDate must be in the future"),
    usageLimit: z.coerce.number().int().min(0).optional(),
  }),
});

export const validateCouponSchema = z.object({
  body: z.object({
    code: z.string().trim().min(1, "code is required").transform((v) => v.toUpperCase()),
    cartTotal: z.coerce.number().min(0).optional(),
  }),
});

// ─── Orders ──────────────────────────────────────────────────────────────────
export const checkoutSchema = z.object({
  body: z.object({
    addressId: objectId,
    couponCode: z.string().trim().optional().transform((v) => (v ? v.toUpperCase() : v)),
    // Server-stored shipping quote + chosen service. The server never accepts
    // a client-side shipping price.
    shippingQuoteId: objectId.optional(),
    shippingServiceCode: z.string().trim().max(120).optional(),
  }),
});

// ─── Shipping ────────────────────────────────────────────────────────────────
export const shippingRatesSchema = z.object({
  body: z.object({ addressId: objectId }),
});

const shippingZoneEnum = z.enum([
  "India",
  "USA",
  "UK",
  "Canada",
  "Australia",
  "Europe",
  "Asia",
  "Rest of World",
]);

const postalOverrideSchema = z.object({
  prefix: z.string().trim().min(1).max(10),
  economyInr: z.coerce.number().min(0).nullish(),
  expressInr: z.coerce.number().min(0).nullish(),
  etaEconomyMin: z.coerce.number().min(0).nullish(),
  etaEconomyMax: z.coerce.number().min(0).nullish(),
  etaExpressMin: z.coerce.number().min(0).nullish(),
  etaExpressMax: z.coerce.number().min(0).nullish(),
});

export const adminShippingConfigSchema = z.object({
  body: z
    .object({
      origin: z
        .object({
          pincode: z.string().trim().min(3).max(12).optional(),
          city: z.string().trim().min(2).max(80).optional(),
          state: z.string().trim().min(2).max(80).optional(),
          country: z.string().trim().min(2).max(80).optional(),
          countryCode: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional(),
        })
        .optional(),
      parcel: z
        .object({
          defaultWeightGrams: z.coerce.number().min(1).max(50000).optional(),
          maxWeightPerParcelGrams: z.coerce.number().min(1).max(50000).optional(),
          lengthCm: z.coerce.number().min(1).max(300).optional(),
          widthCm: z.coerce.number().min(1).max(300).optional(),
          heightCm: z.coerce.number().min(1).max(300).optional(),
        })
        .optional(),
      volumetricDivisors: z
        .object({
          shiprocket: z.coerce.number().min(1).optional(),
          dhl: z.coerce.number().min(1).optional(),
          ups: z.coerce.number().min(1).optional(),
          indiapost: z.coerce.number().min(1).optional(),
          fallback: z.coerce.number().min(1).optional(),
        })
        .optional(),
      pricing: z
        .object({
          markupPercent: z.coerce.number().min(0).max(1000).optional(),
          fixedBufferInr: z.coerce.number().min(0).optional(),
          minShippingChargeInr: z.coerce.number().min(0).optional(),
          freeShippingThresholdInr: z.coerce.number().min(0).optional(),
          currencyConversionBufferPercent: z.coerce.number().min(0).max(100).optional(),
          packagingCostInr: z.coerce.number().min(0).optional(),
          shippingGstPercent: z.coerce.number().min(0).max(100).optional(),
          paymentGatewayFeePercent: z.coerce.number().min(0).max(100).optional(),
          defaultProductionCostInr: z.coerce.number().min(0).optional(),
          taxPercent: z.coerce.number().min(0).max(100).optional(),
        })
        .optional(),
      providers: z
        .object({
          shiprocket: z.object({ enabled: z.boolean() }).optional(),
          dhl: z.object({ enabled: z.boolean() }).optional(),
          ups: z.object({ enabled: z.boolean() }).optional(),
          indiapost: z.object({ enabled: z.boolean() }).optional(),
        })
        .optional(),
      quoteTtlMinutes: z.coerce.number().int().min(1).max(120).optional(),
    })
    .strip(),
});

const countryBase = {
  name: z.string().trim().min(2).max(80),
  zone: shippingZoneEnum,
  enabled: z.boolean().optional(),
  fallbackEconomyInr: z.coerce.number().min(0),
  fallbackExpressInr: z.coerce.number().min(0),
  fallbackEtaEconomyMin: z.coerce.number().min(0).optional(),
  fallbackEtaEconomyMax: z.coerce.number().min(0).optional(),
  fallbackEtaExpressMin: z.coerce.number().min(0).optional(),
  fallbackEtaExpressMax: z.coerce.number().min(0).optional(),
  markupPercent: z.coerce.number().min(0).nullish(),
  postalOverrides: z.array(postalOverrideSchema).max(50).optional(),
};

export const adminCreateCountrySchema = z.object({
  body: z.object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "code must be 2 letters"),
    ...countryBase,
  }),
});

export const adminUpdateCountrySchema = z.object({
  params: z.object({ id: objectId }),
  body: z
    .object({
      name: countryBase.name.optional(),
      zone: countryBase.zone.optional(),
      enabled: countryBase.enabled,
      fallbackEconomyInr: countryBase.fallbackEconomyInr.optional(),
      fallbackExpressInr: countryBase.fallbackExpressInr.optional(),
      fallbackEtaEconomyMin: countryBase.fallbackEtaEconomyMin,
      fallbackEtaEconomyMax: countryBase.fallbackEtaEconomyMax,
      fallbackEtaExpressMin: countryBase.fallbackEtaExpressMin,
      fallbackEtaExpressMax: countryBase.fallbackEtaExpressMax,
      markupPercent: countryBase.markupPercent,
      postalOverrides: countryBase.postalOverrides,
    })
    .strip(),
});

export const adminSetActualShippingCostSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({ actualCostInr: z.coerce.number().min(0).nullish() }),
});

export const updateStatusSchema = z.object({
  params: z.object({ id: objectId }),
  body: z.object({
    status: z.enum(OrderStatus),
    note: z.string().trim().optional(),
    // courier tracking — expected on the "shipped" transition, optional elsewhere
    trackingNumber: z.string().trim().max(80).optional(),
    trackingUrl: z.string().trim().url().max(300).optional(),
  }),
});

export const adminListOrdersSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    status: z.enum(OrderStatus).optional(),
    user: objectId.optional(),
  }),
});

// ─── Payments ────────────────────────────────────────────────────────────────
export const verifyPaymentSchema = z.object({
  body: z.object({
    razorpayOrderId: z.string().min(5, "razorpayOrderId is required"),
    razorpayPaymentId: z.string().min(5, "razorpayPaymentId is required"),
    razorpaySignature: z.string().min(10, "razorpaySignature is required"),
  }),
});

export const orderParamSchema = z.object({
  body: z.object({
    orderId: objectId,
  }),
});

// ─── Reviews ─────────────────────────────────────────────────────────────────
export const reviewSchema = z.object({
  body: z.object({
    rating: z.coerce.number().int().min(1).max(5),
    comment: z.string().trim().max(2000).optional(),
  }),
});

export const reviewUpdateSchema = z.object({
  body: z
    .object({
      rating: z.coerce.number().int().min(1).max(5).optional(),
      comment: z.string().trim().max(2000).optional(),
    })
    .strip(),
});

// ─── Site media (admin-managed storefront imagery) ─────────────────────────

/**
 * Legal slot keys — MUST stay in sync with SITE_MEDIA_SLOTS in the
 * storefront (void-studios/src/content/content.js). Each key maps to a
 * fixed image slot: hero banner, campaign banner, editorial split and
 * the header mega-menu promo tiles.
 */
export const SITE_MEDIA_KEYS = [
  "hero",
  "campaign",
  "editorial",
  "mega-tops",
  "mega-bottoms",
];

// ─── Pageviews (first-party traffic tracking) ──────────────────────────────
const referrerish = z
  .string()
  .trim()
  .max(500)
  .default("")
  .refine((v) => /^$|^https?:\/\//i.test(v), "referrer must be empty or a URL");

export const pageViewSchema = z.object({
  body: z.object({
    /** Client route, e.g. "/product/centipede" — leading slash checked so
     *  junk like a full URL or an empty string never lands in the panel. */
    path: z
      .string()
      .trim()
      .max(300)
      .refine((v) => v.startsWith("/"), "path must start with a slash"),
    ref: referrerish,
    /** Stable per-browser id from localStorage (no cookies, no PII). */
    visitor: z.string().trim().max(64).default(""),
  }),
});

export const trafficQuerySchema = z.object({
  query: z.object({
    /** Summary window in days (1-90). */
    days: z.coerce.number().int().min(1).max(90).default(14),
  }),
});

export const siteMediaKeyParamSchema = z.object({
  params: z.object({
    key: z
      .string()
      .trim()
      .lowercase()
      .regex(/^[a-z0-9-]+$/, "Invalid media slot key"),
  }),
});
