export type CountryCode = "BR" | "PY";
export type CurrencyCode = "BRL" | "PYG" | "USD";
export type SupportedLocale = "pt-BR" | "es-PY";

export type ProfileType =
  | "buyer"
  | "private_seller"
  | "independent_pro"
  | "dealer"
  | "workshop"
  | "parts_supplier"
  | "insurance_broker"
  | "admin";

export type OrganizationType =
  | "dealer"
  | "workshop"
  | "parts_supplier"
  | "insurance_broker";

export type OrganizationVerificationStatus =
  | "unverified"
  | "pending_review"
  | "verified"
  | "rejected";

export type MembershipRoleId = "owner" | "manager" | "member";

export type MarketCode = "BR" | "PY" | "JP" | "US" | "AR" | "EU";
export type SteeringPosition = "LHD" | "RHD";
export type SteeringConversionStatus =
  | "original"
  | "converted_documented"
  | "converted_unverified";
export type VehicleIdentifierType = "vin_iso17" | "chassis_jdm" | "chassis_non_standard";

export type DraftStatus =
  | "draft"
  | "under_review"
  | "report_available"
  | "in_preparation"
  | "re_evaluating"
  | "ready"
  | "blocked";

export type ProcessingJobStatus =
  | "queued"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

export type ModerationStatus =
  | "pending"
  | "approved"
  | "split_suggested"
  | "rejected";

export type PresaleRecommendationStatus =
  | "pending"
  | "resolved"
  | "awaiting_proof"
  | "verified"
  | "not_applicable"
  | "dismissed";

export type ListingStatus =
  | "published"
  | "paused"
  | "sold"
  | "expired"
  | "withdrawn";

export type ComparableItemType = "listing" | "catalog_configuration";

export type IntentInputMode = "text" | "voice";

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
