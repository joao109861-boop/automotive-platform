import type { CurrencyCode } from "@automotive-platform/types";
import type { MarketplaceListingSummary } from "@/components/marketplace/marketplace-explorer";
import type { MarketplaceListingDetailPayload } from "@/components/marketplace/listing-detail";

export type ShareSource =
  | "qr_vehicle"
  | "dealer_share"
  | "seller_share"
  | "whatsapp"
  | "social"
  | "internal_search"
  | "direct"
  | "campaign";

export type SheetModelFormat = "sheet_a4" | "sheet_a5" | "label_100x100" | "standalone";
export type SheetOrientation = "portrait" | "landscape";

export interface StoreSellerPublicBadge {
  id: string;
  displayName: string;
  jobTitle: string;
  profilePhotoUrl: string | null;
  availabilityStatus: "available" | "busy" | "unavailable";
  status: "active" | "inactive";
}

export interface StoreSellerItem {
  id: string;
  organizationId: string;
  branchId: string | null;
  branchName: string | null;
  userId: string | null;
  fullName: string;
  displayName: string;
  email: string | null;
  phoneCountryCode: string;
  phoneE164: string | null;
  whatsappE164: string | null;
  profilePhotoUrl: string | null;
  jobTitle: string;
  managerSellerId: string | null;
  orgRoleId: string | null;
  orgRoleName: string | null;
  permissions: string[];
  invitationStatus: "not_invited" | "invited" | "linked";
  invitationToken: string | null;
  status: "active" | "inactive";
  availabilityStatus: "available" | "busy" | "unavailable";
  hiredAt: string | null;
  terminatedAt: string | null;
  assignedListingsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StoreBranchSettingsItem {
  id: string;
  name: string;
  city: string;
  countryCode: string;
  commercialWhatsapp: string | null;
  status: string;
  isHeadquarters: boolean;
}

export interface OrgCommercialSettings {
  organizationId: string;
  organizationName: string;
  commercialWhatsapp: string | null;
  defaultSellerId: string | null;
  logoUrl: string | null;
  sellerQuotaLimit: number | null;
  sellerQuotaMode: string;
  activeSellersCount: number;
  branches: StoreBranchSettingsItem[];
}

export interface OrgSellersOverview {
  settings: OrgCommercialSettings;
  sellers: StoreSellerItem[];
}

export interface SellerAssignmentHistoryItem {
  id: string;
  listingId: string;
  listingTitle: string;
  publicId: string | null;
  previousSellerId: string | null;
  previousSellerName: string | null;
  newSellerId: string | null;
  newSellerName: string | null;
  changeReason: string | null;
  assignedAt: string;
}

export interface SellerActivityPayload {
  seller: StoreSellerItem;
  assignedListings: MarketplaceListingSummary[];
  assignmentHistory: SellerAssignmentHistoryItem[];
}

export interface SheetDataItem {
  listingId: string;
  publicId: string;
  publicPath: string;
  qrTargetPath: string;
  title: string;
  makeName: string | null;
  modelName: string | null;
  trimName: string | null;
  manufactureYear: number | null;
  modelYear: number;
  odometerKm: number | null;
  fuelType: string | null;
  transmissionType: string | null;
  powerHp: number | null;
  amountMinor: number;
  currencyCode: CurrencyCode;
  stockCode: string | null;
  organizationName: string | null;
  organizationLogoUrl: string | null;
  branchName: string | null;
  responsibleSellerName: string | null;
  responsibleSellerPhone: string | null;
  coverImageUrl: string | null;
  sheetGeneratedAt: string | null;
  sheetGeneratedCount: number;
  callToActionPt: string;
  callToActionEs: string;
}

export interface ShareLinkItem {
  id: string;
  listingId: string;
  publicToken: string;
  source: ShareSource;
  sellerId: string | null;
  relativeUrl: string;
  status: string;
  createdAt: string;
}

export interface ListingShareKitPayload {
  listingId: string;
  publicId: string;
  publicPath: string;
  qrTargetPath: string;
  qrCodeId: string;
  shareLinks: ShareLinkItem[];
  responsibleSeller: StoreSellerPublicBadge | null;
  backupSeller: StoreSellerPublicBadge | null;
  sheetData: SheetDataItem;
}

export interface PublicListingResolvePayload {
  available: boolean;
  availabilityState: string;
  unavailableMessage: string | null;
  publicId: string;
  listingId: string;
  title: string;
  modelYear: number;
  coverImageUrl: string | null;
  media: MarketplaceListingDetailPayload["media"];
  detail: MarketplaceListingDetailPayload | null;
  storeInfo: {
    organizationId: string | null;
    name: string | null;
    logoUrl: string | null;
    branchName: string | null;
    city: string;
    regionLabel: string;
    countryCode: string;
    physicalStoreVerified: boolean;
  };
  responsibleSeller: StoreSellerPublicBadge | null;
  similarStoreListings: MarketplaceListingSummary[];
}

export interface WhatsAppContactPayload {
  available: boolean;
  listingId: string;
  publicId: string | null;
  fallbackLevel: string;
  recipientDisplayName: string | null;
  recipientRoleLabel: string | null;
  sellerIdAttributed: string | null;
  prefilledMessage: string;
  whatsappUrl: string | null;
  unavailableReason: string | null;
  adminAlertCreated: boolean;
  contactIntentOnly: boolean;
}

export interface SellerPerformanceMetricItem {
  sellerId: string;
  displayName: string;
  status: "active" | "inactive";
  branchName: string | null;
  activeListingsCount: number;
  soldCount: number;
  totalSalesAmountMinor: number;
  averageTicketMinor: number | null;
  currencyCode: CurrencyCode;
  totalViews: number;
  qrViews: number;
  contactIntentsCount: number;
  assignedLeadsCount: number;
  convertedLeadsCount: number;
  commercialConversionRatePct: number;
  avgDaysInStock: number | null;
  avgFirstResponseMinutes: number | null;
}

export interface StoreListingMetricItem {
  listingId: string;
  publicId: string | null;
  title: string;
  responsibleSellerName: string | null;
  branchName: string | null;
  qrViews: number;
  digitalViews: number;
  whatsappClicks: number;
  conversionRatePct: number;
  daysInStock: number | null;
}

export interface StoreQrMetricsDashboardPayload {
  organizationId: string;
  totalQrViews: number;
  estimatedDistinctQrSessions: number;
  totalDigitalViews: number;
  qrPhysicalDisclaimer: string;
  mostConsultedQr: StoreListingMetricItem[];
  leastConsultedQr: StoreListingMetricItem[];
  highInterestLowConversion: StoreListingMetricItem[];
  lowInterestInStock: StoreListingMetricItem[];
  sellerPerformance: SellerPerformanceMetricItem[];
  branchPerformance: Array<{
    branchId: string | null;
    branchName: string;
    activeListings: number;
    qrViews: number;
    whatsappClicks: number;
    soldCount: number;
  }>;
  hourlyQrDistribution: Array<{
    hourUtc: number;
    qrViews: number;
    digitalViews: number;
  }>;
  conversionBySource: Array<{
    source: string;
    views: number;
    whatsappClicks: number;
    qualifiedLeads: number;
    conversionRatePct: number;
  }>;
  interestVsAgingSummary: StoreListingMetricItem[];
}

export interface AiCommercialOpportunityItem {
  id: string;
  listingId: string | null;
  category: string;
  title: string;
  recommendationBody: string;
  evidenceMetrics: Record<string, string | number | null>;
  requiresHumanApproval: boolean;
  status: string;
  createdAt: string;
}

export interface SheetCustomizationOptions {
  format: SheetModelFormat;
  orientation: SheetOrientation;
  showPrice: boolean;
  showPhoto: boolean;
  showSellerName: boolean;
  showPhone: boolean;
  showExtraSpecs: boolean;
  useStoreLogo: boolean;
  locale: "pt-BR" | "es-PY";
}
