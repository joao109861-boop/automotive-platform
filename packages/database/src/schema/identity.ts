import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";

/**
 * Schema de Identidade, Perfis Exclusivos, Organizações/Filiais, Permissões e Entitlements (Etapa 03).
 * Suporta cadastro progressivo sem exigir campos empresariais na criação inicial da conta.
 */

export const profiles = sqliteTable(
  "profiles",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    profileType: text("profile_type").notNull(),
    status: text("status").notNull().default("active"),
    displayName: text("display_name").notNull(),
    countryCode: text("country_code").notNull().default("BR"),
    preferredLocale: text("preferred_locale").notNull().default("pt-BR"),
    regionLabel: text("region_label"),
    specialtiesJson: text("specialties_json"),
    slug: text("slug"),
    tradeDescription: text("trade_description"),
    logoUrl: text("logo_url"),
    bannerUrl: text("banner_url"),
    facadeUrl: text("facade_url"),
    commercialWhatsapp: text("commercial_whatsapp"),
    commercialPhone: text("commercial_phone"),
    commercialEmail: text("commercial_email"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_profiles_user_type").on(table.userId, table.profileType),
    index("idx_profiles_user_id").on(table.userId)
  ]
);

export const organizations = sqliteTable(
  "organizations",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    orgType: text("org_type").notNull(),
    name: text("name").notNull(),
    legalName: text("legal_name"),
    taxId: text("tax_id"),
    countryCode: text("country_code").notNull(),
    verificationStatus: text("verification_status").notNull().default("unverified"),
    commercialAddress: text("commercial_address"),
    stateCode: text("state_code"),
    city: text("city"),
    responsibleName: text("responsible_name"),
    commercialWhatsapp: text("commercial_whatsapp"),
    commercialPhone: text("commercial_phone"),
    commercialEmail: text("commercial_email"),
    tradeDescription: text("trade_description"),
    openingHoursJson: text("opening_hours_json"),
    defaultSellerId: text("default_seller_id"),
    logoUrl: text("logo_url"),
    bannerUrl: text("banner_url"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_organizations_type").on(table.orgType),
    index("idx_organizations_verification").on(table.verificationStatus)
  ]
);

export const branches = sqliteTable(
  "branches",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    countryCode: text("country_code").notNull(),
    city: text("city").notNull(),
    commercialAddress: text("commercial_address"),
    commercialWhatsapp: text("commercial_whatsapp"),
    commercialPhone: text("commercial_phone"),
    commercialEmail: text("commercial_email"),
    openingHoursJson: text("opening_hours_json"),
    status: text("status").notNull().default("active"),
    isHeadquarters: integer("is_headquarters", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [index("idx_branches_org_id").on(table.organizationId)]
);

export const roles = sqliteTable("roles", {
  id: text("id").primaryKey(),
  scope: text("scope").notNull(),
  description: text("description").notNull()
});

export const permissions = sqliteTable("permissions", {
  id: text("id").primaryKey(),
  description: text("description").notNull()
});

export const rolePermissions = sqliteTable(
  "role_permissions",
  {
    roleId: text("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permissionId: text("permission_id")
      .notNull()
      .references(() => permissions.id, { onDelete: "cascade" })
  },
  (table) => [primaryKey({ columns: [table.roleId, table.permissionId] })]
);

export const memberships = sqliteTable(
  "memberships",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    roleId: text("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "restrict" }),
    branchId: text("branch_id").references(() => branches.id, { onDelete: "set null" }),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_memberships_org_user").on(table.organizationId, table.userId),
    index("idx_memberships_user_id").on(table.userId)
  ]
);

export const entitlements = sqliteTable(
  "entitlements",
  {
    id: text("id").primaryKey(),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    moduleKey: text("module_key").notNull(),
    status: text("status").notNull().default("active"),
    source: text("source").notNull().default("default_free"),
    expiresAt: text("expires_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_entitlements_subject_module").on(
      table.subjectType,
      table.subjectId,
      table.moduleKey
    ),
    index("idx_entitlements_subject").on(table.subjectType, table.subjectId)
  ]
);

export const userConsents = sqliteTable(
  "user_consents",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    consentType: text("consent_type").notNull(),
    granted: integer("granted", { mode: "boolean" }).notNull(),
    policyVersion: text("policy_version").notNull(),
    countryCode: text("country_code").notNull(),
    recordedAt: text("recorded_at").notNull()
  },
  (table) => [index("idx_user_consents_user_type").on(table.userId, table.consentType)]
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    action: text("action").notNull(),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id").notNull(),
    metadataJson: text("metadata_json"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_audit_logs_actor").on(table.actorUserId),
    index("idx_audit_logs_org").on(table.organizationId)
  ]
);

export const adminSecuritySettings = sqliteTable("admin_security_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  pinHash: text("pin_hash"),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  lockedUntil: text("locked_until"),
  elevatedUntil: text("elevated_until"),
  lastMethod: text("last_method"),
  updatedAt: text("updated_at").notNull()
});
