export type CountryCode = "BR" | "PY";
export type CurrencyCode = "BRL" | "PYG" | "USD";
export type SupportedLocale = "pt-BR" | "es-PY";

/**
 * Monetary amounts are always stored in integer minor units of the original currency
 * (e.g., centavos for BRL/USD, guaraníes for PYG), preserving original currency and optional FX quote.
 */
export interface MonetaryAmount {
  amountMinor: number;
  currencyCode: CurrencyCode;
  fxRateMicros?: number | null;
  fxQuotedAt?: string | null;
}

export interface ApiHealthPayload {
  status: "ok" | "degraded";
  service: string;
  version: string;
  environment: string;
  timestampUtc: string;
  databaseMode: "local-libsql" | "remote-turso";
  flags: {
    aiPaidCallsEnabled: boolean;
    notificationsTestMode: boolean;
    paymentsTestMode: boolean;
  };
}
