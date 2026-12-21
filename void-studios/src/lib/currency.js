// ==================================================================
// Currency display helpers.
//
// All product prices and order totals are stored and charged in INR
// (Razorpay). This module converts them for DISPLAY only into the
// visitor's local currency, based on their country/region, with a
// manual override saved in localStorage.
//
// Rate source: open.er-api.com (free, keyless, CORS-enabled).
// Region source: ipwho.is (free, keyless), falling back to browser
// locale/timezone. Both are cached locally so repeat visits stay fast.
// ==================================================================

export const BASE_CURRENCY = 'INR'

export const CURRENCIES = [
  { code: 'INR', name: 'Indian Rupee', symbol: '₹', locale: 'en-IN' },
  { code: 'USD', name: 'US Dollar', symbol: '$', locale: 'en-US' },
  { code: 'EUR', name: 'Euro', symbol: '€', locale: 'en-IE' },
  { code: 'GBP', name: 'British Pound', symbol: '£', locale: 'en-GB' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED', locale: 'en-US' },
  { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR', locale: 'en-US' },
  { code: 'QAR', name: 'Qatari Riyal', symbol: 'QAR', locale: 'en-US' },
  { code: 'KWD', name: 'Kuwaiti Dinar', symbol: 'KWD', locale: 'en-US' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$', locale: 'en-AU' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$', locale: 'en-CA' },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$', locale: 'en-NZ' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$', locale: 'en-SG' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥', locale: 'ja-JP' },
  { code: 'MYR', name: 'Malaysian Ringgit', symbol: 'RM', locale: 'en-MY' },
  { code: 'THB', name: 'Thai Baht', symbol: '฿', locale: 'th-TH' },
  { code: 'IDR', name: 'Indonesian Rupiah', symbol: 'Rp', locale: 'id-ID' },
  { code: 'PHP', name: 'Philippine Peso', symbol: '₱', locale: 'en-PH' },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$', locale: 'en-HK' },
  { code: 'CNY', name: 'Chinese Yuan', symbol: '¥', locale: 'zh-CN' },
  { code: 'KRW', name: 'South Korean Won', symbol: '₩', locale: 'ko-KR' },
  { code: 'LKR', name: 'Sri Lankan Rupee', symbol: 'LKR', locale: 'en-US' },
  { code: 'NPR', name: 'Nepalese Rupee', symbol: 'NPR', locale: 'en-US' },
  { code: 'BDT', name: 'Bangladeshi Taka', symbol: 'BDT', locale: 'en-US' },
  { code: 'PKR', name: 'Pakistani Rupee', symbol: 'PKR', locale: 'en-US' },
  { code: 'ZAR', name: 'South African Rand', symbol: 'ZAR', locale: 'en-ZA' },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$', locale: 'pt-BR' },
  { code: 'MXN', name: 'Mexican Peso', symbol: 'MX$', locale: 'es-MX' },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF', locale: 'de-CH' },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'SEK', locale: 'sv-SE' },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'NOK', locale: 'nb-NO' },
  { code: 'DKK', name: 'Danish Krone', symbol: 'DKK', locale: 'da-DK' },
]

export function currencyInfo(code) {
  return (
    CURRENCIES.find((c) => c.code === code) || {
      code,
      name: code,
      symbol: code,
      locale: 'en-US',
    }
  )
}

// ISO country → currency. Add entries here if a market is missing.
const COUNTRY_CURRENCY = {
  IN: 'INR',
  US: 'USD',
  GB: 'GBP',
  AE: 'AED',
  SA: 'SAR',
  QA: 'QAR',
  KW: 'KWD',
  AU: 'AUD',
  NZ: 'NZD',
  CA: 'CAD',
  SG: 'SGD',
  JP: 'JPY',
  MY: 'MYR',
  TH: 'THB',
  ID: 'IDR',
  PH: 'PHP',
  HK: 'HKD',
  CN: 'CNY',
  KR: 'KRW',
  LK: 'LKR',
  NP: 'NPR',
  BD: 'BDT',
  PK: 'PKR',
  ZA: 'ZAR',
  BR: 'BRL',
  MX: 'MXN',
  CH: 'CHF',
  SE: 'SEK',
  NO: 'NOK',
  DK: 'DKK',
  // Eurozone
  DE: 'EUR', FR: 'EUR', IT: 'EUR', ES: 'EUR', NL: 'EUR', BE: 'EUR',
  AT: 'EUR', PT: 'EUR', IE: 'EUR', FI: 'EUR', GR: 'EUR', SK: 'EUR',
  SI: 'EUR', LT: 'EUR', LV: 'EUR', EE: 'EUR', LU: 'EUR', MT: 'EUR',
  CY: 'EUR', HR: 'EUR',
}

// Timezone fallback when the browser locale carries no country region.
const TZ_CURRENCY = {
  'Asia/Kolkata': 'INR',
  'Asia/Calcutta': 'INR',
  'Asia/Dubai': 'AED',
  'Asia/Riyadh': 'SAR',
  'Asia/Qatar': 'QAR',
  'Asia/Kuwait': 'KWD',
  'Asia/Singapore': 'SGD',
  'Asia/Tokyo': 'JPY',
  'Asia/Seoul': 'KRW',
  'Asia/Hong_Kong': 'HKD',
  'Asia/Shanghai': 'CNY',
  'Asia/Bangkok': 'THB',
  'Asia/Jakarta': 'IDR',
  'Asia/Manila': 'PHP',
  'Asia/Kuala_Lumpur': 'MYR',
  'Asia/Colombo': 'LKR',
  'Asia/Kathmandu': 'NPR',
  'Asia/Dhaka': 'BDT',
  'Asia/Karachi': 'PKR',
  'Europe/London': 'GBP',
  'Europe/Zurich': 'CHF',
  'Europe/Stockholm': 'SEK',
  'Europe/Oslo': 'NOK',
  'Europe/Copenhagen': 'DKK',
  'America/New_York': 'USD',
  'America/Chicago': 'USD',
  'America/Denver': 'USD',
  'America/Los_Angeles': 'USD',
  'America/Toronto': 'CAD',
  'America/Vancouver': 'CAD',
  'America/Mexico_City': 'MXN',
  'America/Sao_Paulo': 'BRL',
  'Australia/Sydney': 'AUD',
  'Australia/Melbourne': 'AUD',
  'Pacific/Auckland': 'NZD',
  'Africa/Johannesburg': 'ZAR',
}

// Approximate rates per 1 INR — used only until the live rates arrive
// (or if both the network and the local cache are unavailable).
export const FALLBACK_RATES = {
  INR: 1,
  USD: 0.010801,
  EUR: 0.010138,
  GBP: 0.008474,
  AED: 0.039659,
  SAR: 0.040496,
  QAR: 0.039308,
  KWD: 0.003372,
  AUD: 0.01672,
  CAD: 0.015625,
  NZD: 0.020165,
  SGD: 0.014106,
  JPY: 1.751518,
  MYR: 0.045351,
  THB: 0.370894,
  IDR: 198.983798,
  PHP: 0.692952,
  HKD: 0.084889,
  CNY: 0.072682,
  KRW: 14.50059,
  LKR: 3.610628,
  NPR: 1.6,
  BDT: 1.352227,
  PKR: 2.997952,
  ZAR: 0.192059,
  BRL: 0.06151,
  MXN: 0.217858,
  CHF: 0.009408,
  SEK: 0.114189,
  NOK: 0.108161,
  DKK: 0.075714,
}

const CURRENCY_KEY = 'akuma_currency'
const REGION_KEY = 'akuma_region_v1'
const RATES_KEY = 'akuma_fx_rates_v1'
const REGION_TTL = 7 * 24 * 60 * 60 * 1000
const RATES_TTL = 12 * 60 * 60 * 1000

const readJson = (key) => {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}
const writeJson = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage unavailable — detection still works in-memory */
  }
}

export function savedCurrency() {
  try {
    const code = localStorage.getItem(CURRENCY_KEY) || ''
    return currencyInfo(code).code === code ? code : ''
  } catch {
    return ''
  }
}

export function saveCurrency(code) {
  try {
    if (code) localStorage.setItem(CURRENCY_KEY, code)
    else localStorage.removeItem(CURRENCY_KEY)
  } catch {
    /* ignore */
  }
}

function localeRegion() {
  try {
    const loc =
      (navigator.languages && navigator.languages[0]) ||
      navigator.language ||
      Intl.DateTimeFormat().resolvedOptions().locale ||
      ''
    const m = String(loc).match(/[-_]([A-Za-z]{2})(?:$|[-_])/)
    return m ? m[1].toUpperCase() : ''
  } catch {
    return ''
  }
}

function timezoneCurrency() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''
    if (TZ_CURRENCY[tz]) return TZ_CURRENCY[tz]
    if (tz.startsWith('Europe/')) return 'EUR'
    if (tz.startsWith('Australia/')) return 'AUD'
    if (tz.startsWith('America/')) return 'USD'
  } catch {
    /* ignore */
  }
  return ''
}

/** Sync guess used on first paint — IP detection refines it right after. */
export function guessCurrency() {
  const manual = savedCurrency()
  if (manual) return manual
  const cached = readJson(REGION_KEY)
  if (cached?.currency && Date.now() - cached.ts < REGION_TTL && currencyInfo(cached.currency).code === cached.currency) {
    return cached.currency
  }
  const region = localeRegion()
  if (region && COUNTRY_CURRENCY[region]) return COUNTRY_CURRENCY[region]
  const tz = timezoneCurrency()
  if (tz) return tz
  return 'USD'
}

/**
 * Ask a keyless IP geolocation service for the visitor's country → currency.
 * Several free providers are tried in order — one may be rate-limited or
 * blocked on a given network.
 */
async function lookupCountryCurrency() {
  const sources = [
    { url: 'https://ipwho.is/?fields=country_code,currency', kind: 'ipwho' },
    { url: 'https://api.country.is/', kind: 'countryis' },
    { url: 'https://get.geojs.io/v1/ip/country.json', kind: 'geojs' },
    { url: 'https://ipapi.co/country/', kind: 'text' },
  ]

  for (const src of sources) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 3500)
    try {
      const res = await fetch(src.url, { signal: controller.signal })
      if (!res.ok) continue
      const data = src.kind === 'text' ? (await res.text()).trim() : await res.json()

      if (src.kind === 'ipwho') {
        if (data?.success === false) continue
        const country = String(data?.country_code || '').toUpperCase()
        const ipCurrency = String(data?.currency?.code || '').toUpperCase()
        const code =
          (country && COUNTRY_CURRENCY[country]) ||
          (ipCurrency && currencyInfo(ipCurrency).code === ipCurrency ? ipCurrency : '')
        if (code) return { country, currency: code }
        continue
      }

      const country = String(
        typeof data === 'string' ? data : data?.country || data?.country_code || ''
      ).toUpperCase()
      const code = COUNTRY_CURRENCY[country]
      if (code) return { country, currency: code }
    } catch {
      /* offline, blocked or timed out — try the next provider */
    } finally {
      clearTimeout(timer)
    }
  }
  return null
}

export async function detectRegionCurrency() {
  const cached = readJson(REGION_KEY)
  if (cached?.currency && Date.now() - cached.ts < REGION_TTL && currencyInfo(cached.currency).code === cached.currency) {
    return cached.currency
  }

  const found = await lookupCountryCurrency()
  if (found?.currency) {
    writeJson(REGION_KEY, { country: found.country, currency: found.currency, ts: Date.now() })
    return found.currency
  }

  // Do not cache the fallback — retry IP detection on a later visit.
  const region = localeRegion()
  if (region && COUNTRY_CURRENCY[region]) return COUNTRY_CURRENCY[region]
  return timezoneCurrency() || 'USD'
}

export function cachedRates() {
  const c = readJson(RATES_KEY)
  if (c?.rates && Date.now() - c.ts < RATES_TTL && c.rates.INR) return c.rates
  return null
}

export function initialRates() {
  return cachedRates() || FALLBACK_RATES
}

/** Live rates per 1 INR; falls back to stale cache, then bundled fallback. */
export async function loadRates() {
  const fresh = cachedRates()
  if (fresh) return fresh

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6000)
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/INR', { signal: controller.signal })
    if (res.ok) {
      const data = await res.json()
      if (data?.result === 'success' && data?.rates?.INR) {
        const rates = { ...data.rates, INR: 1 }
        writeJson(RATES_KEY, { rates, ts: Date.now() })
        return rates
      }
    }
  } catch {
    /* network blocked — use cache/fallback below */
  } finally {
    clearTimeout(timer)
  }
  const stale = readJson(RATES_KEY)
  return stale?.rates || FALLBACK_RATES
}

export function convertFromInr(amountInr, code, rates) {
  const n = Number(amountInr) || 0
  const rate = rates?.[code] ?? FALLBACK_RATES[code] ?? 1
  return n * rate
}

/** Format an INR amount in the target currency. INR keeps whole rupees. */
export function formatMoney(amountInr, code, rates) {
  const info = currencyInfo(code)
  const value = convertFromInr(amountInr, code, rates)
  try {
    return new Intl.NumberFormat(info.locale || 'en-US', {
      style: 'currency',
      currency: code,
      ...(code === 'INR'
        ? { minimumFractionDigits: 0, maximumFractionDigits: 0 }
        : {}),
    }).format(value)
  } catch {
    return code === 'INR'
      ? `₹${Math.round(value).toLocaleString('en-IN')}`
      : `${info.symbol || code} ${value.toFixed(2)}`
  }
}
