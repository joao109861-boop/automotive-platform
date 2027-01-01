import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { listingDrafts } from "./autostudio";
import { vehicleHistoryEvents } from "./garage-service";
import { organizations } from "./identity";
import { listings } from "./marketplace";
import { vehicles } from "./vehicle-master";

/**
 * Schema aditivo da fundação AutoPassport / AutoReport (Ciclos 1 e 2):
 * - Ciclo 1: consent_records, vehicle_attribute_observations, vehicle_identity_audit
 * - Ciclo 2 (Fase 3): listing_snapshots, vehicle_commercial_passages, vehicle_photo_history,
 *   vehicle_damage_records, vehicle_inspections, vehicle_inspection_measurements,
 *   vehicle_data_disputes
 */

export const consentRecords = sqliteTable(
  "consent_records",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    vehicleId: text("vehicle_id").references(() => vehicles.id, {
      onDelete: "set null"
    }),
    listingId: text("listing_id").references(() => listings.id, {
      onDelete: "set null"
    }),
    purpose: text("purpose").notNull(),
    scope: text("scope").notNull(),
    termsVersion: text("terms_version").notNull(),
    acceptedAt: text("accepted_at").notNull(),
    revokedAt: text("revoked_at"),
    metadataJson: text("metadata_json")
  },
  (table) => [
    index("idx_consent_records_user_purpose").on(table.userId, table.purpose),
    index("idx_consent_records_listing").on(table.listingId)
  ]
);

export const vehicleAttributeObservations = sqliteTable(
  "vehicle_attribute_observations",
  {
    id: text("id").primaryKey(),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    attributeKey: text("attribute_key").notNull(),
    valueText: text("value_text"),
    maskedValue: text("masked_value"),
    hmacDigest: text("hmac_digest"),
    hmacKeyVersion: integer("hmac_key_version"),
    sourceType: text("source_type").notNull(),
    sourceId: text("source_id"),
    observedAt: text("observed_at").notNull(),
    recordedAt: text("recorded_at").notNull(),
    status: text("status").notNull().default("active")
  },
  (table) => [
    index("idx_veh_attr_obs_vehicle_key_time").on(
      table.vehicleId,
      table.attributeKey,
      table.observedAt
    )
  ]
);

export const vehicleIdentityAudit = sqliteTable(
  "vehicle_identity_audit",
  {
    id: text("id").primaryKey(),
    provisionalVehicleId: text("provisional_vehicle_id"),
    canonicalVehicleId: text("canonical_vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    draftId: text("draft_id"),
    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    resolutionAction: text("resolution_action").notNull(),
    mismatchJson: text("mismatch_json"),
    reviewStatus: text("review_status").notNull().default("none"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_veh_id_audit_canonical").on(table.canonicalVehicleId, table.createdAt),
    index("idx_veh_id_audit_review_status").on(table.reviewStatus)
  ]
);

export const listingSnapshots = sqliteTable(
  "listing_snapshots",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    triggerEvent: text("trigger_event").notNull(),
    status: text("status").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    currencyCode: text("currency_code").notNull(),
    countryCode: text("country_code").notNull(),
    city: text("city").notNull(),
    regionLabel: text("region_label").notNull(),
    odometerKm: integer("odometer_km"),
    odometerUnit: text("odometer_unit").notNull().default("km"),
    frontTiresCondition: text("front_tires_condition"),
    rearTiresCondition: text("rear_tires_condition"),
    noDamagesDeclared: integer("no_damages_declared", { mode: "boolean" })
      .notNull()
      .default(false),
    sellerProfileType: text("seller_profile_type").notNull(),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    consentRecordId: text("consent_record_id").references(() => consentRecords.id, {
      onDelete: "set null"
    }),
    payloadJson: text("payload_json").notNull(),
    effectiveAt: text("effective_at").notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_listing_snapshots_listing_version").on(table.listingId, table.version),
    index("idx_listing_snapshots_vehicle_time").on(table.vehicleId, table.effectiveAt)
  ]
);

export const vehicleCommercialPassages = sqliteTable(
  "vehicle_commercial_passages",
  {
    id: text("id").primaryKey(),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    passageType: text("passage_type").notNull(),
    actorAccountRef: text("actor_account_ref").notNull(),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    listingId: text("listing_id").references(() => listings.id, {
      onDelete: "set null"
    }),
    countryCode: text("country_code").notNull(),
    regionGeneralized: text("region_generalized"),
    startedAt: text("started_at").notNull(),
    endedAt: text("ended_at"),
    endReason: text("end_reason"),
    startOdometerKm: integer("start_odometer_km"),
    endOdometerKm: integer("end_odometer_km"),
    evidenceLevel: text("evidence_level").notNull().default("commercial"),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_veh_comm_passages_vehicle_start").on(table.vehicleId, table.startedAt),
    index("idx_veh_comm_passages_listing").on(table.listingId)
  ]
);

export const vehiclePhotoHistory = sqliteTable(
  "vehicle_photo_history",
  {
    id: text("id").primaryKey(),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    listingId: text("listing_id").references(() => listings.id, {
      onDelete: "set null"
    }),
    eventId: text("event_id").references(() => vehicleHistoryEvents.id, {
      onDelete: "set null"
    }),
    mediaVersionId: text("media_version_id").notNull(),
    captureStepCode: text("capture_step_code").notNull(),
    capturedAt: text("captured_at").notNull(),
    sha256Hash: text("sha256_hash").notNull(),
    plateAnonymized: integer("plate_anonymized", { mode: "boolean" }).notNull().default(true),
    isVirtualEnvironment: integer("is_virtual_environment", { mode: "boolean" })
      .notNull()
      .default(false),
    consentRecordId: text("consent_record_id").references(() => consentRecords.id, {
      onDelete: "set null"
    }),
    authorizationScope: text("authorization_scope")
      .notNull()
      .default("anonymized_history_autoreport"),
    redactionStatus: text("redaction_status").notNull().default("verified"),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_veh_photo_history_veh_listing_ver").on(
      table.vehicleId,
      table.listingId,
      table.mediaVersionId
    ),
    index("idx_veh_photo_history_veh_step_time").on(
      table.vehicleId,
      table.captureStepCode,
      table.capturedAt
    )
  ]
);

export const vehicleDamageRecords = sqliteTable(
  "vehicle_damage_records",
  {
    id: text("id").primaryKey(),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    listingId: text("listing_id").references(() => listings.id, {
      onDelete: "set null"
    }),
    eventId: text("event_id").references(() => vehicleHistoryEvents.id, {
      onDelete: "set null"
    }),
    photoHistoryId: text("photo_history_id").references(() => vehiclePhotoHistory.id, {
      onDelete: "set null"
    }),
    damageGroupId: text("damage_group_id"),
    isRepaired: integer("is_repaired", { mode: "boolean" }).notNull().default(false),
    beforePhotoHistoryId: text("before_photo_history_id").references(
      () => vehiclePhotoHistory.id,
      { onDelete: "set null" }
    ),
    afterPhotoHistoryId: text("after_photo_history_id").references(
      () => vehiclePhotoHistory.id,
      { onDelete: "set null" }
    ),
    componentZone: text("component_zone").notNull(),
    damageType: text("damage_type").notNull(),
    severity: text("severity").notNull().default("minor"),
    status: text("status").notNull().default("current_damage"),
    notes: text("notes"),
    markersJson: text("markers_json"),
    evidenceLevel: text("evidence_level").notNull().default("declared"),
    observedAt: text("observed_at").notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_veh_damage_records_vehicle_time").on(table.vehicleId, table.observedAt)]
);

export const vehicleInspections = sqliteTable(
  "vehicle_inspections",
  {
    id: text("id").primaryKey(),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    eventId: text("event_id").references(() => vehicleHistoryEvents.id, {
      onDelete: "set null"
    }),
    inspectorUserId: text("inspector_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    inspectionType: text("inspection_type").notNull(),
    countryCode: text("country_code").notNull().default("BR"),
    odometerKm: integer("odometer_km"),
    summary: text("summary").notNull(),
    evidenceLevel: text("evidence_level").notNull().default("partner_verified"),
    performedAt: text("performed_at").notNull(),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_veh_inspections_vehicle_time").on(table.vehicleId, table.performedAt)]
);

export const vehicleInspectionMeasurements = sqliteTable(
  "vehicle_inspection_measurements",
  {
    id: text("id").primaryKey(),
    inspectionId: text("inspection_id")
      .notNull()
      .references(() => vehicleInspections.id, { onDelete: "cascade" }),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    componentKey: text("component_key").notNull(),
    metricType: text("metric_type").notNull(),
    measuredValue: text("measured_value").notNull(),
    unit: text("unit").notNull(),
    method: text("method"),
    equipment: text("equipment"),
    notes: text("notes"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_veh_insp_meas_inspection").on(table.inspectionId),
    index("idx_veh_insp_meas_vehicle").on(table.vehicleId)
  ]
);

export const vehicleDataDisputes = sqliteTable(
  "vehicle_data_disputes",
  {
    id: text("id").primaryKey(),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    claimantUserId: text("claimant_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    reason: text("reason").notNull(),
    evidenceNotes: text("evidence_notes"),
    status: text("status").notNull().default("open"),
    reviewerUserId: text("reviewer_user_id").references(() => user.id, {
      onDelete: "set null"
    }),
    resolutionNotes: text("resolution_notes"),
    supersedingEventId: text("superseding_event_id"),
    createdAt: text("created_at").notNull(),
    resolvedAt: text("resolved_at")
  },
  (table) => [
    index("idx_veh_data_disputes_status_time").on(table.status, table.createdAt),
    index("idx_veh_data_disputes_vehicle_status").on(table.vehicleId, table.status)
  ]
);

export const vehicleDocuments = sqliteTable(
  "vehicle_documents",
  {
    id: text("id").primaryKey(),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    draftId: text("draft_id").references(() => listingDrafts.id, {
      onDelete: "set null"
    }),
    listingId: text("listing_id").references(() => listings.id, {
      onDelete: "set null"
    }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    documentCategory: text("document_category").notNull().default("maintenance_receipt"),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    sha256Hash: text("sha256_hash").notNull(),
    storageScope: text("storage_scope").notNull().default("private_document"),
    storageBackend: text("storage_backend").notNull(),
    storageKey: text("storage_key").notNull(),
    notes: text("notes"),
    evidenceLevel: text("evidence_level").notNull().default("declared_document"),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_vehicle_documents_vehicle").on(table.vehicleId, table.createdAt),
    index("idx_vehicle_documents_draft").on(table.draftId),
    index("idx_vehicle_documents_listing").on(table.listingId)
  ]
);

/**
 * Ciclo 3 (Fase 4) — AutoReport Web, Biblioteca, Patrocínio e PDF A4:
 * report_orders, listing_report_sponsorships, vehicle_reports,
 * report_entitlements, report_access_logs.
 */

export const reportOrders = sqliteTable(
  "report_orders",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "restrict" }),
    listingId: text("listing_id").references(() => listings.id, {
      onDelete: "set null"
    }),
    accessMode: text("access_mode").notNull().default("free_beta"),
    amountMinor: integer("amount_minor").notNull().default(0),
    currencyCode: text("currency_code").notNull().default("BRL"),
    status: text("status").notNull().default("completed"),
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_report_orders_idempotency").on(table.idempotencyKey),
    index("idx_report_orders_user").on(table.userId, table.createdAt)
  ]
);

export const listingReportSponsorships = sqliteTable(
  "listing_report_sponsorships",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    sponsorUserId: text("sponsor_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    maxReports: integer("max_reports"),
    consumedReports: integer("consumed_reports").notNull().default(0),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_listing_report_sponsorships_listing").on(table.listingId),
    index("idx_listing_report_sponsorships_vehicle").on(table.vehicleId)
  ]
);

export const vehicleReports = sqliteTable(
  "vehicle_reports",
  {
    id: text("id").primaryKey(),
    reportCode: text("report_code").notNull(),
    authenticityToken: text("authenticity_token").notNull(),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "restrict" }),
    listingId: text("listing_id").references(() => listings.id, {
      onDelete: "set null"
    }),
    orderId: text("order_id").references(() => reportOrders.id, {
      onDelete: "set null"
    }),
    versionNumber: integer("version_number").notNull().default(1),
    pipelineVersion: text("pipeline_version").notNull().default("autoreport-v1.0"),
    accessMode: text("access_mode").notNull().default("free_beta"),
    sponsoredByListingId: text("sponsored_by_listing_id").references(() => listings.id, {
      onDelete: "set null"
    }),
    cutoffAt: text("cutoff_at").notNull(),
    maskedIdentifier: text("masked_identifier").notNull(),
    vehicleSummaryJson: text("vehicle_summary_json").notNull(),
    datasetJson: text("dataset_json").notNull(),
    pdfStorageKey: text("pdf_storage_key"),
    pdfSha256: text("pdf_sha256"),
    status: text("status").notNull().default("ready"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_vehicle_reports_code").on(table.reportCode),
    uniqueIndex("uq_vehicle_reports_auth_token").on(table.authenticityToken),
    index("idx_vehicle_reports_vehicle").on(table.vehicleId, table.createdAt)
  ]
);

export const reportEntitlements = sqliteTable(
  "report_entitlements",
  {
    id: text("id").primaryKey(),
    reportId: text("report_id")
      .notNull()
      .references(() => vehicleReports.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    orderId: text("order_id").references(() => reportOrders.id, {
      onDelete: "set null"
    }),
    accessType: text("access_type").notNull().default("free_beta"),
    status: text("status").notNull().default("active"),
    grantedAt: text("granted_at").notNull(),
    revokedAt: text("revoked_at")
  },
  (table) => [
    uniqueIndex("uq_report_entitlements_report_user").on(table.reportId, table.userId),
    index("idx_report_entitlements_user").on(table.userId, table.grantedAt)
  ]
);

export const reportAccessLogs = sqliteTable(
  "report_access_logs",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id").references(() => user.id, {
      onDelete: "set null"
    }),
    action: text("action").notNull(),
    reportId: text("report_id").references(() => vehicleReports.id, {
      onDelete: "set null"
    }),
    vehicleId: text("vehicle_id").references(() => vehicles.id, {
      onDelete: "set null"
    }),
    identifierHashPrefix: text("identifier_hash_prefix"),
    clientKeyHash: text("client_key_hash"),
    outcome: text("outcome").notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_report_access_logs_report").on(table.reportId, table.createdAt),
    index("idx_report_access_logs_actor").on(table.actorUserId, table.createdAt)
  ]
);

/**
 * Ciclo 5 (Fase 6) — AutoTrade Intelligence:
 * Avaliações de aquisição/estoque persistidas com isolamento por usuário/organização.
 */
export const acquisitionEvaluations = sqliteTable(
  "acquisition_evaluations",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    vehicleId: text("vehicle_id").references(() => vehicles.id, {
      onDelete: "set null"
    }),
    reportId: text("report_id").references(() => vehicleReports.id, {
      onDelete: "set null"
    }),
    maskedIdentifier: text("masked_identifier"),
    vehicleLabel: text("vehicle_label").notNull(),
    purpose: text("purpose").notNull().default("resale"),
    currencyCode: text("currency_code").notNull().default("BRL"),
    estimatedResaleMinor: integer("estimated_resale_minor").notNull(),
    acquisitionPriceMinor: integer("acquisition_price_minor").notNull(),
    preparationCostMinor: integer("preparation_cost_minor").notNull().default(0),
    additionalExpensesMinor: integer("additional_expenses_minor").notNull().default(0),
    grossMarginMinor: integer("gross_margin_minor").notNull(),
    netOperationalMarginMinor: integer("net_operational_margin_minor").notNull(),
    expectedDaysToSell: integer("expected_days_to_sell"),
    buyerDemand15dCount: integer("buyer_demand_15d_count").notNull().default(0),
    storeComparableCount: integer("store_comparable_count").notNull().default(0),
    autoTrustScore: integer("auto_trust_score"),
    riskFlagsJson: text("risk_flags_json").notNull().default("[]"),
    recommendationsJson: text("recommendations_json").notNull().default("[]"),
    notes: text("notes"),
    visibility: text("visibility").notNull().default("private"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_acq_eval_user").on(table.userId, table.createdAt),
    index("idx_acq_eval_org").on(table.organizationId, table.createdAt)
  ]
);
