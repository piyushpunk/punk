// ==================================================================
// PWIET → Express API client.
// Base URL comes from VITE_API_URL (set in .env / Vercel env vars),
// falling back to the local dev server. All requests send cookies
// (credentials: 'include') because auth is httpOnly JWT cookies.
// ==================================================================

// Dev: leave VITE_API_URL unset → requests go to /api/v1 and the Vite dev
// server proxies them to the Express backend (same-origin cookies, no CORS).
// Prod (Vercel): set VITE_API_URL to the hosted backend, e.g.
//   https://your-backend.onrender.com/api/v1
const BASE = (import.meta.env.VITE_API_URL || '/api/v1').replace(/\/+$/, '')

/** Thrown when the backend can't be reached at all (down / wrong URL). */
export class ApiUnavailable extends Error {
  constructor() {
    super('API is unreachable')
    this.name = 'ApiUnavailable'
  }
}

// ==================================================================
// Cold-start resilience — the backend runs on Render's free tier and
// sleeps after ~15 min idle. While waking (up to ~75s) it answers
// with 502/503 (Render's own error page) instead of our JSON. Retry
// those transparently instead of letting one cold hit fail a call.
// ==================================================================
const COLD_START_STATUSES = new Set([502, 503, 504])
// Render cold boots measured 22-75s, so ~50s of retries still let 502s
// leak through to customers. Each retry waits 10s, and 1 immediate + 12
// retries ≈ 2 full minutes of patience — every wake fits comfortably.
const WAKE_RETRY_MAX = 13
const WAKE_RETRY_WAIT_MS = 10_000

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * True when a response means "the free Render backend is still waking".
 * Besides 502/503/504, Render's proxy answers 429 with
 * `x-render-routing: hibernate-rate-limited` (sometimes as a Cloudflare
 * challenge HTML page) while a sleeping service spins up. Our own API
 * rate limiter answers 429 as JSON, so JSON 429s are NOT retried.
 */
function isWakeResponse(res) {
  if (COLD_START_STATUSES.has(res.status)) return true
  if (res.status !== 429) return false
  const route = res.headers.get('x-render-routing') || ''
  if (/hibernate/i.test(route)) return true
  const type = res.headers.get('content-type') || ''
  return !type.includes('application/json')
}

async function fetchWithWakeRetry(path, options) {
  // attempt 1 is immediate; up to 4 more at 10s intervals ≈ 50s patience
  for (let attempt = 1; ; attempt++) {
    let res
    try {
      res = await fetch(`${BASE}${path}`, options)
    } catch {
      // network-level failure: retry on the same schedule unless this
      // was the final attempt
      if (attempt >= WAKE_RETRY_MAX) throw new ApiUnavailable()
      await sleep(WAKE_RETRY_WAIT_MS)
      continue
    }
    if (!isWakeResponse(res) || attempt >= WAKE_RETRY_MAX) return res
    await sleep(WAKE_RETRY_WAIT_MS)
  }
}

/**
 * request() — single fetch wrapper.
 * The backend answers `{ success, message, data }`; on success we return
 * `data` directly, on failure we throw an Error carrying `.status` and
 * `.errors` (zod field errors) so callers can show the server's message.
 */
async function request(path, { method = 'GET', body } = {}) {
  const res = await fetchWithWakeRetry(path, {
    method,
    credentials: 'include',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  return handle(res)
}

/** Shared response handling for JSON and multipart requests. */
async function handle(res) {
  let json = null
  try {
    json = await res.json()
  } catch {
    /* non-JSON body */
  }

  if (!res.ok || json?.success === false) {
    const err = new Error(json?.message || `Request failed (${res.status})`)
    err.status = res.status
    err.errors = json?.errors || []
    throw err
  }
  return json?.data
}

/**
 * upload() — multipart POST (FormData). The browser sets the
 * Content-Type/boundary; we must NOT set a JSON header here.
 */
async function upload(path, formData) {
  const res = await fetchWithWakeRetry(path, {
    method: 'POST',
    credentials: 'include',
    body: formData,
  })
  return handle(res)
}

/** Backend cart payloads are `{ cart: [...items], totals }` — normalize to `items`. */
const normCart = (data) =>
  data && Array.isArray(data.cart) ? { items: data.cart, totals: data.totals ?? null } : data

export const api = {
  // catalog
  products: (params = {}) => request(`/products?${new URLSearchParams(params)}`),

  // auth
  me: () => request('/users/me'),
  register: (body) => request('/auth/register', { method: 'POST', body }),
  login: (body) => request('/auth/login', { method: 'POST', body }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  forgotPassword: (email) => request('/auth/forgot-password', { method: 'POST', body: { email } }),
  resetPassword: (token, newPassword) => request('/auth/reset-password', { method: 'POST', body: { token, newPassword } }),
  verifyEmail: (token) => request(`/auth/verify-email?token=${encodeURIComponent(token)}`),
  resendVerification: (email) => request('/auth/resend-verification', { method: 'POST', body: { email } }),

  // cart
  cart: () => request('/cart').then(normCart),
  addToCart: (body) => request('/cart/items', { method: 'POST', body }).then(normCart),
  updateCartItem: (sku, quantity) =>
    request(`/cart/items/${encodeURIComponent(sku)}`, { method: 'PATCH', body: { quantity } }).then(normCart),
  removeCartItem: (sku) =>
    request(`/cart/items/${encodeURIComponent(sku)}`, { method: 'DELETE' }).then(normCart),
  clearCart: () => request('/cart', { method: 'DELETE' }).then(normCart),

  // checkout & payments (Razorpay Standard Checkout)
  // checkoutOrder creates the order + pending payment and, when keys are
  // configured, the matching Razorpay order server-side.
  checkoutOrder: (body) => request('/orders/checkout', { method: 'POST', body }),
  // Retry path when the modal was dismissed before paying.
  razorpayOrder: (paymentId) =>
    request('/payments/razorpay/order', { method: 'POST', body: { paymentId } }),
  // HMAC-SHA256(order_id|payment_id, KEY_SECRET) is verified server-side.
  verifyPayment: (body) => request('/payments/razorpay/verify', { method: 'POST', body }),
  myOrder: (id) => request(`/orders/${id}`),
  cancelMyOrder: (id) => request(`/orders/${id}/cancel`, { method: 'POST' }),

  // user addresses (required by checkout)
  addAddress: (body) => request('/users/me/addresses', { method: 'POST', body }),

  // wishlist
  wishlist: () => request('/wishlist'),
  addWishlist: (productId) => request(`/wishlist/${productId}`, { method: 'POST' }),
  removeWishlist: (productId) => request(`/wishlist/${productId}`, { method: 'DELETE' }),

  // catalog metadata (public — powers the admin dropdowns)
  categories: () => request('/categories'),
  brands: () => request('/brands'),

  // site media — admin-managed imagery for fixed slots (hero, campaign,
  // editorial, mega-menu tiles). Public read, admin write.
  siteMedia: () => request('/site-media'),
  setSiteMedia: (key, file) => {
    const fd = new FormData()
    fd.append('image', file)
    return upload(`/site-media/${encodeURIComponent(key)}`, fd)
  },
  resetSiteMedia: (key) => request(`/site-media/${encodeURIComponent(key)}`, { method: 'DELETE' }),

  // traffic — first-party pageviews (public write done by lib/pageview.js
  // with plain fetch; this is the admin read for the /admin/traffic panel)
  traffic: (days = 14) => request(`/pageviews/traffic?${new URLSearchParams({ days })}`),

  // admin — product management (JSON bodies; images go through uploadImages)
  adminCreateProduct: (body) => request('/products', { method: 'POST', body }),
  adminUpdateProduct: (id, body) => request(`/products/${id}`, { method: 'PATCH', body }),
  adminDeleteProduct: (id) => request(`/products/${id}`, { method: 'DELETE' }),
  adminUploadImages: (id, files) => {
    const fd = new FormData()
    for (const file of files) fd.append('images', file)
    return upload(`/products/${id}/images`, fd)
  },
  adminRemoveImage: (id, url) => request(`/products/${id}/images`, { method: 'DELETE', body: { url } }),

  // reviews — public read, signed-in customers write (one per user per
  // product; verifiedPurchase is computed server-side from delivered orders)
  productReviews: (productId, params = {}) =>
    request(`/reviews/product/${encodeURIComponent(productId)}?${new URLSearchParams(params)}`),
  addReview: (productId, body) =>
    request(`/reviews/${encodeURIComponent(productId)}`, { method: 'POST', body }),
  deleteReview: (id) => request(`/reviews/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // shipping — destination countries + server-side rate quote for the cart
  shippingCountries: () => request('/shipping/countries'),
  shippingRates: (addressId) =>
    request('/shipping/rates', { method: 'POST', body: { addressId } }),

  // admin — shipping settings, country rates, cost report
  adminShippingOverview: () => request('/shipping/admin/overview'),
  adminUpdateShippingConfig: (body) =>
    request('/shipping/admin/config', { method: 'PATCH', body }),
  adminCreateShippingCountry: (body) =>
    request('/shipping/admin/countries', { method: 'POST', body }),
  adminUpdateShippingCountry: (id, body) =>
    request(`/shipping/admin/countries/${id}`, { method: 'PATCH', body }),
  adminDeleteShippingCountry: (id) =>
    request(`/shipping/admin/countries/${id}`, { method: 'DELETE' }),
  adminShippingOrders: () => request('/shipping/admin/orders'),
  adminSetActualShippingCost: (id, actualCostInr) =>
    request(`/shipping/admin/orders/${id}/actual-cost`, {
      method: 'PATCH',
      body: { actualCostInr },
    }),

  // orders — customer + admin
  myOrders: () => request('/orders/me'),
  adminAllOrders: (params = {}) =>
    request(`/orders/admin/all?${new URLSearchParams(params)}`),
  adminUpdateOrderStatus: (id, status, note) =>
    request(`/orders/admin/${id}/status`, { method: 'PATCH', body: { status, note } }),
}

export { BASE as API_BASE }
