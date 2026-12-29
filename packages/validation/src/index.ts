import { z } from "zod";

export const countryCodeSchema = z.enum(["BR", "PY"]);
export const currencyCodeSchema = z.enum(["BRL", "PYG", "USD"]);
export const supportedLocaleSchema = z.enum(["pt-BR", "es-PY"]);

export const profileTypeSchema = z.enum([
  "buyer",
  "private_seller",
  "independent_pro",
  "dealer",
  "workshop",
  "parts_supplier",
  "insurance_broker",
  "admin"
]);

export const selfActivatableProfileTypeSchema = z.enum([
  "buyer",
  "private_seller",
  "independent_pro",
  "dealer",
  "workshop",
  "parts_supplier",
  "insurance_broker"
]);

export const organizationTypeSchema = z.enum([
  "dealer",
  "workshop",
  "parts_supplier",
  "insurance_broker"
]);

export const progressiveRegisterSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  countryCode: countryCodeSchema.default("BR"),
  preferredLocale: supportedLocaleSchema.default("pt-BR"),
  acceptTerms: z.literal(true)
});

export const organizationCreateSchema = z.object({
  orgType: organizationTypeSchema,
  name: z.string().trim().min(2).max(120),
  countryCode: countryCodeSchema,
  legalName: z.string().trim().min(2).max(180).optional(),
  taxId: z.string().trim().min(4).max(32).optional(),
  commercialAddress: z.string().trim().min(5).max(240).optional(),
  responsibleName: z.string().trim().min(2).max(120).optional()
});

export const branchCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  countryCode: countryCodeSchema,
  city: z.string().trim().min(2).max(100),
  commercialAddress: z.string().trim().min(5).max(240).optional(),
  isHeadquarters: z.boolean().default(false)
});

export const marketCodeSchema = z.enum(["BR", "PY", "JP", "US", "AR", "EU"]);
export const steeringPositionSchema = z.enum(["LHD", "RHD"]);
export const steeringConversionSchema = z.enum([
  "original",
  "converted_documented",
  "converted_unverified"
]);
export const vehicleIdentifierTypeSchema = z.enum([
  "vin_iso17",
  "chassis_jdm",
  "chassis_non_standard"
]);

export const vehicleCreateSchema = z.object({
  configurationId: z.string().min(1).nullable().optional(),
  organizationId: z.string().min(1).nullable().optional(),
  manufactureYear: z.number().int().min(1950).max(2028),
  modelYear: z.number().int().min(1950).max(2029),
  originMarketCode: marketCodeSchema,
  saleCountryCode: countryCodeSchema,
  steeringPosition: steeringPositionSchema,
  steeringConversionStatus: steeringConversionSchema,
  exteriorColor: z.string().trim().max(60).optional(),
  currentOdometerKm: z.number().int().nonnegative().max(2_000_000),
  identifierType: vehicleIdentifierTypeSchema.default("vin_iso17"),
  identifierValue: z.union([z.string().trim().min(6).max(32), z.literal(""), z.null()]).optional()
});

export const vehicleIdentifierUpdateSchema = z.object({
  identifierType: vehicleIdentifierTypeSchema,
  identifierValue: z.string().trim().min(6).max(32)
});

export const monetaryAmountSchema = z.object({
  amountMinor: z.number().int().nonnegative(),
  currencyCode: currencyCodeSchema,
  fxRateMicros: z.number().int().positive().nullable().optional(),
  fxQuotedAt: z.string().datetime({ offset: true }).nullable().optional()
});

export const foundationBatchInputSchema = z.object({
  label: z.string().trim().min(2).max(120),
  countryCode: countryCodeSchema
});

export const foundationRecordInputSchema = z.object({
  batchId: z.string().uuid(),
  amountMinor: z.number().int().nonnegative(),
  currencyCode: currencyCodeSchema,
  fxRateMicros: z.number().int().positive().nullable().optional(),
  fxQuotedAt: z.string().datetime({ offset: true }).nullable().optional(),
  sourceWriter: z.string().trim().min(2).max(40)
});

export const draftStatusSchema = z.enum([
  "draft",
  "under_review",
  "report_available",
  "in_preparation",
  "re_evaluating",
  "ready",
  "blocked"
]);

export const listingDraftCreateSchema = z.object({
  vehicleId: z.string().min(1),
  title: z.string().trim().min(3).max(160),
  askingPriceMinor: z.number().int().nonnegative().nullable().optional(),
  currencyCode: currencyCodeSchema.default("BRL"),
  selectedTemplateId: z.string().min(1).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional()
});

export const presaleRecommendationStatusSchema = z.enum([
  "pending",
  "resolved",
  "awaiting_proof",
  "verified",
  "not_applicable",
  "dismissed"
]);

export const listingPublishSchema = z.object({
  draftId: z.string().min(1),
  packageCode: z.string().min(1),
  publicationOrderId: z.string().min(1).nullable().optional(),
  idempotencyKey: z.string().min(4).max(120),
  amountMinor: z.number().int().positive(),
  currencyCode: currencyCodeSchema.default("BRL"),
  countryCode: countryCodeSchema.default("BR"),
  regionLabel: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(100),
  description: z.string().trim().min(10).max(2000),
  acceptsExchange: z.boolean().default(false),
  exchangeNotes: z.string().trim().max(400).nullable().optional()
});

export const sandboxCheckoutSchema = z.object({
  targetType: z.enum(["subscription", "publication_order", "credit_topup"]),
  code: z.string().min(1),
  organizationId: z.string().min(1).nullable().optional(),
  idempotencyKey: z.string().min(4).max(120),
  autoConfirmSandbox: z.boolean().default(true)
});

export const offerCreateSchema = z.object({
  listingId: z.string().min(1),
  amountMinor: z.number().int().positive(),
  currencyCode: currencyCodeSchema.default("BRL"),
  message: z.string().trim().max(500).nullable().optional()
});

export const offerThresholdSchema = z.object({
  offersEnabled: z.boolean().default(true),
  minInterestingAmountMinor: z.number().int().positive().nullable().optional(),
  currencyCode: currencyCodeSchema.default("BRL")
});

export const exchangeProposalCreateSchema = z.object({
  targetListingId: z.string().min(1),
  offeredVehicleId: z.string().min(1).nullable().optional(),
  offeredListingId: z.string().min(1).nullable().optional(),
  offeredSummary: z.string().trim().min(5).max(500),
  estimatedValueMinor: z.number().int().positive().nullable().optional(),
  cashDifferenceMinor: z.number().int().nullable().optional(),
  currencyCode: currencyCodeSchema.default("BRL"),
  isB2b: z.boolean().default(false)
});

export const tcoCalculationRequestSchema = z.object({
  amountMinor: z.number().int().nonnegative(),
  currencyCode: currencyCodeSchema,
  monthlyKm: z.number().int().min(100).max(20000).default(1200),
  horizonMonths: z.number().int().min(1).max(120).default(36),
  consumptionKmlX10: z.number().int().positive().nullable().optional(),
  fuelPriceMinorPerLiter: z.number().int().positive().default(620),
  annualMaintenanceMinor: z.number().int().nonnegative().default(320000),
  annualInsuranceMinor: z.number().int().nonnegative().nullable().optional(),
  annualTaxRateBps: z.number().int().min(0).max(1000).default(300),
  annualDepreciationBps: z.number().int().min(0).max(3000).default(800)
});

export const evidenceLevelSchema = z.enum([
  "declared",
  "documented",
  "partner_verified",
  "inspected"
]);

export const odometerRecordCreateSchema = z.object({
  readingKm: z.number().int().nonnegative().max(2_000_000),
  sourceLabel: z.string().trim().min(2).max(120).default("Painel / Registro do proprietário"),
  evidenceLevel: evidenceLevelSchema.default("declared")
});

export const maintenanceRecordCreateSchema = z.object({
  serviceCode: z.string().trim().max(60).nullable().optional(),
  title: z.string().trim().min(3).max(160),
  category: z.string().trim().min(2).max(60),
  performedAt: z.string().min(8).max(40),
  odometerKm: z.number().int().nonnegative().max(2_000_000).nullable().optional(),
  totalCostMinor: z.number().int().nonnegative().nullable().optional(),
  currencyCode: currencyCodeSchema.default("BRL"),
  evidenceLevel: evidenceLevelSchema.default("declared"),
  proofDocumentRef: z.string().trim().max(240).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional()
});

export const workshopCreateSchema = z.object({
  organizationId: z.string().min(1),
  name: z.string().trim().min(3).max(140),
  countryCode: countryCodeSchema.default("BR"),
  city: z.string().trim().min(2).max(100),
  regionLabel: z.string().trim().min(2).max(120),
  commercialAddress: z.string().trim().max(240).nullable().optional(),
  providerCategories: z.array(z.string().min(2)).min(1),
  certifications: z.array(z.string().min(2)).default([])
});

export const serviceRequestCreateSchema = z.object({
  vehicleId: z.string().min(1),
  category: z.string().trim().min(2).max(60),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(8).max(1000),
  countryCode: countryCodeSchema.default("BR"),
  city: z.string().trim().min(2).max(100),
  odometerKm: z.number().int().nonnegative().max(2_000_000).nullable().optional(),
  authorizedShareVehicleHistory: z.boolean().default(true)
});

export const serviceQuoteCreateSchema = z.object({
  workshopId: z.string().min(1),
  partsCostMinor: z.number().int().nonnegative(),
  laborCostMinor: z.number().int().nonnegative(),
  currencyCode: currencyCodeSchema.default("BRL"),
  estimatedDays: z.number().int().min(1).max(90).default(1),
  warrantyDays: z.number().int().min(0).max(1095).default(90),
  notes: z.string().trim().max(500).nullable().optional()
});

export const partConditionSchema = z.enum(["new_genuine", "new_oem", "new_aftermarket"]);

export const partsSearchSchema = z.object({
  query: z.string().trim().min(2).max(240),
  inputMode: z.enum(["text", "voice", "photo_sandbox", "oem"]).default("text"),
  configurationId: z.string().min(1).nullable().optional()
});

export const partsSupplierCreateSchema = z.object({
  organizationId: z.string().min(1),
  name: z.string().trim().min(3).max(140),
  countryCode: countryCodeSchema.default("BR"),
  city: z.string().trim().min(2).max(100),
  regionLabel: z.string().trim().min(2).max(120),
  deliveryModes: z.array(z.string().min(2)).min(1),
  categoryCodes: z.array(z.string().min(2)).default([]),
  specializedMakes: z.array(z.string().min(2)).default([])
});

export const supplierProductCreateSchema = z.object({
  categoryCode: z.string().min(2),
  title: z.string().trim().min(3).max(160),
  manufacturerBrand: z.string().trim().min(2).max(80),
  oemCode: z.string().trim().max(60).nullable().optional(),
  applicationSummary: z.string().trim().min(3).max(240),
  condition: partConditionSchema.default("new_oem"),
  optionalPriceMinor: z.number().int().positive().nullable().optional(),
  currencyCode: currencyCodeSchema.default("BRL"),
  warrantyDays: z.number().int().min(0).max(1095).default(90)
});

export const partsRequestCreateSchema = z.object({
  vehicleId: z.string().min(1).nullable().optional(),
  configurationId: z.string().min(1).nullable().optional(),
  categoryCode: z.string().min(2),
  partQuery: z.string().trim().min(3).max(240),
  oemCode: z.string().trim().max(60).nullable().optional(),
  vehicleSummary: z.string().trim().min(3).max(200),
  countryCode: countryCodeSchema.default("BR"),
  city: z.string().trim().min(2).max(100),
  authorizedDistribution: z.literal(true),
  idempotencyKey: z.string().min(4).max(120)
});

export const partsQuoteCreateSchema = z.object({
  supplierId: z.string().min(1),
  totalPriceMinor: z.number().int().positive(),
  currencyCode: currencyCodeSchema.default("BRL"),
  manufacturerBrand: z.string().trim().min(2).max(80),
  condition: partConditionSchema.default("new_oem"),
  oemCodeConfirmed: z.string().trim().max(60).nullable().optional(),
  deliveryDays: z.number().int().min(0).max(90).default(2),
  warrantyDays: z.number().int().min(0).max(1095).default(90),
  notes: z.string().trim().max(500).nullable().optional()
});

export * from "./plate-mask";
