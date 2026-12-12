import type { CurrencyCode, SupportedLocale } from "@automotive-platform/types";

/**
 * Formata valores monetários armazenados em unidade mínima inteira
 * (centavos para BRL/USD; guaraníes inteiros para PYG), preservando moeda original.
 */
export function formatMinorCurrency(
  amountMinor: number,
  currencyCode: CurrencyCode,
  locale: SupportedLocale
): string {
  const isZeroDecimal = currencyCode === "PYG";
  const majorValue = isZeroDecimal ? amountMinor : amountMinor / 100;

  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currencyCode,
    minimumFractionDigits: isZeroDecimal ? 0 : 0,
    maximumFractionDigits: isZeroDecimal ? 0 : 2
  }).format(majorValue);
}

export function formatMileageKm(km: number, locale: SupportedLocale): string {
  return `${new Intl.NumberFormat(locale).format(km)} km`;
}
