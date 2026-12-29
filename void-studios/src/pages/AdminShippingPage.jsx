import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStore } from '../context/StoreContext'
import { useCurrency } from '../context/CurrencyContext'
import { useSeo } from '../lib/seo'
import { api } from '../lib/api'

// ==================================================================
// AdminShippingPage — shipping settings, country fallback rates,
// provider status, and per-order shipping cost / margin report.
// Courier API secrets live in Render env vars, never here.
// ==================================================================

const ZONES = ['India', 'USA', 'UK', 'Canada', 'Australia', 'Europe', 'Asia', 'Rest of World']

const labelCls = 'block text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-soft'
const inputCls =
  'mt-1.5 w-full border border-line-soft bg-bg-primary px-3 py-2 text-sm text-ink focus:border-ink focus:outline-none'

const NumField = ({ label, value, onChange, step = 1, min = 0 }) => (
  <div>
    <label className={labelCls}>{label}</label>
    <input
      type="number"
      min={min}
      step={step}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
      className={inputCls}
    />
  </div>
)

const countryToDraft = (c) => ({
  name: c.name,
  zone: c.zone,
  enabled: c.enabled,
  fallbackEconomyInr: c.fallbackEconomyInr,
  fallbackExpressInr: c.fallbackExpressInr,
  fallbackEtaEconomyMin: c.fallbackEtaEconomyMin,
  fallbackEtaEconomyMax: c.fallbackEtaEconomyMax,
  fallbackEtaExpressMin: c.fallbackEtaExpressMin,
  fallbackEtaExpressMax: c.fallbackEtaExpressMax,
})

export default function AdminShippingPage() {
  useSeo({ title: 'Shipping Admin', path: '/admin/shipping', noindex: true })
  const { user, apiLive, toast } = useStore()
  const { fmt, fmtInr, currency } = useCurrency()
  const isAdmin = user?.role === 'admin'

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [cfg, setCfg] = useState(null)
  const [draft, setDraft] = useState(null)
  const [providers, setProviders] = useState([])
  const [countries, setCountries] = useState([])
  const [countryDrafts, setCountryDrafts] = useState({})
  const [postalOpen, setPostalOpen] = useState({})
  const [postalDrafts, setPostalDrafts] = useState({})
  const [report, setReport] = useState({ rows: [], summary: null })
  const [actualDrafts, setActualDrafts] = useState({})
  const [busy, setBusy] = useState(false)
  const [newCountry, setNewCountry] = useState({
    code: '',
    name: '',
    zone: 'Rest of World',
    fallbackEconomyInr: '',
    fallbackExpressInr: '',
  })

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [ov, rep] = await Promise.all([api.adminShippingOverview(), api.adminShippingOrders()])
      setCfg(ov.config)
      setDraft(JSON.parse(JSON.stringify(ov.config)))
      setProviders(ov.providers || [])
      const list = ov.countries || []
      setCountries(list)
      const drafts = {}
      const postals = {}
      for (const c of list) {
        drafts[c._id] = countryToDraft(c)
        postals[c._id] = JSON.stringify(c.postalOverrides || [], null, 2)
      }
      setCountryDrafts(drafts)
      setPostalDrafts(postals)
      setReport(rep || { rows: [], summary: null })
    } catch (err) {
      setError(err.message || 'Could not load shipping settings.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (apiLive && isAdmin) load()
  }, [apiLive, isAdmin, load])

  // ── guards ──────────────────────────────────────────────────────
  if (!isAdmin) {
    return (
      <div className="ak-shell py-24 text-center">
        <h1 className="ak-section-title">Admin access required</h1>
        <p className="mt-2 text-sm text-ink-soft">Sign in with an admin account to manage shipping.</p>
        <Link to="/" className="ak-btn-outline mt-8">Back to Store</Link>
      </div>
    )
  }

  // ── handlers ────────────────────────────────────────────────────
  const setNested = (section, key, value) =>
    setDraft((d) => ({ ...d, [section]: { ...d[section], [key]: value } }))

  const toggleProvider = (key, enabled) =>
    setDraft((d) => ({ ...d, providers: { ...d.providers, [key]: { enabled } } }))

  const saveConfig = async () => {
    setBusy(true)
    try {
      const payload = {
        origin: draft.origin,
        parcel: draft.parcel,
        volumetricDivisors: draft.volumetricDivisors,
        pricing: draft.pricing,
        providers: draft.providers,
        quoteTtlMinutes: draft.quoteTtlMinutes,
      }
      const data = await api.adminUpdateShippingConfig(payload)
      setCfg(data.config)
      setDraft(JSON.parse(JSON.stringify(data.config)))
      setProviders(data.providers || providers)
      toast('Shipping settings saved')
    } catch (err) {
      toast(err.message || 'Could not save settings')
    } finally {
      setBusy(false)
    }
  }

  const patchCountryDraft = (id, patch) =>
    setCountryDrafts((d) => ({ ...d, [id]: { ...d[id], ...patch } }))

  const saveCountry = async (c) => {
    setBusy(true)
    try {
      const data = await api.adminUpdateShippingCountry(c._id, countryDrafts[c._id])
      setCountries((prev) => prev.map((x) => (x._id === c._id ? data.country : x)))
      setCountryDrafts((d) => ({ ...d, [c._id]: countryToDraft(data.country) }))
      toast(`${data.country.name} updated`)
    } catch (err) {
      toast(err.message || 'Could not update country')
    } finally {
      setBusy(false)
    }
  }

  const savePostalRules = async (c) => {
    let parsed
    try {
      parsed = JSON.parse(postalDrafts[c._id] || '[]')
      if (!Array.isArray(parsed)) throw new Error('Must be a JSON array')
    } catch (err) {
      return toast(`Postal rules: ${err.message}`)
    }
    setBusy(true)
    try {
      const data = await api.adminUpdateShippingCountry(c._id, { postalOverrides: parsed })
      setCountries((prev) => prev.map((x) => (x._id === c._id ? data.country : x)))
      setPostalDrafts((d) => ({ ...d, [c._id]: JSON.stringify(data.country.postalOverrides || [], null, 2) }))
      toast(`Postal rules saved for ${data.country.name}`)
    } catch (err) {
      toast(err.message || 'Could not save postal rules')
    } finally {
      setBusy(false)
    }
  }

  const addCountry = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      const payload = {
        code: newCountry.code.trim().toUpperCase(),
        name: newCountry.name.trim(),
        zone: newCountry.zone,
        enabled: true,
        fallbackEconomyInr: Number(newCountry.fallbackEconomyInr) || 0,
        fallbackExpressInr: Number(newCountry.fallbackExpressInr) || 0,
      }
      const data = await api.adminCreateShippingCountry(payload)
      setCountries((prev) => [...prev, data.country])
      setCountryDrafts((d) => ({ ...d, [data.country._id]: countryToDraft(data.country) }))
      setPostalDrafts((d) => ({ ...d, [data.country._id]: '[]' }))
      setNewCountry({ code: '', name: '', zone: 'Rest of World', fallbackEconomyInr: '', fallbackExpressInr: '' })
      toast(`${data.country.name} added`)
    } catch (err) {
      toast(err.message || 'Could not add country')
    } finally {
      setBusy(false)
    }
  }

  const removeCountry = async (c) => {
    if (!window.confirm(`Remove ${c.name} from shipping destinations?`)) return
    setBusy(true)
    try {
      await api.adminDeleteShippingCountry(c._id)
      setCountries((prev) => prev.filter((x) => x._id !== c._id))
      toast(`${c.name} removed`)
    } catch (err) {
      toast(err.message || 'Could not remove country')
    } finally {
      setBusy(false)
    }
  }

  const saveActualCost = async (row) => {
    const raw = actualDrafts[row.orderId]
    const value = raw === '' || raw === undefined ? null : Number(raw)
    setBusy(true)
    try {
      await api.adminSetActualShippingCost(row.orderId, value)
      toast(`Actual cost saved for ${row.orderNumber}`)
      const rep = await api.adminShippingOrders()
      setReport(rep)
      setActualDrafts((d) => ({ ...d, [row.orderId]: '' }))
    } catch (err) {
      toast(err.message || 'Could not save actual cost')
    } finally {
      setBusy(false)
    }
  }

  if (!cfg || !draft) {
    return (
      <div className="ak-shell py-16">
        <h1 className="ak-section-title">Shipping</h1>
        {error ? (
          <div className="mt-6 max-w-lg">
            <p className="border border-accent bg-accent/10 px-4 py-3 text-sm text-accent">{error}</p>
            <button type="button" onClick={load} className="ak-btn-outline mt-4">Retry</button>
          </div>
        ) : (
          <p className="mt-6 text-sm text-ink-soft">{loading ? 'Loading shipping settings…' : 'Loading…'}</p>
        )}
      </div>
    )
  }

  return (
    <div className="bg-bg-primary">
      <div className="ak-shell py-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-accent">Admin</p>
            <h1 className="ak-section-title mt-1">Shipping</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={load} disabled={loading} className="ak-btn-outline">
              {loading ? 'Refreshing…' : '↻ Refresh'}
            </button>
            <Link to="/admin" className="ak-btn-outline">← Product Admin</Link>
          </div>
        </div>
        <p className="mt-3 max-w-3xl text-[12px] leading-relaxed text-ink-soft">
          Courier API keys are stored only in the server environment (Render). Fallback rates are what customers pay when
          a live courier quote is not available; they are labelled “Standard rate” at checkout. All amounts are INR.
        </p>

        {/* ── Providers ── */}
        <section className="mt-10 border border-line-soft p-6">
          <h2 className="text-sm font-semibold uppercase tracking-[0.22em]">Courier providers</h2>
          <ul className="mt-4 space-y-3">
            {providers.map((p) => {
              const enabled = draft.providers?.[p.key]?.enabled ?? false
              return (
                <li key={p.key} className="flex flex-wrap items-center justify-between gap-3 border border-line-soft p-4">
                  <div>
                    <p className="text-sm font-semibold">{p.label}</p>
                    <p className="mt-1 text-[12px] text-ink-soft">{p.note}</p>
                  </div>
                  <div className="flex items-center gap-4">
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-[0.16em] ${
                        p.liveAvailable ? 'text-ink' : 'text-ink-soft'
                      }`}
                    >
                      {p.liveAvailable ? 'Live ready' : 'Fallback only'}
                    </span>
                    <label className="flex items-center gap-2 text-[11px] uppercase tracking-[0.14em]">
                      <input
                        type="checkbox"
                        checked={enabled}
                        disabled={p.key === 'indiapost'}
                        onChange={(e) => toggleProvider(p.key, e.target.checked)}
                      />
                      Enabled
                    </label>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>

        {/* ── Parcel + origin + pricing ── */}
        <section className="mt-6 border border-line-soft p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.22em]">Origin, parcel &amp; pricing</h2>
            <button type="button" onClick={saveConfig} disabled={busy} className="ak-btn-dark disabled:opacity-50">
              {busy ? 'Saving…' : 'Save settings'}
            </button>
          </div>

          <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-soft">Origin warehouse</p>
          <div className="mt-2 grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
            <div>
              <label className={labelCls}>Origin PIN code</label>
              <input className={inputCls} value={draft.origin.pincode} onChange={(e) => setNested('origin', 'pincode', e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>City</label>
              <input className={inputCls} value={draft.origin.city} onChange={(e) => setNested('origin', 'city', e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>State</label>
              <input className={inputCls} value={draft.origin.state} onChange={(e) => setNested('origin', 'state', e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>Country</label>
              <input className={inputCls} value={draft.origin.country} onChange={(e) => setNested('origin', 'country', e.target.value)} />
            </div>
            <div>
              <label className={labelCls}>Country code</label>
              <input className={inputCls} value={draft.origin.countryCode} maxLength={2} onChange={(e) => setNested('origin', 'countryCode', e.target.value.toUpperCase())} />
            </div>
          </div>

          <p className="mt-6 text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-soft">
            Default parcel (one packed T-shirt; weight sums for multiple items)
          </p>
          <div className="mt-2 grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
            <NumField label="Packed weight (g)" value={draft.parcel.defaultWeightGrams} onChange={(v) => setNested('parcel', 'defaultWeightGrams', v)} />
            <NumField label="Max weight / parcel (g)" value={draft.parcel.maxWeightPerParcelGrams} onChange={(v) => setNested('parcel', 'maxWeightPerParcelGrams', v)} />
            <NumField label="Length (cm)" value={draft.parcel.lengthCm} onChange={(v) => setNested('parcel', 'lengthCm', v)} />
            <NumField label="Width (cm)" value={draft.parcel.widthCm} onChange={(v) => setNested('parcel', 'widthCm', v)} />
            <NumField label="Height (cm)" value={draft.parcel.heightCm} onChange={(v) => setNested('parcel', 'heightCm', v)} />
          </div>

          <p className="mt-6 text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-soft">
            Volumetric divisors — (L × W × H) ÷ divisor, per courier
          </p>
          <div className="mt-2 grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {['shiprocket', 'dhl', 'ups', 'indiapost', 'fallback'].map((k) => (
              <NumField
                key={k}
                label={k}
                value={draft.volumetricDivisors[k]}
                onChange={(v) => setNested('volumetricDivisors', k, v)}
              />
            ))}
          </div>

          <p className="mt-6 text-[10px] font-semibold uppercase tracking-[0.22em] text-ink-soft">
            Pricing &amp; buffers (customer sees only the final shipping charge)
          </p>
          <div className="mt-2 grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
            <NumField label="Markup %" value={draft.pricing.markupPercent} onChange={(v) => setNested('pricing', 'markupPercent', v)} />
            <NumField label="Fixed buffer (₹)" value={draft.pricing.fixedBufferInr} onChange={(v) => setNested('pricing', 'fixedBufferInr', v)} />
            <NumField label="Minimum shipping charge (₹)" value={draft.pricing.minShippingChargeInr} onChange={(v) => setNested('pricing', 'minShippingChargeInr', v)} />
            <NumField label="Free shipping threshold (₹, 0 = off)" value={draft.pricing.freeShippingThresholdInr} onChange={(v) => setNested('pricing', 'freeShippingThresholdInr', v)} />
            <NumField label="Currency conversion buffer %" value={draft.pricing.currencyConversionBufferPercent} onChange={(v) => setNested('pricing', 'currencyConversionBufferPercent', v)} />
            <NumField label="Packaging cost / parcel (₹)" value={draft.pricing.packagingCostInr} onChange={(v) => setNested('pricing', 'packagingCostInr', v)} />
            <NumField label="Shipping GST %" value={draft.pricing.shippingGstPercent} onChange={(v) => setNested('pricing', 'shippingGstPercent', v)} />
            <NumField label="Payment gateway fee %" value={draft.pricing.paymentGatewayFeePercent} onChange={(v) => setNested('pricing', 'paymentGatewayFeePercent', v)} />
            <NumField label="Default production cost (₹)" value={draft.pricing.defaultProductionCostInr} onChange={(v) => setNested('pricing', 'defaultProductionCostInr', v)} />
            <NumField label="Customer tax % (shown at checkout)" value={draft.pricing.taxPercent} onChange={(v) => setNested('pricing', 'taxPercent', v)} />
            <NumField label="Quote validity (minutes)" value={draft.quoteTtlMinutes} onChange={(v) => setDraft((d) => ({ ...d, quoteTtlMinutes: v }))} />
          </div>
        </section>

        {/* ── Countries ── */}
        <section className="mt-6 border border-line-soft p-6">
          <h2 className="text-sm font-semibold uppercase tracking-[0.22em]">Country rates ({countries.length})</h2>
          <p className="mt-2 text-[12px] text-ink-soft">
            Fallback rates are per parcel in INR. Disable a country to stop shipping there. Postal rules override the
            country rate when the postal code starts with a prefix (e.g. US “98”).
          </p>

          <div className="mt-4 overflow-x-auto border border-line-soft">
            <table className="w-full min-w-[1100px] text-left text-[12px]">
              <thead>
                <tr className="border-b border-line-soft text-[10px] uppercase tracking-[0.16em] text-ink-soft">
                  <th className="px-3 py-2">Country</th>
                  <th className="px-3 py-2">Zone</th>
                  <th className="px-3 py-2">Enabled</th>
                  <th className="px-3 py-2">Economy ₹</th>
                  <th className="px-3 py-2">Eco days</th>
                  <th className="px-3 py-2">Express ₹</th>
                  <th className="px-3 py-2">Exp days</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {countries.map((c) => {
                  const d = countryDrafts[c._id] || countryToDraft(c)
                  return (
                    <FragmentRow
                      key={c._id}
                      c={c}
                      d={d}
                      busy={busy}
                      postalOpen={!!postalOpen[c._id]}
                      postalDrafts={postalDrafts}
                      onPatch={(patch) => patchCountryDraft(c._id, patch)}
                      onSave={() => saveCountry(c)}
                      onDelete={() => removeCountry(c)}
                      onTogglePostal={() => setPostalOpen((o) => ({ ...o, [c._id]: !o[c._id] }))}
                      onPostalChange={(v) => setPostalDrafts((p) => ({ ...p, [c._id]: v }))}
                      onSavePostal={() => savePostalRules(c)}
                    />
                  )
                })}
              </tbody>
            </table>
          </div>

          <form onSubmit={addCountry} className="mt-5 flex flex-wrap items-end gap-3 border border-line-soft p-4">
            <div className="w-20">
              <label className={labelCls}>Code</label>
              <input className={inputCls} maxLength={2} value={newCountry.code} onChange={(e) => setNewCountry({ ...newCountry, code: e.target.value.toUpperCase() })} required />
            </div>
            <div className="w-44">
              <label className={labelCls}>Country name</label>
              <input className={inputCls} value={newCountry.name} onChange={(e) => setNewCountry({ ...newCountry, name: e.target.value })} required />
            </div>
            <div className="w-44">
              <label className={labelCls}>Zone</label>
              <select className={inputCls} value={newCountry.zone} onChange={(e) => setNewCountry({ ...newCountry, zone: e.target.value })}>
                {ZONES.map((z) => (
                  <option key={z} value={z}>{z}</option>
                ))}
              </select>
            </div>
            <div className="w-32">
              <label className={labelCls}>Economy ₹</label>
              <input type="number" min="0" className={inputCls} value={newCountry.fallbackEconomyInr} onChange={(e) => setNewCountry({ ...newCountry, fallbackEconomyInr: e.target.value })} required />
            </div>
            <div className="w-32">
              <label className={labelCls}>Express ₹</label>
              <input type="number" min="0" className={inputCls} value={newCountry.fallbackExpressInr} onChange={(e) => setNewCountry({ ...newCountry, fallbackExpressInr: e.target.value })} required />
            </div>
            <button type="submit" disabled={busy} className="ak-btn-outline !mt-0">+ Add country</button>
          </form>
        </section>

        {/* ── Cost report ── */}
        <section className="mt-6 border border-line-soft p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.22em]">Shipping cost &amp; margin report</h2>
            {report.summary && (
              <div className="flex flex-wrap gap-4 text-[11px] text-ink-soft">
                <span>Orders: <strong className="text-ink">{report.summary.orders}</strong></span>
                <span>Customer shipping: <strong className="text-ink">{fmtInr(report.summary.customerShippingInr)}</strong></span>
                <span>Courier cost: <strong className="text-ink">{fmtInr(report.summary.actualKnownCourierCostInr)}</strong></span>
                <span>Contribution margin: <strong className="text-ink">{fmtInr(report.summary.contributionMarginInr)}</strong></span>
              </div>
            )}
          </div>

          <div className="mt-4 overflow-x-auto border border-line-soft">
            <table className="w-full min-w-[1100px] text-left text-[12px]">
              <thead>
                <tr className="border-b border-line-soft text-[10px] uppercase tracking-[0.16em] text-ink-soft">
                  <th className="px-3 py-2">Order</th>
                  <th className="px-3 py-2">Destination</th>
                  <th className="px-3 py-2">Service</th>
                  <th className="px-3 py-2">Customer paid</th>
                  <th className="px-3 py-2">Estimated courier</th>
                  <th className="px-3 py-2">Actual courier</th>
                  <th className="px-3 py-2">Total cost</th>
                  <th className="px-3 py-2">Margin</th>
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.orderId} className="border-b border-line-soft/60 align-top">
                    <td className="px-3 py-3">
                      <p className="font-mono text-[11px] font-semibold">{r.orderNumber}</p>
                      <p className="mt-0.5 text-[11px] text-ink-soft">
                        {new Date(r.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      {r.destination ? (
                        <>
                          <p>{r.destination.country}</p>
                          <p className="text-[11px] text-ink-soft">{r.destination.city} {r.destination.postalCode}</p>
                        </>
                      ) : '—'}
                    </td>
                    <td className="px-3 py-3">
                      <p>{r.carrier || '—'}</p>
                      <p className="text-[11px] text-ink-soft">{r.serviceName} · {r.source}</p>
                    </td>
                    <td className="px-3 py-3">{fmt(r.customerChargeInr)}</td>
                    <td className="px-3 py-3">{fmt(r.estimatedCourierCostInr)}</td>
                    <td className="px-3 py-3">
                      {r.actualCourierCostInr !== null ? (
                        <span>{fmt(r.actualCourierCostInr)}</span>
                      ) : (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min="0"
                            placeholder="₹ actual"
                            value={actualDrafts[r.orderId] ?? ''}
                            onChange={(e) => setActualDrafts((d) => ({ ...d, [r.orderId]: e.target.value }))}
                            className="w-24 border border-line-soft bg-bg-primary px-2 py-1 text-[12px]"
                          />
                          <button type="button" onClick={() => saveActualCost(r)} disabled={busy || !actualDrafts[r.orderId]} className="border border-line-soft px-2 py-1 text-[10px] uppercase tracking-[0.14em] hover:border-ink disabled:opacity-40">
                            Save
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">{fmt(r.totalCostInr)}</td>
                    <td className={`px-3 py-3 font-semibold ${r.contributionMarginInr < 0 ? 'text-accent' : ''}`}>
                      {fmt(r.contributionMarginInr)}
                      {currency !== 'INR' && (
                        <span className="block text-[10px] font-normal text-ink-soft">{fmtInr(r.contributionMarginInr)}</span>
                      )}
                    </td>
                  </tr>
                ))}
                {report.rows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-3 py-8 text-center text-ink-soft">No orders with shipping data yet.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}

function FragmentRow({ c, d, busy, postalOpen, postalDrafts, onPatch, onSave, onDelete, onTogglePostal, onPostalChange, onSavePostal }) {
  const cellInput = 'w-20 border border-line-soft bg-bg-primary px-2 py-1 text-[12px]'
  return (
    <>
      <tr className="border-b border-line-soft/60 align-top">
        <td className="px-3 py-2">
          <p className="font-semibold">{c.code} · {c.name}</p>
        </td>
        <td className="px-3 py-2">
          <select className={cellInput + ' w-28'} value={d.zone} onChange={(e) => onPatch({ zone: e.target.value })}>
            {ZONES.map((z) => (
              <option key={z} value={z}>{z}</option>
            ))}
          </select>
        </td>
        <td className="px-3 py-2">
          <input type="checkbox" checked={!!d.enabled} onChange={(e) => onPatch({ enabled: e.target.checked })} />
        </td>
        <td className="px-3 py-2">
          <input type="number" min="0" className={cellInput} value={d.fallbackEconomyInr ?? 0} onChange={(e) => onPatch({ fallbackEconomyInr: Number(e.target.value) })} />
        </td>
        <td className="px-3 py-2">
          <div className="flex items-center gap-1">
            <input type="number" min="0" className={cellInput + ' w-14'} value={d.fallbackEtaEconomyMin ?? 0} onChange={(e) => onPatch({ fallbackEtaEconomyMin: Number(e.target.value) })} />
            <span>-</span>
            <input type="number" min="0" className={cellInput + ' w-14'} value={d.fallbackEtaEconomyMax ?? 0} onChange={(e) => onPatch({ fallbackEtaEconomyMax: Number(e.target.value) })} />
          </div>
        </td>
        <td className="px-3 py-2">
          <input type="number" min="0" className={cellInput} value={d.fallbackExpressInr ?? 0} onChange={(e) => onPatch({ fallbackExpressInr: Number(e.target.value) })} />
        </td>
        <td className="px-3 py-2">
          <div className="flex items-center gap-1">
            <input type="number" min="0" className={cellInput + ' w-14'} value={d.fallbackEtaExpressMin ?? 0} onChange={(e) => onPatch({ fallbackEtaExpressMin: Number(e.target.value) })} />
            <span>-</span>
            <input type="number" min="0" className={cellInput + ' w-14'} value={d.fallbackEtaExpressMax ?? 0} onChange={(e) => onPatch({ fallbackEtaExpressMax: Number(e.target.value) })} />
          </div>
        </td>
        <td className="px-3 py-2 text-right">
          <div className="flex justify-end gap-1">
            <button type="button" onClick={onSave} disabled={busy} className="border border-ink px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] hover:bg-olive hover:text-bg-primary disabled:opacity-40">Save</button>
            <button type="button" onClick={onTogglePostal} className="border border-line-soft px-2 py-1 text-[10px] uppercase tracking-[0.14em] hover:border-ink">Postal rules</button>
            <button type="button" onClick={onDelete} disabled={busy} className="border border-line-soft px-2 py-1 text-[10px] uppercase tracking-[0.14em] text-accent hover:border-accent disabled:opacity-40">Remove</button>
          </div>
        </td>
      </tr>
      {postalOpen && (
        <tr className="border-b border-line-soft/60 bg-bg-secondary/40">
          <td colSpan={8} className="px-3 py-3">
            <p className={labelCls}>
              Postal rules for {c.name} — JSON array of {'{prefix, economyInr, expressInr, etaEconomyMin, etaEconomyMax, etaExpressMin, etaExpressMax}'}
            </p>
            <textarea
              rows={4}
              className={inputCls + ' font-mono text-[11px]'}
              value={postalDrafts[c._id] ?? '[]'}
              onChange={(e) => onPostalChange(e.target.value)}
            />
            <button type="button" onClick={onSavePostal} disabled={busy} className="ak-btn-outline mt-2 !py-1.5 text-[10px]">Save postal rules</button>
          </td>
        </tr>
      )}
    </>
  )
}
