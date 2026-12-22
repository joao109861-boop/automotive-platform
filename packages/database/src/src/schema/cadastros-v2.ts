import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { listings } from "./marketplace";
import { vehicles } from "./vehicle-master";

/**
 * Schema aditivo do Marco 1 — Cadastros, Verificações Pessoais, Veículos de Troca e Eventos (Revisão 02).
 * Não inclui fluxo documental empresarial nem selo de Empresa Verificada.
 */

export const userContactProfiles = sqliteTable("user_contact_profiles", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  phoneE164: text("phone_e164"),
  city: text("city"),
  countryCode: text("country_code").notNull().default("BR"),
  emailConfirmedAt: text("email_confirmed_at"),
  phoneConfirmedAt: text("phone_confirmed_at"),
  canonicalProfileCode: text("canonical_profile_code").notNull().default("INDIVIDUAL"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull()
});

export const userVerifications = sqliteTable(
  "user_verifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    channelOrKind: text("channel_or_kind").notNull(),
    targetValue: text("target_value"),
    codeHash: text("code_hash"),
    sandboxCodePreview: text("sandbox_code_preview"),
    status: text("status").notNull().default("pending"),
    reviewerUserId: text("reviewer_user_id").references(() => user.id, { onDelete: "set null" }),
    reviewReason: text("review_reason"),
    expiresAt: text("expires_at"),
    verifiedAt: text("verified_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_user_verifications_user_kind").on(table.userId, table.channelOrKind),
    index("idx_user_verifications_status").on(table.status)
  ]
);

export const verificationDocuments = sqliteTable(
  "verification_documents",
  {
    id: text("id").primaryKey(),
    verificationId: text("verification_id")
      .notNull()
      .references(() => userVerifications.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    documentKind: text("document_kind").notNull(),
    storageKey: text("storage_key").notNull(),
    mimeType: text("mime_type").notNull(),
    sha256Hex: text("sha256_hex").notNull(),
    status: text("status").notNull().default("uploaded"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_verification_docs_verif").on(table.verificationId),
    index("idx_verification_docs_user").on(table.userId)
  ]
);

export const verificationBadges = sqliteTable(
  "verification_badges",
  {
    id: text("id").primaryKey(),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    badgeCode: text("badge_code").notNull(),
    status: text("status").notNull().default("active"),
    grantedByUserId: text("granted_by_user_id").references(() => user.id, { onDelete: "set null" }),
    reason: text("reason"),
    grantedAt: text("granted_at").notNull(),
    revokedAt: text("revoked_at")
  },
  (table) => [
    uniqueIndex("uq_verification_badges_subject_code").on(
      table.subjectType,
      table.subjectId,
      table.badgeCode
    ),
    index("idx_verification_badges_subject").on(table.subjectType, table.subjectId)
  ]
);

export const vehicleTradeIns = sqliteTable(
  "vehicle_trade_ins",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    vehicleId: text("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    makeModelSummary: text("make_model_summary").notNull(),
    modelYear: integer("model_year").notNull(),
    odometerKm: integer("odometer_km"),
    conditionNotes: text("condition_notes").notNull(),
    estimatedValueMinor: integer("estimated_value_minor"),
    currencyCode: text("currency_code").notNull().default("BRL"),
    photoUrlsJson: text("photo_urls_json").notNull().default("[]"),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [index("idx_vehicle_trade_ins_user_status").on(table.userId, table.status)]
);

export const listingEvents = sqliteTable(
  "listing_events",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    organizationId: text("organization_id"),
    branchId: text("branch_id"),
    sellerId: text("seller_id"),
    shareLinkId: text("share_link_id"),
    actorUserId: text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
    anonymousSessionId: text("anonymous_session_id"),
    visitorFingerprintHash: text("visitor_fingerprint_hash"),
    eventType: text("event_type").notNull(),
    sourceChannel: text("source_channel").notNull().default("web"),
    countryCode: text("country_code"),
    isBotFiltered: integer("is_bot_filtered", { mode: "boolean" }).notNull().default(false),
    metadataJson: text("metadata_json"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_listing_events_listing_type").on(table.listingId, table.eventType, table.createdAt),
    index("idx_listing_events_actor").on(table.actorUserId),
    index("idx_listing_events_org_source").on(
      table.organizationId,
      table.sourceChannel,
      table.createdAt
    ),
    index("idx_listing_events_seller").on(table.sellerId, table.createdAt)
  ]
);

export const searchEvents = sqliteTable(
  "search_events",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
    visitorFingerprintHash: text("visitor_fingerprint_hash"),
    queryText: text("query_text"),
    filtersJson: text("filters_json").notNull(),
    resultsCount: integer("results_count").notNull(),
    isZeroResults: integer("is_zero_results", { mode: "boolean" }).notNull().default(false),
    searchMode: text("search_mode").notNull().default("structured"),
    countryCode: text("country_code"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_search_events_created_at").on(table.createdAt),
    index("idx_search_events_zero_results").on(table.isZeroResults)
  ]
);
