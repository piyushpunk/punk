import { useCurrency } from '../context/CurrencyContext'

// Compact currency picker. Used in the header (storefront) and in the
// admin dashboard so the owner can preview/switch the display currency.
export default function CurrencySelect({ dark = false, className = '', label = 'Currency' }) {
  const { currency, setCurrency, currencies } = useCurrency()

  return (
    <label className={`relative inline-flex items-center ${className}`}>
      <span className="sr-only">{label}</span>
      <select
        value={currency}
        onChange={(e) => setCurrency(e.target.value)}
        aria-label={label}
        title={`${label} — prices charged in INR`}
        className={`cursor-pointer appearance-none border-0 bg-transparent py-1 pl-1 pr-4 text-[10px] font-semibold uppercase tracking-[0.16em] outline-none focus-visible:underline ${
          dark ? 'text-bg-primary' : 'text-ink'
        }`}
      >
        {currencies.map((c) => (
          <option key={c.code} value={c.code} className="bg-bg-primary text-ink">
            {c.code}
          </option>
        ))}
      </select>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute right-0 text-[8px] leading-none ${
          dark ? 'text-bg-primary' : 'text-ink-soft'
        }`}
      >
        ▾
      </span>
    </label>
  )
}
