import {
  index,
  sqliteTable,
  text,
  uniqueIndex
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { branches, organizations } from "./identity";
import { orgCustomRoles } from "./marco2-org-plans";
import { listings } from "./marketplace";

/**
 * Schema aditivo — QR Code, Compartilhamento de Anúncios e Gestão de Vendedores.
 * Reutiliza `organizations`, `branches`, `listings`, `listing_events`, `crm_leads` e `sales_records`.
 */

export const storeSellers = sqliteTable(
  "store_sellers",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    branchId: text("branch_id").references(() => branches.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    fullName: text("full_name").notNull(),
    displayName: text("display_name").notNull(),
    email: text("email"),
    phoneCountryCode: text("phone_country_code").notNull().default("+55"),
    phoneE164: text("phone_e164"),
    whatsappE164: text("whatsapp_e164"),
    profilePhotoUrl: text("profile_photo_url"),
    jobTitle: text("job_title").notNull().default("Consultor Comercial"),
    managerSellerId: text("manager_seller_id"),
    orgRoleId: text("org_role_id").references(() => orgCustomRoles.id, { onDelete: "set null" }),
    permissionsJson: text("permissions_json"),
    invitationStatus: text("invitation_status").notNull().default("not_invited"),
    invitationToken: text("invitation_token"),
    status: text("status").notNull().default("active"),
    availabilityStatus: text("availability_status").notNull().default("available"),
    hiredAt: text("hired_at"),
    terminatedAt: text("terminated_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_store_sellers_org_status").on(table.organizationId, table.status),
    index("idx_store_sellers_branch").on(table.branchId),
    index("idx_store_sellers_user").on(table.userId),
    uniqueIndex("uq_store_sellers_org_user_not_null").on(table.organizationId, table.userId)
  ]
);

export const listingShareLinks = sqliteTable(
  "listing_share_links",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    publicToken: text("public_token").notNull(),
    source: text("source").notNull().default("qr_vehicle"),
    sellerId: text("seller_id").references(() => storeSellers.id, { onDelete: "set null" }),
    createdByUserId: text("created_by_user_id").references(() => user.id, { onDelete: "set null" }),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_listing_share_links_listing").on(table.listingId, table.source),
    uniqueIndex("uq_listing_share_links_token").on(table.publicToken)
  ]
);

export const listingQrCodes = sqliteTable(
  "listing_qr_codes",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    shareLinkId: text("share_link_id")
      .notNull()
      .references(() => listingShareLinks.id, { onDelete: "cascade" }),
    qrType: text("qr_type").notNull().default("vehicle_windshield"),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [index("idx_listing_qr_codes_listing").on(table.listingId, table.qrType)]
);

export const sellerAssignmentHistory = sqliteTable(
  "seller_assignment_history",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade"
    }),
    previousSellerId: text("previous_seller_id").references(() => storeSellers.id, {
      onDelete: "set null"
    }),
    newSellerId: text("new_seller_id").references(() => storeSellers.id, {
      onDelete: "set null"
    }),
    previousBackupSellerId: text("previous_backup_seller_id").references(() => storeSellers.id, {
      onDelete: "set null"
    }),
    newBackupSellerId: text("new_backup_seller_id").references(() => storeSellers.id, {
      onDelete: "set null"
    }),
    changedByUserId: text("changed_by_user_id").references(() => user.id, {
      onDelete: "set null"
    }),
    changeReason: text("change_reason"),
    assignedAt: text("assigned_at").notNull()
  },
  (table) => [
    index("idx_seller_assignment_history_listing").on(table.listingId, table.assignedAt),
    index("idx_seller_assignment_history_org").on(table.organizationId, table.assignedAt)
  ]
);

export const platformMessageTemplates = sqliteTable(
  "platform_message_templates",
  {
    id: text("id").primaryKey(),
    templateKey: text("template_key").notNull(),
    locale: text("locale").notNull().default("pt-BR"),
    bodyTemplate: text("body_template").notNull(),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, {
      onDelete: "set null"
    }),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_platform_msg_tpl_key_locale").on(table.templateKey, table.locale)
  ]
);
