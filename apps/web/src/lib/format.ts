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

/**
 * Converte valor monetário digitado em unidade principal (ex.: "148.000", "148000,50")
 * para unidade mínima inteira (centavos para BRL/USD; guaraníes inteiros para PYG).
 */
export function parseMajorToMinorCurrency(
  raw: string,
  currencyCode: CurrencyCode
): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (!cleaned) return null;

  if (currencyCode === "PYG") {
    const digitsOnly = cleaned.replace(/[.,]/g, "");
    if (!/^\d+$/.test(digitsOnly)) return null;
    const parsed = Number.parseInt(digitsOnly, 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }

  let normalized = cleaned;
  const hasComma = normalized.includes(",");
  const hasDot = normalized.includes(".");

  if (hasComma && hasDot) {
    if (normalized.lastIndexOf(",") > normalized.lastIndexOf(".")) {
      normalized = normalized.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = normalized.replace(/,/g, "");
    }
  } else if (hasComma) {
    const parts = normalized.split(",");
    if (parts.length === 2 && (parts[1]?.length ?? 0) <= 2) {
      normalized = `${parts[0]}.${parts[1]}`;
    } else {
      normalized = normalized.replace(/,/g, "");
    }
  } else if (hasDot) {
    const parts = normalized.split(".");
    if (parts.length > 2 || (parts.length === 2 && (parts[1]?.length ?? 0) === 3)) {
      normalized = normalized.replace(/\./g, "");
    }
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const major = Number(normalized);
  if (!Number.isFinite(major) || major <= 0) return null;
  const minor = Math.round(major * 100);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

/**
 * Formata unidade mínima inteira para edição em campo numérico humano.
 */
export function formatMinorToMajorInput(
  amountMinor: number | null | undefined,
  currencyCode: CurrencyCode
): string {
  if (amountMinor == null || !Number.isFinite(amountMinor) || amountMinor <= 0) {
    return "";
  }
  if (currencyCode === "PYG") {
    return String(Math.round(amountMinor));
  }
  const major = amountMinor / 100;
  return Number.isInteger(major) ? String(major) : major.toFixed(2).replace(".", ",");
}

/**
 * Sanitiza parâmetro de retorno pós-login para aceitar somente rotas internas seguras.
 */
export function sanitizeNextPath(
  raw: string | null | undefined,
  fallback = "/app"
): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.includes("\\") || /[\r\n]/.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}
