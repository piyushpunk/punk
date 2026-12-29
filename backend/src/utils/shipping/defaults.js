/**
 * Shipping defaults — editable initial configuration.
 * These are FALLBACK zone rates in INR, not live courier quotes. The admin
 * dashboard edits the stored copies (ShippingConfig / ShippingCountry);
 * these values are only used to seed the database on first run.
 *
 * Rates are per parcel (one 500 g oversized T-shirt parcel: 25 × 20 × 5 cm).
 */

export const SHIPPING_ZONES = [
  "India",
  "USA",
  "UK",
  "Canada",
  "Australia",
  "Europe",
  "Asia",
  "Rest of World",
];

// [code, name, zone, economyInr, expressInr, ecoMin, ecoMax, expMin, expMax]
const COUNTRY_TABLE = [
  // Domestic — kept free so existing India checkout behaviour is unchanged.
  ["IN", "India", "India", 0, 0, 2, 4, 1, 2],
  ["US", "United States", "USA", 1900, 4800, 8, 13, 4, 6],
  ["GB", "United Kingdom", "UK", 1600, 3900, 6, 10, 3, 4],
  ["CA", "Canada", "Canada", 1900, 4900, 8, 13, 4, 6],
  ["AU", "Australia", "Australia", 1900, 4600, 8, 12, 4, 6],
  ["DE", "Germany", "Europe", 1650, 3900, 6, 10, 3, 4],
  ["FR", "France", "Europe", 1700, 4000, 6, 10, 3, 4],
  ["IT", "Italy", "Europe", 1750, 4100, 7, 11, 3, 5],
  ["ES", "Spain", "Europe", 1750, 4100, 7, 11, 3, 5],
  ["NL", "Netherlands", "Europe", 1700, 4000, 6, 10, 3, 4],
  ["BE", "Belgium", "Europe", 1700, 4000, 6, 10, 3, 4],
  ["AT", "Austria", "Europe", 1700, 4000, 7, 11, 3, 4],
  ["PT", "Portugal", "Europe", 1800, 4200, 7, 12, 4, 5],
  ["IE", "Ireland", "Europe", 1750, 4200, 7, 11, 4, 5],
  ["SE", "Sweden", "Europe", 1850, 4400, 8, 12, 4, 6],
  ["NO", "Norway", "Europe", 1950, 4600, 8, 13, 4, 6],
  ["DK", "Denmark", "Europe", 1850, 4400, 8, 12, 4, 5],
  ["FI", "Finland", "Europe", 1900, 4500, 8, 13, 4, 6],
  ["CH", "Switzerland", "Europe", 1750, 4100, 7, 11, 3, 5],
  ["PL", "Poland", "Europe", 1750, 4100, 7, 12, 4, 5],
  ["CZ", "Czechia", "Europe", 1750, 4100, 7, 12, 4, 5],
  ["GR", "Greece", "Europe", 1850, 4400, 8, 13, 4, 6],
  ["RO", "Romania", "Europe", 1850, 4400, 8, 13, 5, 7],
  ["SG", "Singapore", "Asia", 1100, 2600, 4, 7, 2, 3],
  ["MY", "Malaysia", "Asia", 1150, 2700, 5, 8, 2, 4],
  ["AE", "United Arab Emirates", "Asia", 1200, 2800, 4, 7, 2, 3],
  ["SA", "Saudi Arabia", "Asia", 1350, 3100, 5, 9, 3, 4],
  ["QA", "Qatar", "Asia", 1300, 3000, 5, 8, 3, 4],
  ["KW", "Kuwait", "Asia", 1300, 3000, 5, 9, 3, 4],
  ["JP", "Japan", "Asia", 1350, 3100, 5, 9, 3, 4],
  ["KR", "South Korea", "Asia", 1350, 3100, 5, 9, 3, 4],
  ["HK", "Hong Kong", "Asia", 1200, 2800, 5, 8, 2, 4],
  ["CN", "China", "Asia", 1250, 2900, 6, 10, 3, 5],
  ["TH", "Thailand", "Asia", 1150, 2700, 5, 8, 2, 4],
  ["ID", "Indonesia", "Asia", 1250, 2900, 6, 10, 3, 5],
  ["PH", "Philippines", "Asia", 1250, 2900, 6, 10, 3, 5],
  ["VN", "Vietnam", "Asia", 1250, 2900, 6, 10, 3, 5],
  ["LK", "Sri Lanka", "Asia", 700, 1800, 3, 5, 1, 2],
  ["NP", "Nepal", "Asia", 650, 1600, 3, 5, 1, 2],
  ["BD", "Bangladesh", "Asia", 650, 1600, 3, 6, 2, 3],
  ["PK", "Pakistan", "Asia", 700, 1800, 3, 6, 2, 3],
  ["NZ", "New Zealand", "Rest of World", 1900, 4600, 8, 13, 4, 6],
  ["ZA", "South Africa", "Rest of World", 1900, 4700, 8, 14, 5, 7],
  ["BR", "Brazil", "Rest of World", 2300, 5600, 10, 16, 5, 8],
  ["MX", "Mexico", "Rest of World", 2100, 5200, 9, 15, 5, 7],
  ["AR", "Argentina", "Rest of World", 2400, 5800, 11, 18, 6, 9],
  ["TR", "Turkey", "Rest of World", 1800, 4300, 7, 12, 4, 6],
  ["IL", "Israel", "Rest of World", 1800, 4300, 7, 12, 4, 6],
  ["EG", "Egypt", "Rest of World", 1900, 4600, 8, 13, 5, 7],
  ["NG", "Nigeria", "Rest of World", 2100, 5200, 9, 15, 5, 8],
  ["KE", "Kenya", "Rest of World", 2000, 4900, 9, 14, 5, 8],
  ["CL", "Chile", "Rest of World", 2400, 5800, 11, 18, 6, 9],
  ["CO", "Colombia", "Rest of World", 2300, 5600, 10, 16, 6, 8],
  ["PE", "Peru", "Rest of World", 2300, 5600, 10, 16, 6, 8],
  ["RU", "Russia", "Rest of World", 2000, 4900, 9, 15, 5, 8],
  ["UA", "Ukraine", "Rest of World", 1900, 4700, 8, 14, 5, 7],
];

export const DEFAULT_COUNTRIES = COUNTRY_TABLE.map(
  ([code, name, zone, economyInr, expressInr, ecoMin, ecoMax, expMin, expMax]) => ({
    code,
    name,
    zone,
    enabled: true,
    fallbackEconomyInr: economyInr,
    fallbackExpressInr: expressInr,
    fallbackEtaEconomyMin: ecoMin,
    fallbackEtaEconomyMax: ecoMax,
    fallbackEtaExpressMin: expMin,
    fallbackEtaExpressMax: expMax,
    markupPercent: null, // null → use global markup
    postalOverrides: [],
  })
);

export const DEFAULT_CONFIG = {
  key: "default",
  // Origin warehouse — editable by admin.
  origin: {
    pincode: "110001",
    city: "Delhi",
    state: "Delhi",
    country: "India",
    countryCode: "IN",
  },
  // Initial AKUMA parcel: one oversized waffle-knit T-shirt, packed.
  parcel: {
    defaultWeightGrams: 500,
    maxWeightPerParcelGrams: 5000,
    lengthCm: 25,
    widthCm: 20,
    heightCm: 5,
  },
  // Volumetric divisor per provider: (L × W × H) / divisor. Admin editable.
  volumetricDivisors: {
    shiprocket: 5000,
    dhl: 5000,
    ups: 5000,
    indiapost: 6000,
    fallback: 5000,
  },
  pricing: {
    markupPercent: 18, // shipping buffer over courier cost
    fixedBufferInr: 100, // flat handling buffer per shipment
    minShippingChargeInr: 0,
    freeShippingThresholdInr: 0, // 0 = disabled (no free international shipping)
    currencyConversionBufferPercent: 2,
    packagingCostInr: 25, // internal cost per parcel
    shippingGstPercent: 18, // internal cost estimate
    paymentGatewayFeePercent: 2.36, // internal cost estimate (Razorpay)
    defaultProductionCostInr: 0, // fallback when a product has no costPrice
    taxPercent: 0, // customer-facing tax line (0 = none shown)
  },
  providers: {
    shiprocket: { enabled: true },
    dhl: { enabled: false },
    ups: { enabled: false },
    indiapost: { enabled: false },
  },
  quoteTtlMinutes: 15,
};

// Static FX to INR for live courier quotes returned in a foreign currency.
// The admin currencyConversionBufferPercent is added on top. Editable below.
export const FX_TO_INR = {
  INR: 1,
  USD: 88,
  EUR: 96,
  GBP: 112,
  CAD: 64,
  AUD: 58,
  SGD: 66,
  AED: 24,
  JPY: 0.58,
  HKD: 11.3,
};

export const CUSTOMS_NOTE =
  "Customs duties and import taxes may be payable by the customer on delivery unless they are included in the selected shipping service.";
