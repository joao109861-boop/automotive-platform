import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { listingDrafts, mediaVersions } from "./autostudio";
import { branches, organizations } from "./identity";
import { vehicleConfigurations, vehicles } from "./vehicle-master";

/**
 * Schema da Etapa 06 — Marketplace / AutoMarket (Publicação controlada,
 * Preços em unidade mínima, Mídia pública anonimizada, Favoritos, Buscas Salvas,
 * Intenções por texto/voz e Auditoria de uso de IA).
 */

export const listingPackages = sqliteTable("listing_packages", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  sellerScope: text("seller_scope").notNull(),
  namePt: text("name_pt").notNull(),
  nameEs: text("name_es").notNull(),
  durationDays: integer("duration_days").notNull(),
  isSandbox: integer("is_sandbox", { mode: "boolean" }).notNull().default(true),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull()
});

export const listings = sqliteTable(
  "listings",
  {
    id: text("id").primaryKey(),
    draftId: text("draft_id")
      .notNull()
      .unique()
      .references(() => listingDrafts.id, { onDelete: "restrict" }),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "restrict" }),
    configurationId: text("configuration_id").references(() => vehicleConfigurations.id, {
      onDelete: "set null"
    }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    branchId: text("branch_id").references(() => branches.id, { onDelete: "set null" }),
    publicId: text("public_id"),
    responsibleSellerId: text("responsible_seller_id"),
    backupSellerId: text("backup_seller_id"),
    stockCode: text("stock_code"),
    sheetGeneratedAt: text("sheet_generated_at"),
    sheetGeneratedCount: integer("sheet_generated_count").notNull().default(0),
    sellerProfileType: text("seller_profile_type").notNull(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    status: text("status").notNull().default("published"),
    countryCode: text("country_code").notNull(),
    regionLabel: text("region_label").notNull(),
    city: text("city").notNull(),
    approximateLocationOnly: integer("approximate_location_only", { mode: "boolean" })
      .notNull()
      .default(true),
    acceptsExchange: integer("accepts_exchange", { mode: "boolean" }).notNull().default(false),
    exchangeNotes: text("exchange_notes"),
    reportSponsorshipEnabled: integer("report_sponsorship_enabled", { mode: "boolean" })
      .notNull()
      .default(false),
    reportSponsorshipMaxReports: integer("report_sponsorship_max_reports"),
    publishedAt: text("published_at").notNull(),
    expiresAt: text("expires_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_listings_status").on(table.status),
    index("idx_listings_country").on(table.countryCode),
    index("idx_listings_owner").on(table.ownerUserId),
    index("idx_listings_vehicle").on(table.vehicleId),
    uniqueIndex("uq_listings_public_id").on(table.publicId),
    index("idx_listings_responsible_seller").on(table.responsibleSellerId)
  ]
);

export const listingPrices = sqliteTable(
  "listing_prices",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    amountMinor: integer("amount_minor").notNull(),
    currencyCode: text("currency_code").notNull(),
    fxRateMicros: integer("fx_rate_micros"),
    fxQuotedAt: text("fx_quoted_at"),
    isCurrent: integer("is_current", { mode: "boolean" }).notNull().default(true),
    recordedAt: text("recorded_at").notNull()
  },
  (table) => [
    index("idx_listing_prices_listing").on(table.listingId),
    index("idx_listing_prices_current").on(table.isCurrent)
  ]
);

export const listingConditions = sqliteTable("listing_conditions", {
  id: text("id").primaryKey(),
  listingId: text("listing_id")
    .notNull()
    .unique()
    .references(() => listings.id, { onDelete: "cascade" }),
  conditionSummary: text("condition_summary").notNull(),
  acceptsFinancingExternal: integer("accepts_financing_external", { mode: "boolean" })
    .notNull()
    .default(true),
  hasServiceRecords: integer("has_service_records", { mode: "boolean" })
    .notNull()
    .default(false),
  declaredAnnualInsuranceMinor: integer("declared_annual_insurance_minor"),
  declaredInsuranceCurrency: text("declared_insurance_currency"),
  noDamagesDeclared: integer("no_damages_declared", { mode: "boolean" })
    .notNull()
    .default(false),
  frontTiresCondition: text("front_tires_condition"),
  rearTiresCondition: text("rear_tires_condition"),
  updatedAt: text("updated_at").notNull()
});

export const listingMedia = sqliteTable(
  "listing_media",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    mediaVersionId: text("media_version_id")
      .notNull()
      .references(() => mediaVersions.id, { onDelete: "restrict" }),
    sortOrder: integer("sort_order").notNull().default(0),
    isCover: integer("is_cover", { mode: "boolean" }).notNull().default(false),
    isVirtualEnvironment: integer("is_virtual_environment", { mode: "boolean" })
      .notNull()
      .default(false),
    plateAnonymized: integer("plate_anonymized", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_listing_media_listing").on(table.listingId)]
);

export const listingPublications = sqliteTable(
  "listing_publications",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    packageId: text("package_id")
      .notNull()
      .references(() => listingPackages.id, { onDelete: "restrict" }),
    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    isSandbox: integer("is_sandbox", { mode: "boolean" }).notNull().default(true),
    startedAt: text("started_at").notNull(),
    expiresAt: text("expires_at"),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_listing_publications_listing").on(table.listingId)]
);

export const favorites = sqliteTable(
  "favorites",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_favorites_user_listing").on(table.userId, table.listingId),
    index("idx_favorites_user").on(table.userId)
  ]
);

export const savedSearches = sqliteTable(
  "saved_searches",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    queryText: text("query_text").notNull(),
    filtersJson: text("filters_json").notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_saved_searches_user").on(table.userId)]
);

export const buyerIntents = sqliteTable(
  "buyer_intents",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    inputMode: text("input_mode").notNull(),
    rawQuery: text("raw_query").notNull(),
    extractedIntentJson: text("extracted_intent_json").notNull(),
    aiProviderUsed: text("ai_provider_used").notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_buyer_intents_user").on(table.userId)]
);

export const aiUsageEvents = sqliteTable(
  "ai_usage_events",
  {
    id: text("id").primaryKey(),
    taskName: text("task_name").notNull(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    latencyMs: integer("latency_ms").notNull(),
    estimatedCostMicros: integer("estimated_cost_micros").notNull().default(0),
    paidCallBlocked: integer("paid_call_blocked", { mode: "boolean" }).notNull().default(true),
    status: text("status").notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_ai_usage_events_task").on(table.taskName)]
);
