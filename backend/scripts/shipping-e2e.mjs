/**
 * Focused end-to-end test for the shipping flow against an in-memory MongoDB
 * replica set (real transactions). No live courier credentials are used, so
 * rates are the seeded FALLBACK rates labelled "fallback".
 *
 *   node scripts/shipping-e2e.mjs
 */
import assert from "node:assert/strict";
process.env.NODE_ENV = "test";
process.env.ACCESS_TOKEN_SECRET = "test-access-secret";
process.env.REFRESH_TOKEN_SECRET = "test-refresh-secret";

const { MongoMemoryReplSet } = await import("mongodb-memory-server");
const mem = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
const uri = mem.getUri("void-studios-shipping-test");
process.env.MONGODB_URI = uri;

const mongoose = (await import("mongoose")).default;
await mongoose.connect(uri, { dbName: "void-studios-shipping-test" });

const { app } = await import("../src/app.js");
const { User } = await import("../src/models/user.model.js");
const { Category } = await import("../src/models/category.model.js");
const { Brand } = await import("../src/models/brand.model.js");
const { Product } = await import("../src/models/product.model.js");

const server = app.listen(0);
await new Promise((resolve) => server.once("listening", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const call = async (method, path, { body, token } = {}) => {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.cookie = `accessToken=${token}`;
  const res = await fetch(base + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* non-json */
  }
  return { status: res.status, json, data: json?.data };
};

const category = await Category.create({ name: "Tops", slug: "tops" });
const brand = await Brand.create({ name: "PWIET", slug: "pwiet" });
const product = await Product.create({
  name: "Oversized Waffle Tee",
  slug: "oversized-waffle-tee",
  category: category._id,
  brand: brand._id,
  basePrice: 1499,
  weightGrams: 500,
  costPrice: 450,
  variants: [{ sku: "OWT-L-BLK-1", size: "L", color: "Black", stock: 5 }],
});
const admin = await User.create({ name: "Admin", email: "admin@test.com", password: "Passw0rd!", role: "admin", isEmailVerified: true });
const customer = await User.create({ name: "Shopper", email: "shopper@test.com", password: "Passw0rd!", role: "customer", isEmailVerified: true });
const adminToken = admin.generateAccessToken();
const customerToken = customer.generateAccessToken();

// 1. Admin overview boots defaults (config + seeded countries + providers)
let r = await call("GET", "/api/v1/shipping/admin/overview", { token: adminToken });
assert.equal(r.status, 200, JSON.stringify(r.json));
assert.equal(r.data.config.parcel.defaultWeightGrams, 500);
assert.equal(r.data.config.parcel.lengthCm, 25);
assert.equal(r.data.config.parcel.widthCm, 20);
assert.equal(r.data.config.parcel.heightCm, 5);
assert.ok(r.data.countries.length > 50, "seeded countries");
assert.ok(r.data.providers.some((p) => p.key === "shiprocket"));
assert.equal(JSON.stringify(r.data).includes("SHIPROCKET_API_PASSWORD"), false, "no secret in overview");

// 2. Admin edits config + one country
r = await call("PATCH", "/api/v1/shipping/admin/config", { token: adminToken, body: { pricing: { markupPercent: 20, fixedBufferInr: 100 } } });
assert.equal(r.status, 200, JSON.stringify(r.json));
assert.equal(r.data.config.pricing.markupPercent, 20);
const overview = (await call("GET", "/api/v1/shipping/admin/overview", { token: adminToken })).data;
const usRow = overview.countries.find((c) => c.code === "US");
assert.ok(usRow, "US country row");
r = await call("PATCH", `/api/v1/shipping/admin/countries/${usRow._id}`, { token: adminToken, body: { fallbackEconomyInr: 2000, fallbackExpressInr: 5000 } });
assert.equal(r.status, 200, JSON.stringify(r.json));
assert.equal(r.data.country.fallbackEconomyInr, 2000);

// 3. Customer saves a US address and adds a shirt to the cart
r = await call("POST", "/api/v1/users/me/addresses", { token: customerToken, body: { label: "Home", line1: "1234 State Ave", city: "Marysville", state: "Washington", pincode: "98270", countryCode: "US", country: "United States" } });
assert.equal(r.status, 201, JSON.stringify(r.json));
const addressId = r.data.addressId;
r = await call("POST", "/api/v1/cart/items", { token: customerToken, body: { productId: String(product._id), sku: "OWT-L-BLK-1", quantity: 1 } });
assert.equal(r.status, 201, JSON.stringify(r.json));

r = await call("GET", "/api/v1/shipping/countries", { token: customerToken });
assert.equal(r.status, 200, JSON.stringify(r.json));
assert.ok(r.data.countries.some((c) => c.code === "US"));

// 4. Rate quote: server-priced, internal courier cost hidden
r = await call("POST", "/api/v1/shipping/rates", { token: customerToken, body: { addressId } });
assert.equal(r.status, 200, JSON.stringify(r.json));
const quote = r.data;
assert.ok(quote.quoteId, "quote id");
assert.ok(quote.options.length >= 2, "economy + express");
assert.ok(quote.options.every((o) => o.source === "fallback"), "labeled fallback (no live creds)");
assert.ok(quote.options.every((o) => o.courierCostInr === undefined), "courier cost not exposed");
const eco = quote.options.find((o) => o.tier === "economy");
const exp = quote.options.find((o) => o.tier === "express");
assert.equal(eco.priceInr, Math.ceil(2000 * 1.2 + 100), "economy price = cost × (1 + 20%) + 100");
assert.equal(exp.priceInr, Math.ceil(5000 * 1.2 + 100), "express price");
console.log("US 98270 fallback quote:", quote.options.map((o) => `${o.tier} ₹${o.priceInr} (${o.etaMinDays}-${o.etaMaxDays}d, ${o.source})`).join(" | "));

// 5. Tampered service code is rejected
r = await call("POST", "/api/v1/orders/checkout", { token: customerToken, body: { addressId, shippingQuoteId: quote.quoteId, shippingServiceCode: "fake:free" } });
assert.equal(r.status, 400, JSON.stringify(r.json));

// 6. Checkout with the stored quote uses the server price
r = await call("POST", "/api/v1/orders/checkout", { token: customerToken, body: { addressId, shippingQuoteId: quote.quoteId, shippingServiceCode: eco.serviceCode } });
assert.equal(r.status, 201, JSON.stringify(r.json));
const order = r.data.order;
assert.equal(order.shippingFee, eco.priceInr, "order shipping = stored quote price");
assert.equal(order.total, 1499 + eco.priceInr, "total = product + shipping");
assert.equal(order.shippingInternal, undefined, "internal cost hidden from customer");
assert.equal(order.selectedShipping.courierCostInr, undefined, "courier cost hidden");
assert.equal(order.selectedShipping.serviceCode, eco.serviceCode);
assert.equal(order.shippingAddress.countryCode, "US");

// 7. Customer order fetch also hides internal data
r = await call("GET", `/api/v1/orders/${order._id}`, { token: customerToken });
assert.equal(r.status, 200);
assert.equal(r.data.order.shippingInternal, undefined);
assert.equal(r.data.order.selectedShipping.courierCostInr, undefined);

// 8. Admin cost report + actual cost entry + margin
r = await call("GET", "/api/v1/shipping/admin/orders", { token: adminToken });
assert.equal(r.status, 200, JSON.stringify(r.json));
const row = r.data.rows.find((x) => x.orderNumber === order.orderNumber);
assert.ok(row, "order in report");
assert.equal(row.estimatedCourierCostInr, 2000);
assert.equal(row.customerChargeInr, eco.priceInr);
assert.equal(row.actualCourierCostInr, null);
assert.equal(row.productionCostInr, 450);
assert.equal(row.packagingCostInr, 25);
console.log("Admin report row:", JSON.stringify({ customer: row.customerChargeInr, courier: row.estimatedCourierCostInr, totalCost: row.totalCostInr, margin: row.contributionMarginInr }));
r = await call("PATCH", `/api/v1/shipping/admin/orders/${order._id}/actual-cost`, { token: adminToken, body: { actualCostInr: 2150 } });
assert.equal(r.status, 200, JSON.stringify(r.json));
r = await call("GET", "/api/v1/shipping/admin/orders", { token: adminToken });
const updated = r.data.rows.find((x) => x.orderNumber === order.orderNumber);
assert.equal(updated.actualCourierCostInr, 2150);
assert.ok(updated.contributionMarginInr < row.contributionMarginInr, "actual higher cost lowers margin");

// 9. Disabled country cannot get rates (checkout cleared the cart — add again)
r = await call("PATCH", `/api/v1/shipping/admin/countries/${usRow._id}`, { token: adminToken, body: { enabled: false } });
assert.equal(r.status, 200);
r = await call("POST", "/api/v1/cart/items", { token: customerToken, body: { productId: String(product._id), sku: "OWT-L-BLK-1", quantity: 1 } });
assert.equal(r.status, 201, JSON.stringify(r.json));
r = await call("POST", "/api/v1/shipping/rates", { token: customerToken, body: { addressId } });
assert.equal(r.status, 400, JSON.stringify(r.json));
assert.match(r.json.message, /disabled/i);

// 10. Public product responses do not leak production cost
r = await call("GET", "/api/v1/products?limit=60");
assert.equal(r.status, 200);
assert.equal(r.data.products[0].costPrice, undefined, "costPrice hidden from catalog");

await server.close();
await mongoose.disconnect();
await mem.stop();
console.log("\nShipping E2E passed.");
