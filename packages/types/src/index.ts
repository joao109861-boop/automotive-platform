export type CountryCode = "BR" | "PY";
export type CurrencyCode = "BRL" | "PYG" | "USD";
export type SupportedLocale = "pt-BR" | "es-PY";

export type NormalizedBBox = [number, number, number, number];
export type PlateMaskResizeCorner = "nw" | "ne" | "sw" | "se";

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

export type SubscriptionStatus = "active" | "past_due" | "expired" | "cancelled";
export type PublicationOrderStatus =
  | "pending"
  | "paid_sandbox"
  | "consumed"
  | "expired"
  | "cancelled";
export type SimpleOfferStatus = "received" | "viewed" | "archived";
export type ConversationStatus = "open" | "archived" | "blocked";
export type EvidenceLevel = "declared" | "documented" | "partner_verified" | "inspected";
export type WorkshopProviderCategory =
  | "mechanics"
  | "detailing"
  | "tires_wheels"
  | "auto_electric"
  | "bodywork"
  | "window_tint"
  | "inspection";
export type ServiceRequestStatus = "open" | "quoted" | "scheduled" | "completed" | "cancelled";
export type AppointmentStatus = "scheduled" | "in_service" | "completed" | "cancelled";
export type PartCondition = "new_genuine" | "new_oem" | "new_aftermarket";
export type PartsSearchInputMode = "text" | "voice" | "photo_sandbox" | "oem";
export type CompatibilityConfidence =
  | "confirmed_oem"
  | "probable_verify_vin"
  | "uncertain_needs_details";
export type PartsRequestStatus = "open" | "quoted" | "selected" | "cancelled";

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
