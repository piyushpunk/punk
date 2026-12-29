import { Router } from "express";
import {
  getShippingCountries,
  getShippingRates,
  adminGetOverview,
  adminUpdateConfig,
  adminCreateCountry,
  adminUpdateCountry,
  adminDeleteCountry,
  adminGetOrderReport,
  adminSetActualCost,
} from "../controllers/shipping.controller.js";
import { verifyJWT, verifyAdmin } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  shippingRatesSchema,
  adminShippingConfigSchema,
  adminCreateCountrySchema,
  adminUpdateCountrySchema,
  adminSetActualShippingCostSchema,
  idParamSchema,
} from "../validators/index.js";

const router = Router();

// ─── Customer ────────────────────────────────────────────────────────────────
router.route("/countries").get(verifyJWT, getShippingCountries);
router.route("/rates").post(verifyJWT, validate(shippingRatesSchema), getShippingRates);

// ─── Admin ───────────────────────────────────────────────────────────────────
router.route("/admin/overview").get(verifyJWT, verifyAdmin, adminGetOverview);
router.route("/admin/config").patch(verifyJWT, verifyAdmin, validate(adminShippingConfigSchema), adminUpdateConfig);
router.route("/admin/countries").post(verifyJWT, verifyAdmin, validate(adminCreateCountrySchema), adminCreateCountry);
router
  .route("/admin/countries/:id")
  .patch(verifyJWT, verifyAdmin, validate(idParamSchema), validate(adminUpdateCountrySchema), adminUpdateCountry)
  .delete(verifyJWT, verifyAdmin, validate(idParamSchema), adminDeleteCountry);
router.route("/admin/orders").get(verifyJWT, verifyAdmin, adminGetOrderReport);
router
  .route("/admin/orders/:id/actual-cost")
  .patch(verifyJWT, verifyAdmin, validate(idParamSchema), validate(adminSetActualShippingCostSchema), adminSetActualCost);

export default router;
