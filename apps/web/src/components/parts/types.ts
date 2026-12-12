export interface PartsCategoryItem {
  code: string;
  namePt: string;
  nameEs: string;
}

export interface PartsSearchItem {
  partCatalogId: string | null;
  supplierProductId: string | null;
  supplierName: string | null;
  categoryCode: string;
  title: string;
  oemCode: string | null;
  equivalentCodes: string[];
  manufacturerBrand: string;
  condition: string;
  referencePriceMinMinor: number | null;
  referencePriceMaxMinor: number | null;
  currencyCode: "BRL" | "PYG" | "USD";
  compatibilityConfidence: "confirmed_oem" | "probable_verify_vin" | "uncertain_needs_details";
  compatibilityNotes: string;
}

export interface PartsSearchResponse {
  query: string;
  inputMode: "text" | "voice" | "photo_sandbox" | "oem";
  extractedOemCode: string | null;
  inferredCategory: string | null;
  leadGenerated: boolean;
  paidCallBlocked: boolean;
  compatibilityWarning: string | null;
  clarifyingQuestions: string[];
  noLeadNotice: string;
  results: PartsSearchItem[];
}

export interface PartsSupplierItem {
  id: string;
  organizationId: string;
  name: string;
  countryCode: string;
  city: string;
  regionLabel: string;
  deliveryModes: string[];
  categoryCodes: string[];
  specializedMakes: string[];
  hasOptionalCatalog: boolean;
  modularSubscriptionStatus: string;
  publicReviewsDisabled: boolean;
  inventoryTrackingDisabled: boolean;
}

export interface PartsQuoteItem {
  id: string;
  partsRequestId: string;
  supplierId: string;
  supplierName: string;
  totalPriceMinor: number;
  currencyCode: "BRL" | "PYG" | "USD";
  manufacturerBrand: string;
  condition: "new_genuine" | "new_oem" | "new_aftermarket";
  oemCodeConfirmed: string | null;
  deliveryDays: number;
  warrantyDays: number;
  availabilityConfirmedInQuote: boolean;
  notes: string | null;
  status: string;
  paymentNotice: string;
  createdAt: string;
}

export interface PartsRequestItem {
  id: string;
  categoryCode: string;
  partQuery: string;
  oemCode: string | null;
  vehicleSummary: string;
  countryCode: string;
  city: string;
  compatibilityStatus: string;
  status: string;
  deliveredLeadCount: number;
  quotes: PartsQuoteItem[];
  createdAt: string;
}

export interface PartsSupplierDashboardItem {
  supplier: PartsSupplierItem;
  leadsReceived: number;
  leadsPending: number;
  quotesSubmitted: number;
  declaredSalesCount: number;
  conversionRatePct: number;
  averageTicketMinor: number | null;
}

export interface PartsOrgSummary {
  id: string;
  name: string;
  orgType: string;
  countryCode: "BR" | "PY";
}
