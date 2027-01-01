import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { organizations } from "./identity";
import { markets, vehicleConfigurations, vehicles } from "./vehicle-master";

/**
 * Schema da Etapa 08 — AutoPassport, Minha Garagem e AutoService:
 * passaporte permanente por unidade física, odômetro com revisão sem acusação automática,
 * manuais autorizados sem redistribuição livre, regras de manutenção por km/tempo,
 * oficinas especializadas, solicitações, orçamentos comparáveis e agendamentos.
 */

export const ownershipLinks = sqliteTable(
  "ownership_links",
  {
    id: text("id").primaryKey(),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    startedAt: text("started_at").notNull(),
    endedAt: text("ended_at"),
    isCurrent: integer("is_current", { mode: "boolean" }).notNull().default(true),
    transferNote: text("transfer_note"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_ownership_vehicle").on(table.vehicleId, table.isCurrent),
    index("idx_ownership_user").on(table.ownerUserId)
  ]
);

export const odometerRecords = sqliteTable(
  "odometer_records",
  {
    id: text("id").primaryKey(),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    recordedByUserId: text("recorded_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    readingKm: integer("reading_km").notNull(),
    recordedAt: text("recorded_at").notNull(),
    evidenceLevel: text("evidence_level").notNull().default("declared"),
    sourceLabel: text("source_label").notNull(),
    sourceId: text("source_id"),
    rawValue: integer("raw_value"),
    originalUnit: text("original_unit").notNull().default("km"),
    rollbackReviewFlagged: integer("rollback_review_flagged", { mode: "boolean" })
      .notNull()
      .default(false),
    reviewNote: text("review_note"),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_odometer_vehicle").on(table.vehicleId, table.recordedAt)]
);

export const vehicleHistoryEvents = sqliteTable(
  "vehicle_history_events",
  {
    id: text("id").primaryKey(),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
    eventType: text("event_type").notNull(),
    evidenceLevel: text("evidence_level").notNull(),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    occurredAt: text("occurred_at").notNull(),
    sourceType: text("source_type").notNull().default("platform"),
    sourceId: text("source_id"),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    countryCode: text("country_code"),
    status: text("status").notNull().default("active"),
    supersedesEventId: text("supersedes_event_id"),
    metadataJson: text("metadata_json"),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_vehicle_history_vehicle").on(table.vehicleId, table.occurredAt)]
);

export const manualEditions = sqliteTable(
  "manual_editions",
  {
    id: text("id").primaryKey(),
    configurationId: text("configuration_id").references(() => vehicleConfigurations.id, {
      onDelete: "set null"
    }),
    marketCode: text("market_code")
      .notNull()
      .references(() => markets.code, { onDelete: "restrict" }),
    title: text("title").notNull(),
    editionYear: integer("edition_year").notNull(),
    officialSourceUrl: text("official_source_url"),
    distributionPolicyStatus: text("distribution_policy_status")
      .notNull()
      .default("reference_link_only"),
    isVerifiedSource: integer("is_verified_source", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_manual_editions_cfg").on(table.configurationId, table.marketCode)]
);

export const maintenanceRules = sqliteTable(
  "maintenance_rules",
  {
    id: text("id").primaryKey(),
    manualEditionId: text("manual_edition_id").references(() => manualEditions.id, {
      onDelete: "cascade"
    }),
    configurationId: text("configuration_id").references(() => vehicleConfigurations.id, {
      onDelete: "set null"
    }),
    serviceCode: text("service_code").notNull(),
    title: text("title").notNull(),
    category: text("category").notNull(),
    intervalKm: integer("interval_km"),
    intervalMonths: integer("interval_months"),
    severeIntervalKm: integer("severe_interval_km"),
    severeIntervalMonths: integer("severe_interval_months"),
    sourceSectionRef: text("source_section_ref"),
    isAuthorizedFixture: integer("is_authorized_fixture", { mode: "boolean" })
      .notNull()
      .default(true),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_maintenance_rules_cfg").on(table.configurationId, table.serviceCode)]
);

export const workshops = sqliteTable(
  "workshops",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .unique()
      .references(() => organizations.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    countryCode: text("country_code").notNull(),
    city: text("city").notNull(),
    regionLabel: text("region_label").notNull(),
    commercialAddress: text("commercial_address"),
    providerCategoriesJson: text("provider_categories_json").notNull(),
    certificationsJson: text("certifications_json").notNull().default("[]"),
    monthlySubscriptionStatus: text("monthly_subscription_status")
      .notNull()
      .default("active_sandbox"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [index("idx_workshops_country_city").on(table.countryCode, table.city)]
);

export const workshopSpecializations = sqliteTable(
  "workshop_specializations",
  {
    id: text("id").primaryKey(),
    workshopId: text("workshop_id")
      .notNull()
      .references(() => workshops.id, { onDelete: "cascade" }),
    makeName: text("make_name"),
    modelName: text("model_name"),
    systemCategory: text("system_category").notNull(),
    notes: text("notes"),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_workshop_specs_workshop").on(table.workshopId)]
);

export const serviceCatalog = sqliteTable(
  "service_catalog",
  {
    id: text("id").primaryKey(),
    workshopId: text("workshop_id")
      .notNull()
      .references(() => workshops.id, { onDelete: "cascade" }),
    serviceCode: text("service_code").notNull(),
    title: text("title").notNull(),
    category: text("category").notNull(),
    estimatedDurationMinutes: integer("estimated_duration_minutes").notNull().default(90),
    referencePriceMinor: integer("reference_price_minor"),
    currencyCode: text("currency_code").notNull().default("BRL"),
    warrantyDays: integer("warranty_days").notNull().default(90),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true)
  },
  (table) => [index("idx_service_catalog_workshop").on(table.workshopId)]
);

export const serviceRequests = sqliteTable(
  "service_requests",
  {
    id: text("id").primaryKey(),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    requesterUserId: text("requester_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    countryCode: text("country_code").notNull(),
    city: text("city").notNull(),
    preferredDate: text("preferred_date"),
    odometerKm: integer("odometer_km"),
    authorizedShareVehicleHistory: integer("authorized_share_vehicle_history", { mode: "boolean" })
      .notNull()
      .default(true),
    status: text("status").notNull().default("open"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_service_requests_vehicle").on(table.vehicleId),
    index("idx_service_requests_requester").on(table.requesterUserId),
    index("idx_service_requests_status").on(table.status)
  ]
);

export const serviceQuotes = sqliteTable(
  "service_quotes",
  {
    id: text("id").primaryKey(),
    serviceRequestId: text("service_request_id")
      .notNull()
      .references(() => serviceRequests.id, { onDelete: "cascade" }),
    workshopId: text("workshop_id")
      .notNull()
      .references(() => workshops.id, { onDelete: "cascade" }),
    responderUserId: text("responder_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    partsCostMinor: integer("parts_cost_minor").notNull(),
    laborCostMinor: integer("labor_cost_minor").notNull(),
    totalCostMinor: integer("total_cost_minor").notNull(),
    currencyCode: text("currency_code").notNull().default("BRL"),
    estimatedDays: integer("estimated_days").notNull().default(1),
    warrantyDays: integer("warranty_days").notNull().default(90),
    notes: text("notes"),
    status: text("status").notNull().default("submitted"),
    paymentNotice: text("payment_notice")
      .notNull()
      .default("Pagamento direto à oficina fora da plataforma."),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_service_quote_request_workshop").on(table.serviceRequestId, table.workshopId),
    index("idx_service_quotes_req").on(table.serviceRequestId)
  ]
);

export const maintenanceRecords = sqliteTable(
  "maintenance_records",
  {
    id: text("id").primaryKey(),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    workshopId: text("workshop_id").references(() => workshops.id, { onDelete: "set null" }),
    serviceCode: text("service_code"),
    title: text("title").notNull(),
    category: text("category").notNull(),
    performedAt: text("performed_at").notNull(),
    odometerKm: integer("odometer_km"),
    totalCostMinor: integer("total_cost_minor"),
    currencyCode: text("currency_code").notNull().default("BRL"),
    evidenceLevel: text("evidence_level").notNull().default("declared"),
    proofDocumentRef: text("proof_document_ref"),
    warrantyDays: integer("warranty_days"),
    notes: text("notes"),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_maintenance_records_vehicle").on(table.vehicleId, table.performedAt)]
);

export const maintenanceItems = sqliteTable(
  "maintenance_items",
  {
    id: text("id").primaryKey(),
    maintenanceRecordId: text("maintenance_record_id")
      .notNull()
      .references(() => maintenanceRecords.id, { onDelete: "cascade" }),
    itemType: text("item_type").notNull(),
    description: text("description").notNull(),
    quantity: integer("quantity").notNull().default(1),
    unitCostMinor: integer("unit_cost_minor"),
    currencyCode: text("currency_code").notNull().default("BRL")
  },
  (table) => [index("idx_maintenance_items_rec").on(table.maintenanceRecordId)]
);

export const appointments = sqliteTable(
  "appointments",
  {
    id: text("id").primaryKey(),
    serviceRequestId: text("service_request_id")
      .notNull()
      .references(() => serviceRequests.id, { onDelete: "cascade" }),
    serviceQuoteId: text("service_quote_id")
      .notNull()
      .references(() => serviceQuotes.id, { onDelete: "cascade" }),
    workshopId: text("workshop_id")
      .notNull()
      .references(() => workshops.id, { onDelete: "cascade" }),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    requesterUserId: text("requester_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    scheduledFor: text("scheduled_for").notNull(),
    status: text("status").notNull().default("scheduled"),
    completionOdometerKm: integer("completion_odometer_km"),
    completionNotes: text("completion_notes"),
    proofReference: text("proof_reference"),
    maintenanceRecordId: text("maintenance_record_id").references(() => maintenanceRecords.id, {
      onDelete: "set null"
    }),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_appointments_workshop").on(table.workshopId, table.status),
    index("idx_appointments_vehicle").on(table.vehicleId)
  ]
);
