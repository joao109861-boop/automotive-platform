import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { organizations } from "./identity";
import { vehicles } from "./vehicle-master";

/**
 * Schema da Etapa 05 — AutoStudio (Mídia, Showroom Virtual, Fila, Créditos Sandbox,
 * Moderação Visual, Aprovação e Relatório Pré-Venda).
 * DDL gerenciada exclusivamente via Drizzle Kit.
 */

export const showroomTemplates = sqliteTable(
  "showroom_templates",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    namePt: text("name_pt").notNull(),
    nameEs: text("name_es").notNull(),
    categoryTagsJson: text("category_tags_json").notNull(),
    supportedAnglesJson: text("supported_angles_json").notNull(),
    paletteTopHex: text("palette_top_hex").notNull(),
    paletteBottomHex: text("palette_bottom_hex").notNull(),
    floorHex: text("floor_hex").notNull(),
    accentHex: text("accent_hex").notNull(),
    licenseStatus: text("license_status").notNull().default("licensed_internal"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_showroom_templates_active").on(table.isActive)]
);

export const showroomBranding = sqliteTable(
  "showroom_branding",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .unique()
      .references(() => organizations.id, { onDelete: "cascade" }),
    brandLabel: text("brand_label").notNull(),
    primaryColorHex: text("primary_color_hex").notNull(),
    accentColorHex: text("accent_color_hex").notNull(),
    logoTextOverride: text("logo_text_override"),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, {
      onDelete: "set null"
    }),
    updatedAt: text("updated_at").notNull()
  }
);

export const photoCaptureSteps = sqliteTable(
  "photo_capture_steps",
  {
    code: text("code").primaryKey(),
    sortOrder: integer("sort_order").notNull(),
    isRequired: integer("is_required", { mode: "boolean" }).notNull().default(true),
    angleGroup: text("angle_group").notNull(),
    titlePt: text("title_pt").notNull(),
    titleEs: text("title_es").notNull(),
    guidePt: text("guide_pt").notNull(),
    guideEs: text("guide_es").notNull(),
    silhouetteKey: text("silhouette_key").notNull()
  },
  (table) => [index("idx_photo_capture_steps_sort").on(table.sortOrder)]
);

export const listingDrafts = sqliteTable(
  "listing_drafts",
  {
    id: text("id").primaryKey(),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "restrict" }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    title: text("title").notNull(),
    status: text("status").notNull().default("draft"),
    askingPriceMinor: integer("asking_price_minor"),
    currencyCode: text("currency_code").notNull().default("BRL"),
    selectedTemplateId: text("selected_template_id").references(() => showroomTemplates.id, {
      onDelete: "set null"
    }),
    notes: text("notes"),
    noDamagesDeclared: integer("no_damages_declared", { mode: "boolean" })
      .notNull()
      .default(false),
    frontTiresCondition: text("front_tires_condition"),
    rearTiresCondition: text("rear_tires_condition"),
    wizardStep: integer("wizard_step").notNull().default(1),
    revision: integer("revision").notNull().default(1),
    idempotencyKey: text("idempotency_key"),
    wizardPayloadJson: text("wizard_payload_json"),
    identityResolutionStatus: text("identity_resolution_status").notNull().default("pending"),
    identityMismatchJson: text("identity_mismatch_json"),
    autoSavedAt: text("auto_saved_at").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_listing_drafts_owner").on(table.ownerUserId),
    index("idx_listing_drafts_org").on(table.organizationId),
    index("idx_listing_drafts_vehicle").on(table.vehicleId),
    index("idx_listing_drafts_status").on(table.status),
    index("idx_listing_drafts_idempotency").on(table.ownerUserId, table.idempotencyKey)
  ]
);

export const listingDraftStatusHistory = sqliteTable(
  "listing_draft_status_history",
  {
    id: text("id").primaryKey(),
    draftId: text("draft_id")
      .notNull()
      .references(() => listingDrafts.id, { onDelete: "cascade" }),
    fromStatus: text("from_status"),
    toStatus: text("to_status").notNull(),
    actorUserId: text("actor_user_id").references(() => user.id, {
      onDelete: "set null"
    }),
    reason: text("reason").notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_draft_status_history_draft").on(table.draftId)]
);

export const mediaBlobs = sqliteTable("media_blobs", {
  storageKey: text("storage_key").primaryKey(),
  storageScope: text("storage_scope").notNull(),
  mimeType: text("mime_type").notNull(),
  byteSize: integer("byte_size").notNull(),
  contentB64: text("content_b64").notNull(),
  createdAt: text("created_at").notNull()
});

export const mediaAssets = sqliteTable(
  "media_assets",
  {
    id: text("id").primaryKey(),
    draftId: text("draft_id")
      .notNull()
      .references(() => listingDrafts.id, { onDelete: "cascade" }),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "restrict" }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    captureStepCode: text("capture_step_code")
      .notNull()
      .references(() => photoCaptureSteps.code, { onDelete: "restrict" }),
    storageScope: text("storage_scope").notNull().default("private"),
    storageBackend: text("storage_backend").notNull(),
    storageKey: text("storage_key").notNull(),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    widthPx: integer("width_px").notNull(),
    heightPx: integer("height_px").notNull(),
    sha256Hash: text("sha256_hash").notNull(),
    exifStripped: integer("exif_stripped", { mode: "boolean" }).notNull().default(true),
    uploadStatus: text("upload_status").notNull().default("pending_upload"),
    moderationStatus: text("moderation_status").notNull().default("pending"),
    detectedVehicleCount: integer("detected_vehicle_count").notNull().default(1),
    plateDetected: integer("plate_detected", { mode: "boolean" }).notNull().default(false),
    plateBboxJson: text("plate_bbox_json"),
    damageType: text("damage_type"),
    damageNotes: text("damage_notes"),
    damageMarkersJson: text("damage_markers_json"),
    damageRepaired: integer("damage_repaired", { mode: "boolean" }).notNull().default(false),
    damagePhotoStage: text("damage_photo_stage"),
    damageGroupId: text("damage_group_id"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_media_assets_draft").on(table.draftId),
    index("idx_media_assets_owner").on(table.ownerUserId),
    index("idx_media_assets_moderation").on(table.moderationStatus)
  ]
);

export const creditAccounts = sqliteTable(
  "credit_accounts",
  {
    id: text("id").primaryKey(),
    ownerType: text("owner_type").notNull(),
    ownerId: text("owner_id").notNull(),
    availableCredits: integer("available_credits").notNull().default(0),
    reservedCredits: integer("reserved_credits").notNull().default(0),
    isSandbox: integer("is_sandbox", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [uniqueIndex("uq_credit_accounts_owner").on(table.ownerType, table.ownerId)]
);

export const creditReservations = sqliteTable(
  "credit_reservations",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id")
      .notNull()
      .references(() => creditAccounts.id, { onDelete: "restrict" }),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    amountCredits: integer("amount_credits").notNull(),
    status: text("status").notNull().default("reserved"),
    reason: text("reason").notNull(),
    referenceType: text("reference_type").notNull(),
    referenceId: text("reference_id").notNull(),
    createdAt: text("created_at").notNull(),
    resolvedAt: text("resolved_at")
  },
  (table) => [
    index("idx_credit_reservations_account").on(table.accountId),
    index("idx_credit_reservations_status").on(table.status)
  ]
);

export const creditLedger = sqliteTable(
  "credit_ledger",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id")
      .notNull()
      .references(() => creditAccounts.id, { onDelete: "restrict" }),
    reservationId: text("reservation_id").references(() => creditReservations.id, {
      onDelete: "set null"
    }),
    entryType: text("entry_type").notNull(),
    deltaAvailable: integer("delta_available").notNull(),
    deltaReserved: integer("delta_reserved").notNull(),
    balanceAvailableAfter: integer("balance_available_after").notNull(),
    balanceReservedAfter: integer("balance_reserved_after").notNull(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    description: text("description").notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_credit_ledger_account").on(table.accountId)]
);

export const processingJobs = sqliteTable(
  "processing_jobs",
  {
    id: text("id").primaryKey(),
    draftId: text("draft_id")
      .notNull()
      .references(() => listingDrafts.id, { onDelete: "cascade" }),
    mediaAssetId: text("media_asset_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    jobType: text("job_type").notNull(),
    status: text("status").notNull().default("queued"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    templateId: text("template_id").references(() => showroomTemplates.id, {
      onDelete: "set null"
    }),
    reservationId: text("reservation_id").references(() => creditReservations.id, {
      onDelete: "set null"
    }),
    quotedCredits: integer("quoted_credits").notNull(),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    leaseOwner: text("lease_owner"),
    leaseExpiresAt: text("lease_expires_at"),
    heartbeatAt: text("heartbeat_at"),
    progressPct: integer("progress_pct").notNull().default(0),
    simulateFailure: integer("simulate_failure", { mode: "boolean" }).notNull().default(false),
    errorCode: text("error_code"),
    errorMessageSanitized: text("error_message_sanitized"),
    resultVersionId: text("result_version_id"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull(),
    completedAt: text("completed_at")
  },
  (table) => [
    index("idx_processing_jobs_draft").on(table.draftId),
    index("idx_processing_jobs_asset").on(table.mediaAssetId),
    index("idx_processing_jobs_status").on(table.status)
  ]
);

export const mediaVersions = sqliteTable(
  "media_versions",
  {
    id: text("id").primaryKey(),
    mediaAssetId: text("media_asset_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "cascade" }),
    versionKind: text("version_kind").notNull(),
    templateId: text("template_id").references(() => showroomTemplates.id, {
      onDelete: "set null"
    }),
    jobId: text("job_id").references(() => processingJobs.id, { onDelete: "set null" }),
    storageScope: text("storage_scope").notNull(),
    storageKey: text("storage_key").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    widthPx: integer("width_px").notNull(),
    heightPx: integer("height_px").notNull(),
    sha256Hash: text("sha256_hash").notNull(),
    isVirtualEnvironment: integer("is_virtual_environment", { mode: "boolean" })
      .notNull()
      .default(false),
    plateAnonymized: integer("plate_anonymized", { mode: "boolean" }).notNull().default(false),
    vehiclePreservationScore: integer("vehicle_preservation_score").notNull().default(10000),
    approvalStatus: text("approval_status").notNull().default("pending_approval"),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null"
    }),
    approvedAt: text("approved_at"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_media_versions_asset").on(table.mediaAssetId),
    index("idx_media_versions_kind").on(table.versionKind),
    index("idx_media_versions_approval").on(table.approvalStatus)
  ]
);

export const moderationCases = sqliteTable(
  "moderation_cases",
  {
    id: text("id").primaryKey(),
    draftId: text("draft_id")
      .notNull()
      .references(() => listingDrafts.id, { onDelete: "cascade" }),
    mediaAssetId: text("media_asset_id").references(() => mediaAssets.id, {
      onDelete: "cascade"
    }),
    caseType: text("case_type").notNull(),
    severity: text("severity").notNull(),
    status: text("status").notNull(),
    summary: text("summary").notNull(),
    suggestedAction: text("suggested_action").notNull(),
    reviewedByUserId: text("reviewed_by_user_id").references(() => user.id, {
      onDelete: "set null"
    }),
    reviewNotes: text("review_notes"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_moderation_cases_draft").on(table.draftId),
    index("idx_moderation_cases_status").on(table.status)
  ]
);

export const approvals = sqliteTable(
  "approvals",
  {
    id: text("id").primaryKey(),
    draftId: text("draft_id")
      .notNull()
      .references(() => listingDrafts.id, { onDelete: "cascade" }),
    mediaVersionId: text("media_version_id")
      .notNull()
      .references(() => mediaVersions.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    decision: text("decision").notNull(),
    notes: text("notes"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_approvals_draft").on(table.draftId),
    index("idx_approvals_version").on(table.mediaVersionId)
  ]
);

export const presaleReports = sqliteTable(
  "presale_reports",
  {
    id: text("id").primaryKey(),
    draftId: text("draft_id")
      .notNull()
      .references(() => listingDrafts.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull(),
    completenessScore: integer("completeness_score").notNull(),
    photoCoveragePct: integer("photo_coverage_pct").notNull(),
    priceGuidanceStatus: text("price_guidance_status").notNull(),
    priceMinMinor: integer("price_min_minor"),
    priceMaxMinor: integer("price_max_minor"),
    priceAvgMinor: integer("price_avg_minor"),
    priceMedianMinor: integer("price_median_minor"),
    priceSampleSize: integer("price_sample_size").notNull().default(0),
    priceCurrencyCode: text("price_currency_code").notNull(),
    priceRegionLabel: text("price_region_label").notNull(),
    priceObservedAt: text("price_observed_at").notNull(),
    disclaimerText: text("disclaimer_text").notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_presale_reports_draft").on(table.draftId)]
);

export const presaleRecommendations = sqliteTable(
  "presale_recommendations",
  {
    id: text("id").primaryKey(),
    reportId: text("report_id")
      .notNull()
      .references(() => presaleReports.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    priority: text("priority").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    evidenceRef: text("evidence_ref").notNull(),
    serviceLinkType: text("service_link_type").notNull(),
    isOptional: integer("is_optional", { mode: "boolean" }).notNull().default(true),
    status: text("status").notNull().default("pending"),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [index("idx_presale_recs_report").on(table.reportId)]
);
