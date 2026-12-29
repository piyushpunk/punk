import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../context/StoreContext'
import { useCurrency } from '../context/CurrencyContext'
import { useSeo } from '../lib/seo'
import { api } from '../lib/api'
import { openRazorpayCheckout } from '../lib/razorpay'

const EMPTY_ADDRESS = {
  label: 'Home',
  line1: '',
  line2: '',
  city: '',
  state: '',
  pincode: '',
  country: 'India',
  countryCode: 'IN',
}

const FALLBACK_COUNTRIES = [
  { code: 'IN', name: 'India' },
  { code: 'US', name: 'United States' },
  { code: 'GB', name: 'United Kingdom' },
  { code: 'CA', name: 'Canada' },
  { code: 'AU', name: 'Australia' },
  { code: 'DE', name: 'Germany' },
]

const CUSTOMS_NOTE =
  'Customs duties and import taxes may be payable by the customer on delivery unless they are included in the selected shipping service.'

const etaLabel = (min, max) => {
  if (min && max) return min === max ? `${min} days` : `${min}–${max} days`
  if (max) return `up to ${max} days`
  if (min) return `${min}+ days`
  return ''
}

/**
 * Checkout — Razorpay Standard Web Checkout with server-side shipping rates.
 *
 * Flow: POST /shipping/rates (stored quote, server computes weight + price)
 * → customer picks a service → POST /orders/checkout with addressId,
 * shippingQuoteId and shippingServiceCode (server re-validates the quote and
 * never accepts a client price) → open the Razorpay modal → verify.
 */
export default function CheckoutPage() {
  useSeo({ title: 'Checkout', path: '/checkout', noindex: true })
  const { user, apiLive, cartLines, cartSubtotal, clearCart } = useStore()
  const { fmt, fmtInr, currency } = useCurrency()

  const [addresses, setAddresses] = useState(() => user?.addresses ?? [])
  const [addressId, setAddressId] = useState(
    () => user?.addresses?.find((a) => a.isDefault)?._id ?? user?.addresses?.[0]?._id ?? '',
  )
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(EMPTY_ADDRESS)
  const [countries, setCountries] = useState(FALLBACK_COUNTRIES)

  // Shipping quote (server-side rates for the selected address + cart)
  const [quote, setQuote] = useState(null)
  const [quoteLoading, setQuoteLoading] = useState(false)
  const [quoteError, setQuoteError] = useState('')
  // True while the deployed backend has no /shipping routes yet (old build).
  // Checkout then keeps the previous free-shipping behaviour instead of failing.
  const [legacyShipping, setLegacyShipping] = useState(false)
  const [selectedService, setSelectedService] = useState('')
  const [quoteTick, setQuoteTick] = useState(0)

  const [paying, setPaying] = useState(false)
  const [message, setMessage] = useState('')
  const [invoice, setInvoice] = useState(null) // { order, payment } once the server order exists
  const [done, setDone] = useState(null) // { order, pending } on success

  // Pull the freshest address book (auth cookies → /users/me).
  useEffect(() => {
    if (apiLive !== true || !user) return
    api
      .me()
      .then((data) => {
        const list = data?.user?.addresses ?? []
        setAddresses(list)
        setAddressId((prev) => prev || list.find((a) => a.isDefault)?._id || list[0]?._id || '')
      })
      .catch(() => {})
  }, [apiLive, user])

  // Destination country list (admin-managed; enabled countries only).
  useEffect(() => {
    if (apiLive !== true || !user) return
    api
      .shippingCountries()
      .then((data) => {
        if (Array.isArray(data?.countries) && data.countries.length) setCountries(data.countries)
      })
      .catch(() => {})
  }, [apiLive, user])

  const selectedAddress = addresses.find((a) => a._id === addressId) || null
  const cartKey = cartLines.map((l) => `${l.sku || l.productId}:${l.qty}`).join('|')

  // Fetch shipping options whenever the address or cart changes.
  useEffect(() => {
    if (apiLive !== true || !user || !addressId || cartLines.length === 0) {
      setQuote(null)
      setQuoteError('')
      return undefined
    }
    let cancelled = false
    setQuoteLoading(true)
    setQuoteError('')
    api
      .shippingRates(addressId)
      .then((data) => {
        if (cancelled) return
        setLegacyShipping(false)
        setQuote(data)
        setSelectedService((prev) => {
          const list = data?.options || []
          return list.some((o) => o.serviceCode === prev) ? prev : (list[0]?.serviceCode ?? '')
        })
      })
      .catch((err) => {
        if (cancelled) return
        setQuote(null)
        setSelectedService('')
        // 404 = backend predates the shipping module: keep old checkout working.
        if (err.status === 404) {
          setLegacyShipping(true)
          setQuoteError('')
          return
        }
        setQuoteError(err.message || 'Could not load shipping rates for this address.')
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false)
      })
    return () => {
      cancelled = true
    }
    // cartKey tracks the cart contents without depending on array identity
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiLive, user, addressId, cartKey, quoteTick])

  // Ignore a quote from a previous address while the new one is loading.
  const quoteMatchesAddress = Boolean(
    quote &&
      selectedAddress &&
      quote.destination?.countryCode === (selectedAddress.countryCode || 'IN') &&
      quote.destination?.postalCode === String(selectedAddress.pincode || '').trim(),
  )

  const selectedOption = useMemo(
    () =>
      !quoteMatchesAddress
        ? null
        : quote.options?.find((o) => o.serviceCode === selectedService) || quote.options?.[0] || null,
    [quote, selectedService, quoteMatchesAddress],
  )

  const freeShipThreshold = Number(quote?.pricing?.freeShippingThresholdInr) || 0
  const freeShip = freeShipThreshold > 0 && cartSubtotal >= freeShipThreshold
  const shipping = cartLines.length === 0 || !selectedOption ? 0 : freeShip ? 0 : selectedOption.priceInr
  const taxPercent = Number(quote?.pricing?.taxPercent) || 0
  const tax = Math.round((cartSubtotal + shipping) * (taxPercent / 100))
  const total = useMemo(() => cartSubtotal + shipping + tax, [cartSubtotal, shipping, tax])

  const refreshRates = useCallback(() => setQuoteTick((t) => t + 1), [])

  // ── Address creation ───────────────────────────────────────────────────────
  const saveAddress = async (e) => {
    e.preventDefault()
    setMessage('')
    const required = ['line1', 'city', 'state', 'pincode']
    for (const key of required) {
      if (!String(form[key]).trim()) return setMessage('Please fill every required field.')
    }
    const code = form.countryCode || 'IN'
    const zip = form.pincode.trim()
    if (code === 'IN' && !/^\d{6}$/.test(zip)) return setMessage('Indian pincode must be 6 digits.')
    if (code !== 'IN' && !/^[A-Za-z0-9][A-Za-z0-9 -]{1,11}$/.test(zip)) {
      return setMessage('Please enter a valid postal / ZIP code.')
    }
    try {
      const country = countries.find((c) => c.code === code)
      const data = await api.addAddress({
        ...form,
        pincode: zip,
        countryCode: code,
        country: country?.name || form.country || 'India',
        isDefault: addresses.length === 0,
      })
      const list = data?.addresses ?? []
      setAddresses(list)
      setAddressId(data?.addressId || list[list.length - 1]?._id || '')
      setForm(EMPTY_ADDRESS)
      setShowForm(false)
    } catch (err) {
      setMessage(err.message || 'Could not save that address.')
    }
  }

  // ── Payment ────────────────────────────────────────────────────────────────
  const openModal = async (payment, keyId, rzpOrderId) => {
    if (!keyId) throw new Error('Razorpay is not configured on the server.')
    await openRazorpayCheckout({
      key: keyId,
      amount: payment.amount, // paise, from the server
      currency: payment.currency,
      order_id: rzpOrderId,
      name: 'PWIET',
      description: 'PWIET order',
      prefill: {
        name: user?.name ?? '',
        email: user?.email ?? '',
        contact: user?.phone || undefined,
      },
      notes: { paymentId: String(payment.id) },
      theme: { color: '#111111' },
      retry: { enabled: true },
      handler: async (resp) => {
        try {
          await api.verifyPayment({
            razorpayOrderId: resp.razorpay_order_id,
            razorpayPaymentId: resp.razorpay_payment_id,
            razorpaySignature: resp.razorpay_signature,
          })
          setDone({ order: invoice?.order, pending: false })
          setInvoice(null)
          clearCart().catch(() => {})
        } catch (err) {
          setMessage(
            err.message || 'We could not verify your payment. Please contact support before retrying.',
          )
        } finally {
          setPaying(false)
        }
      },
      modal: {
        ondismiss: () => {
          setPaying(false)
          setMessage('Payment cancelled — your order is saved. Use “Retry payment” to pay again.')
        },
      },
      onFailed: (resp) => {
        setPaying(false)
        setMessage(resp?.error?.description || 'The payment failed. Please try again.')
      },
    })
  }

  const pay = async () => {
    setMessage('')
    if (paying) return
    if (!addressId) return setMessage('Select a delivery address first.')
    if (!legacyShipping && (!quote || !selectedOption)) return setMessage('Select a shipping method first.')
    setPaying(true)
    try {
      // Reuse an already-created order (retry) instead of placing a new one.
      let order = invoice?.order
      let payment = invoice?.payment

      if (!order) {
        const data = await api.checkoutOrder({
          addressId,
          ...(quote && selectedOption
            ? { shippingQuoteId: quote.quoteId, shippingServiceCode: selectedOption.serviceCode }
            : {}),
        })
        order = data.order
        payment = data.payment
        setInvoice({ order, payment })
        if (!data.razorpayConfigured) {
          setDone({ order, pending: true })
          setInvoice(null)
          clearCart().catch(() => {})
          setPaying(false)
          return
        }
      }

      let rzpOrderId = payment.razorpayOrderId
      let keyId = payment.razorpayKeyId || import.meta.env.VITE_RAZORPAY_KEY_ID

      if (!rzpOrderId) {
        const created = await api.razorpayOrder(payment.id)
        rzpOrderId = created.razorpayOrderId
        keyId = created.razorpayKeyId || keyId
        setInvoice({ order, payment: { ...payment, razorpayOrderId: rzpOrderId, razorpayKeyId: keyId } })
      }

      await openModal(payment, keyId, rzpOrderId)
    } catch (err) {
      setMessage(err.message || 'Could not start the payment. Please try again.')
      // A shipping quote that expired (or changed) is refreshed automatically.
      if (/quote|cart changed|shipping/i.test(err.message || '')) refreshRates()
      setPaying(false)
    }
  }

  // ── Views ──────────────────────────────────────────────────────────────────
  if (done) {
    return (
      <div className="bg-bg-primary">
        <div className="ak-shell py-20">
          <div className="mx-auto max-w-lg border border-line-soft bg-bg-primary p-8 text-center sm:p-10">
            <p className="font-wordmark text-3xl tracking-[-0.01em]">PWIET</p>
            <h1 className="mt-4 text-lg font-medium">
              {done.pending ? 'Order placed' : 'Payment successful'}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-ink-soft">
              {done.pending
                ? 'Your order is saved and marked pending payment — our team will confirm it shortly.'
                : 'Thank you — we have received your payment and your order is confirmed.'}
            </p>
            {done.order?.orderNumber && (
              <p className="mt-4 text-[11px] uppercase tracking-[0.22em] text-ink-soft">
                Order {done.order.orderNumber}
              </p>
            )}
            <div className="mt-8 flex flex-col gap-3">
              {done.order?._id ? (
                <Link to={`/orders/${done.order._id}`} className="ak-btn-outline">View This Order</Link>
              ) : (
                <Link to="/orders" className="ak-btn-outline">View My Orders</Link>
              )}
              <Link to="/new-arrivals" className="ak-btn-dark">Continue Shopping</Link>
            </div>
            <p className="mt-4 text-[11px] text-ink-soft">
              A confirmation email with your order details is on its way — the order also lives in your order history.
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="bg-bg-primary">
        <div className="ak-shell flex flex-col items-center py-28 text-center">
          <h1 className="ak-section-title">Sign in to check out</h1>
          <p className="mt-2 text-sm text-ink-soft">
            An account is needed to save your order and delivery address.
          </p>
          <div className="mt-8 flex gap-3">
            <Link to="/login" className="ak-btn-dark">Log In</Link>
            <Link to="/register" className="ak-btn-outline">Create Account</Link>
          </div>
        </div>
      </div>
    )
  }

  if (apiLive === false) {
    return (
      <div className="bg-bg-primary">
        <div className="ak-shell flex flex-col items-center py-28 text-center">
          <h1 className="ak-section-title">Checkout is unavailable</h1>
          <p className="mt-2 text-sm text-ink-soft">
            We can’t reach our servers right now. Please try again in a moment.
          </p>
          <Link to="/cart" className="ak-btn-outline mt-8">Back to Bag</Link>
        </div>
      </div>
    )
  }

  // Order already created but not yet paid (modal dismissed / retry).
  if (invoice) {
    return (
      <div className="bg-bg-primary">
        <div className="ak-shell py-20">
          <div className="mx-auto max-w-lg border border-line-soft bg-bg-primary p-8 text-center sm:p-10">
            <h1 className="ak-section-title text-left">Complete your payment</h1>
            <p className="mt-3 text-sm leading-relaxed text-ink-soft">
              Your order {invoice.order?.orderNumber} is reserved. Finish payment to confirm it.
            </p>
            {message && <p className="mt-4 text-[12px] font-medium text-accent">{message}</p>}
            <button type="button" onClick={pay} disabled={paying} className="ak-btn-dark mt-6 w-full">
              {paying ? 'Opening…' : 'Retry payment'}
            </button>
            <Link
              to="/account"
              className="mt-4 block text-center text-[11px] uppercase tracking-[0.2em] text-ink-soft underline-offset-4 hover:underline"
            >
              Pay later
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (cartLines.length === 0) {
    return (
      <div className="ak-shell py-28 text-center">
        <h1 className="ak-section-title">Nothing to check out</h1>
        <Link to="/new-arrivals" className="ak-btn-dark mt-8">Shop New Arrivals</Link>
      </div>
    )
  }

  const canPay = Boolean(
    addressId &&
      !quoteLoading &&
      !paying &&
      (legacyShipping || (quote && quoteMatchesAddress && selectedOption)),
  )

  return (
    <div className="bg-bg-primary">
      <div className="ak-shell py-10 sm:py-14">
        <h1 className="ak-section-title">Checkout</h1>

        <div className="mt-8 grid gap-12 lg:grid-cols-[1fr_360px]">
          {/* delivery address */}
          <section>
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.24em]">Delivery Address</h2>

            {addresses.length > 0 && (
              <ul className="mt-5 space-y-3">
                {addresses.map((a) => (
                  <li key={a._id}>
                    <label
                      className={`flex cursor-pointer gap-3 border p-4 text-sm ${
                        addressId === a._id ? 'border-ink bg-bg-primary' : 'border-line-soft bg-bg-primary/60'
                      }`}
                    >
                      <input
                        type="radio"
                        name="address"
                        checked={addressId === a._id}
                        onChange={() => setAddressId(a._id)}
                        className="mt-0.5"
                      />
                      <span>
                        <span className="text-[10px] uppercase tracking-[0.18em] text-ink-soft">
                          {a.label || 'Address'}
                        </span>
                        <span className="mt-1 block">
                          {a.line1}
                          {a.line2 ? `, ${a.line2}` : ''}
                          <br />
                          {a.city}, {a.state} — {a.pincode}
                          <br />
                          {a.country || 'India'}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}

            {!showForm && (
              <button
                type="button"
                onClick={() => setShowForm(true)}
                className="ak-btn-outline mt-4"
              >
                {addresses.length ? 'Add another address' : 'Add a delivery address'}
              </button>
            )}

            {showForm && (
              <form onSubmit={saveAddress} className="mt-5 space-y-3 border border-line-soft bg-bg-primary p-5">
                <div>
                  <label htmlFor="label" className="ak-label">Label</label>
                  <input
                    id="label"
                    className="ak-input"
                    value={form.label}
                    onChange={(e) => setForm({ ...form, label: e.target.value })}
                    placeholder="Home / Office"
                  />
                </div>
                <div>
                  <label htmlFor="line1" className="ak-label">Address line 1</label>
                  <input
                    id="line1"
                    className="ak-input"
                    value={form.line1}
                    onChange={(e) => setForm({ ...form, line1: e.target.value })}
                    placeholder="House / street"
                    required
                  />
                </div>
                <div>
                  <label htmlFor="line2" className="ak-label">Address line 2 (optional)</label>
                  <input
                    id="line2"
                    className="ak-input"
                    value={form.line2}
                    onChange={(e) => setForm({ ...form, line2: e.target.value })}
                    placeholder="Landmark, area"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label htmlFor="country" className="ak-label">Country</label>
                    <select
                      id="country"
                      className="ak-input"
                      value={form.countryCode}
                      onChange={(e) => {
                        const c = countries.find((x) => x.code === e.target.value)
                        setForm({ ...form, countryCode: e.target.value, country: c?.name || e.target.value })
                      }}
                      required
                    >
                      {countries.map((c) => (
                        <option key={c.code} value={c.code}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="city" className="ak-label">City</label>
                    <input
                      id="city"
                      className="ak-input"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="state" className="ak-label">State / Province</label>
                    <input
                      id="state"
                      className="ak-input"
                      value={form.state}
                      onChange={(e) => setForm({ ...form, state: e.target.value })}
                      required
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="pincode" className="ak-label">
                    {form.countryCode === 'IN' ? 'Pincode' : 'ZIP / Postal code'}
                  </label>
                  <input
                    id="pincode"
                    className="ak-input"
                    inputMode={form.countryCode === 'IN' ? 'numeric' : 'text'}
                    maxLength={form.countryCode === 'IN' ? 6 : 12}
                    value={form.pincode}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        pincode:
                          form.countryCode === 'IN'
                            ? e.target.value.replace(/\D/g, '')
                            : e.target.value.replace(/[^A-Za-z0-9 -]/g, '').toUpperCase(),
                      })
                    }
                    required
                  />
                </div>
                <div className="flex gap-3 pt-2">
                  <button type="submit" className="ak-btn-dark">Save Address</button>
                  <button type="button" onClick={() => setShowForm(false)} className="ak-btn-outline">
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {/* shipping method */}
            <div className="mt-12">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[12px] font-semibold uppercase tracking-[0.24em]">Shipping Method</h2>
                <button
                  type="button"
                  onClick={refreshRates}
                  disabled={quoteLoading || !addressId}
                  className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ink-soft hover:text-ink disabled:opacity-50"
                >
                  {quoteLoading ? 'Loading…' : '↻ Refresh rates'}
                </button>
              </div>

              {!addressId && (
                <p className="mt-4 text-sm text-ink-soft">
                  Add or select a delivery address to see shipping options.
                </p>
              )}

              {addressId && quoteLoading && !quote && (
                <p className="mt-4 text-sm text-ink-soft">Calculating shipping options…</p>
              )}

              {legacyShipping && (
                <p className="mt-4 border border-line-soft bg-bg-primary p-4 text-[12px] leading-relaxed text-ink-soft">
                  Online shipping rates are not active yet. Standard delivery is free while we finish the shipping
                  service update.
                </p>
              )}

              {quoteError && (
                <div className="mt-4 border border-accent bg-accent/10 p-4 text-sm text-accent">
                  <p>{quoteError}</p>
                  <button type="button" onClick={refreshRates} className="ak-btn-outline mt-3">Try again</button>
                </div>
              )}

              {quote?.options?.length > 0 && (
                <>
                  <ul className="mt-4 space-y-3">
                    {quote.options.map((o) => {
                      const active = selectedOption?.serviceCode === o.serviceCode
                      const eta = etaLabel(o.etaMinDays, o.etaMaxDays)
                      return (
                        <li key={o.serviceCode}>
                          <label
                            className={`flex cursor-pointer items-start justify-between gap-3 border p-4 text-sm ${
                              active ? 'border-ink bg-bg-primary' : 'border-line-soft bg-bg-primary/60'
                            }`}
                          >
                            <span className="flex gap-3">
                              <input
                                type="radio"
                                name="shipping"
                                checked={active}
                                onChange={() => setSelectedService(o.serviceCode)}
                                className="mt-0.5"
                              />
                              <span>
                                <span className="block font-medium">{o.serviceName || o.carrier}</span>
                                <span className="mt-0.5 block text-[11px] uppercase tracking-[0.14em] text-ink-soft">
                                  {o.carrier} · {o.tier === 'express' ? 'Express' : 'Economy'}
                                  {eta ? ` · Est. ${eta}` : ''}
                                </span>
                                {o.source === 'fallback' && (
                                  <span className="mt-1 block text-[11px] text-ink-soft">
                                    Standard rate — live courier quote is not available for this destination right now.
                                  </span>
                                )}
                              </span>
                            </span>
                            <span className="shrink-0 font-semibold">
                              {freeShip || o.priceInr === 0 ? 'FREE' : fmt(o.priceInr)}
                            </span>
                          </label>
                        </li>
                      )
                    })}
                  </ul>

                  {quote.warnings?.length > 0 && (
                    <p className="mt-3 text-[11px] leading-relaxed text-ink-soft">{quote.warnings[0]}</p>
                  )}
                  {selectedAddress && quote.parcel && (
                    <p className="mt-3 text-[11px] text-ink-soft">
                      Parcel: {quote.parcel.totalItems} item{quote.parcel.totalItems === 1 ? '' : 's'} ·{' '}
                      {(quote.parcel.actualWeightGrams / 1000).toFixed(2)} kg packed weight ·{' '}
                      {quote.parcel.parcels} parcel{quote.parcel.parcels === 1 ? '' : 's'} · ships from Delhi, India
                    </p>
                  )}
                  {selectedOption && (
                    <p className="mt-3 border border-line-soft bg-bg-primary p-3 text-[11px] leading-relaxed text-ink-soft">
                      Delivery time is an estimate, not a guaranteed date. {CUSTOMS_NOTE}
                    </p>
                  )}
                </>
              )}
            </div>
          </section>

          {/* order summary */}
          <aside className="h-fit border border-line-soft bg-bg-primary p-6 lg:sticky lg:top-32">
            <h2 className="text-[12px] font-semibold uppercase tracking-[0.24em]">Order Summary</h2>
            <ul className="mt-4 space-y-1 text-sm text-ink-soft">
              {cartLines.map((l) => (
                <li key={`${l.productId}-${l.size}-${l.color}`} className="flex justify-between gap-3">
                  <span className="truncate">
                    {l.product.name} × {l.qty}
                  </span>
                  <span className="shrink-0">{fmt((l.price ?? l.product.salePrice ?? l.product.price) * l.qty)}</span>
                </li>
              ))}
            </ul>

            <dl className="mt-5 space-y-3 border-t border-line-soft pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-soft">Product price</dt>
                <dd>{fmt(cartSubtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-soft">
                  Shipping
                  {selectedOption?.carrier ? (
                    <span className="block text-[10px] uppercase tracking-[0.14em]">
                      {selectedOption.carrier}
                    </span>
                  ) : null}
                </dt>
                <dd>
                  {quoteLoading
                    ? 'Calculating…'
                    : legacyShipping
                      ? 'FREE'
                      : !selectedOption
                        ? '—'
                        : freeShip || shipping === 0
                          ? 'FREE'
                          : fmt(shipping)}
                </dd>
              </div>
              {tax > 0 && (
                <div className="flex justify-between">
                  <dt className="text-ink-soft">Taxes ({taxPercent}%)</dt>
                  <dd>{fmt(tax)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-line-soft pt-3 text-base font-semibold">
                <dt>Total</dt>
                <dd>{fmt(total)}</dd>
              </div>
            </dl>

            {message && <p className="mt-4 text-[12px] font-medium text-accent">{message}</p>}

            <button type="button" onClick={pay} disabled={!canPay} className="ak-btn-dark mt-6 w-full disabled:opacity-50">
              {paying ? 'Processing…' : `Pay ${fmt(total)}`}
            </button>
            {!quote && !legacyShipping && !quoteLoading && addressId && (
              <p className="mt-2 text-center text-[10px] text-ink-soft">Shipping must be calculated before payment.</p>
            )}
            <p className="mt-3 text-center text-[10px] uppercase tracking-[0.18em] text-ink-soft">
              Secure payment via Razorpay
            </p>
            {currency !== 'INR' && (
              <p className="mt-2 text-center text-[10px] leading-relaxed text-ink-soft">
                Charged in INR ({fmtInr(total)}) — {currency} amount is approximate.
              </p>
            )}
            <Link
              to="/cart"
              className="mt-4 block text-center text-[11px] uppercase tracking-[0.2em] text-ink-soft underline-offset-4 hover:underline"
            >
              Back to Bag
            </Link>
          </aside>
        </div>
      </div>
    </div>
  )
}
