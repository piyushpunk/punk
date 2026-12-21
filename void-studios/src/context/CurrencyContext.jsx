import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  BASE_CURRENCY,
  CURRENCIES,
  convertFromInr,
  currencyInfo,
  detectRegionCurrency,
  formatMoney,
  guessCurrency,
  initialRates,
  loadRates,
  saveCurrency,
  savedCurrency,
} from '../lib/currency'

// ==================================================================
// Display currency for the whole app (storefront + admin dashboard).
// - Starts from the saved manual choice, cached region, or locale.
// - Refines with an IP country lookup unless the visitor picked one.
// - Loads live INR → local rates in the background.
// Prices are always STORED and CHARGED in INR; this is display only.
// ==================================================================

const CurrencyContext = createContext(null)

export function CurrencyProvider({ children }) {
  const [currency, setCurrencyState] = useState(guessCurrency)
  const [rates, setRates] = useState(initialRates)

  useEffect(() => {
    let cancelled = false

    loadRates().then((r) => {
      if (!cancelled && r) setRates(r)
    })

    // Respect a manual choice made before the IP lookup finishes.
    if (!savedCurrency()) {
      detectRegionCurrency().then((code) => {
        if (cancelled || !code || savedCurrency()) return
        setCurrencyState(code)
      })
    }

    return () => {
      cancelled = true
    }
  }, [])

  const setCurrency = useCallback((code) => {
    if (!code || currencyInfo(code).code !== code) return
    saveCurrency(code)
    setCurrencyState(code)
  }, [])

  const value = useMemo(() => {
    const info = currencyInfo(currency)
    const fmt = (inr) => formatMoney(inr, currency, rates)
    const fmtInr = (inr) => formatMoney(inr, BASE_CURRENCY, rates)
    const convert = (inr) => convertFromInr(inr, currency, rates)
    return {
      currency,
      setCurrency,
      info,
      currencies: CURRENCIES,
      isBase: currency === BASE_CURRENCY,
      rate: rates?.[currency] ?? 1,
      rates,
      fmt,
      fmtInr,
      convert,
    }
  }, [currency, setCurrency, rates])

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>
}

export const useCurrency = () => useContext(CurrencyContext)
