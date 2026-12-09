export const DEFAULT_CURRENCY = "INR";
const CURRENCY_STORAGE_KEY = "mdms-billing-currency";

/** Set this after loading the enterprise billing.currency setting. */
export function setConfiguredCurrencyCode(currency: string): void {
  const normalized = currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(normalized)) return;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(CURRENCY_STORAGE_KEY, normalized);
    }
  } catch {
    // Storage can be unavailable; formatting falls back to the default currency.
  }
}

export function getConfiguredCurrencyCode(): string {
  try {
    const configured = typeof localStorage === "undefined"
      ? null
      : localStorage.getItem(CURRENCY_STORAGE_KEY);
    return configured && /^[A-Z]{3}$/i.test(configured)
      ? configured.toUpperCase()
      : DEFAULT_CURRENCY;
  } catch {
    return DEFAULT_CURRENCY;
  }
}

export interface CurrencyFormatOptions {
  currency?: string;
  minimumFractionDigits?: number;
  maximumFractionDigits?: number;
  locale?: string;
}

export function formatCurrency(
  amount: number,
  inputOptions: CurrencyFormatOptions | string = {},
): string {
  const options = typeof inputOptions === "string"
    ? { currency: inputOptions }
    : inputOptions;
  const currency = options.currency ?? getConfiguredCurrencyCode();
  const safeCurrency = /^[A-Z]{3}$/i.test(currency) ? currency.toUpperCase() : DEFAULT_CURRENCY;
  const minimumFractionDigits = options.minimumFractionDigits ?? 2;
  const maximumFractionDigits = options.maximumFractionDigits ?? 2;
  try {
    return new Intl.NumberFormat(options.locale ?? "en-IN", {
      style: "currency",
      currency: safeCurrency,
      minimumFractionDigits,
      maximumFractionDigits,
    }).format(Number.isFinite(amount) ? amount : 0);
  } catch {
    return `${safeCurrency} ${Number.isFinite(amount) ? amount.toFixed(maximumFractionDigits) : "0.00"}`;
  }
}
