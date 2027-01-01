import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { organizations } from "./identity";
import { listings } from "./marketplace";
import { vehicles } from "./vehicle-master";

/**
 * Schema aditivo da fundação AutoPassport / AutoReport (Ciclo 1):
 * - consent_records: aceite versionado dos termos de publicação e uso histórico de mídia anonimizada (A7)
 * - vehicle_attribute_observations: observações datadas de atributos versionáveis (placa protegida, cores) (A5)
 * - vehicle_identity_audit: trilha auditável de promoção, reapontamento e divergência de VIN (A4)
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
