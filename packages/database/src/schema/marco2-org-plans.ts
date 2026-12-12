import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { plans, subscriptions } from "./commercial";
import { branches, memberships, organizations } from "./identity";

/**
 * Schema do Marco 2 (Etapas 3, 4 e 5):
 * - Localização geográfica por filial (Leaflet + Geoapify) com confirmação obrigatória de alfinete
 * - Verificação de existência física independente por filial (sem verificação documental empresarial)
 * - Hierarquia de usuários separada do RBAC, cargos personalizados por organização e escopos por filial
 * - Matriz editável de Planos × Funcionalidades, versionamento, add-ons e contadores de uso
 */

export const branchLocations = sqliteTable(
  "branch_locations",
  {
    branchId: text("branch_id")
      .primaryKey()
      .references(() => branches.id, { onDelete: "cascade" }),
    latitude: real("latitude").notNull(),
    longitude: real("longitude").notNull(),
    formattedAddress: text("formatted_address").notNull(),
    city: text("city").notNull(),
    stateRegion: text("state_region"),
    postalCode: text("postal_code"),
    countryCode: text("country_code").notNull().default("BR"),
    geocodeSource: text("geocode_source").notNull().default("manual_pin"),
    pinConfirmedAt: text("pin_confirmed_at"),
    confirmedByUserId: text("confirmed_by_user_id").references(() => user.id, {
      onDelete: "set null"
    }),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [index("idx_branch_locations_country_city").on(table.countryCode, table.city)]
);

export const branchPhysicalVerifications = sqliteTable(
  "branch_physical_verifications",
  {
    id: text("id").primaryKey(),
    branchId: text("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    submittedByUserId: text("submitted_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    responsibleUserId: text("responsible_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"),
    facadePhotoKey: text("facade_photo_key"),
    addressEvidenceKey: text("address_evidence_key"),
    notes: text("notes"),
    locationPinConfirmed: integer("location_pin_confirmed", { mode: "boolean" })
      .notNull()
      .default(false),
    reviewerUserId: text("reviewer_user_id").references(() => user.id, { onDelete: "set null" }),
    reviewReason: text("review_reason"),
    reviewedAt: text("reviewed_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_branch_phys_verif_branch").on(table.branchId, table.status),
    index("idx_branch_phys_verif_org").on(table.organizationId, table.status),
    index("idx_branch_phys_verif_status").on(table.status)
  ]
);

export const orgCustomRoles = sqliteTable(
  "org_custom_roles",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    isSystem: integer("is_system", { mode: "boolean" }).notNull().default(false),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    rankLevel: integer("rank_level").notNull().default(50),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_org_custom_roles_org_code").on(table.organizationId, table.code),
    index("idx_org_custom_roles_org").on(table.organizationId)
  ]
);

export const orgRolePermissions = sqliteTable(
  "org_role_permissions",
  {
    roleId: text("role_id")
      .notNull()
      .references(() => orgCustomRoles.id, { onDelete: "cascade" }),
    permissionKey: text("permission_key").notNull()
  },
  (table) => [primaryKey({ columns: [table.roleId, table.permissionKey] })]
);

export const orgMemberRoles = sqliteTable(
  "org_member_roles",
  {
    membershipId: text("membership_id")
      .notNull()
      .references(() => memberships.id, { onDelete: "cascade" }),
    orgRoleId: text("org_role_id")
      .notNull()
      .references(() => orgCustomRoles.id, { onDelete: "cascade" })
  },
  (table) => [primaryKey({ columns: [table.membershipId, table.orgRoleId] })]
);

export const memberScopes = sqliteTable(
  "member_scopes",
  {
    id: text("id").primaryKey(),
    membershipId: text("membership_id")
      .notNull()
      .references(() => memberships.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    scopeType: text("scope_type").notNull().default("organization"),
    branchId: text("branch_id").references(() => branches.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_member_scopes_membership").on(table.membershipId),
    index("idx_member_scopes_org_branch").on(table.organizationId, table.branchId)
  ]
);

export const hierarchyLinks = sqliteTable(
  "hierarchy_links",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    subordinateMembershipId: text("subordinate_membership_id")
      .notNull()
      .references(() => memberships.id, { onDelete: "cascade" }),
    supervisorMembershipId: text("supervisor_membership_id")
      .notNull()
      .references(() => memberships.id, { onDelete: "cascade" }),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null"
    }),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_hierarchy_links_subordinate").on(table.subordinateMembershipId),
    index("idx_hierarchy_links_org").on(table.organizationId),
    index("idx_hierarchy_links_supervisor").on(table.supervisorMembershipId)
  ]
);

export const features = sqliteTable(
  "features",
  {
    key: text("key").primaryKey(),
    category: text("category").notNull(),
    namePt: text("name_pt").notNull(),
    nameEs: text("name_es").notNull(),
    descriptionPt: text("description_pt").notNull().default(""),
    descriptionEs: text("description_es").notNull().default(""),
    valueType: text("value_type").notNull().default("boolean"),
    requiresVerification: integer("requires_verification", { mode: "boolean" })
      .notNull()
      .default(false),
    isPremiumFlag: integer("is_premium_flag", { mode: "boolean" }).notNull().default(false),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_features_category").on(table.category)]
);

export const planFeatures = sqliteTable(
  "plan_features",
  {
    id: text("id").primaryKey(),
    planCode: text("plan_code")
      .notNull()
      .references(() => plans.code, { onDelete: "cascade" }),
    featureKey: text("feature_key")
      .notNull()
      .references(() => features.key, { onDelete: "cascade" }),
    accessMode: text("access_mode").notNull().default("excluded"),
    quotaLimit: integer("quota_limit"),
    isPublicVisible: integer("is_public_visible", { mode: "boolean" }).notNull().default(true),
    effectivePolicy: text("effective_policy").notNull().default("immediate"),
    versionNumber: integer("version_number").notNull().default(1),
    updatedByUserId: text("updated_by_user_id").references(() => user.id, { onDelete: "set null" }),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_plan_features_plan_feature").on(table.planCode, table.featureKey),
    index("idx_plan_features_plan").on(table.planCode)
  ]
);

export const planFeatureVersions = sqliteTable(
  "plan_feature_versions",
  {
    id: text("id").primaryKey(),
    planCode: text("plan_code").notNull(),
    featureKey: text("feature_key").notNull(),
    versionNumber: integer("version_number").notNull(),
    previousJson: text("previous_json"),
    newJson: text("new_json").notNull(),
    effectivePolicy: text("effective_policy").notNull().default("immediate"),
    changedByUserId: text("changed_by_user_id").references(() => user.id, {
      onDelete: "set null"
    }),
    reason: text("reason"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_plan_feature_versions_cell").on(table.planCode, table.featureKey, table.versionNumber)
  ]
);

export const addOnProducts = sqliteTable("add_on_products", {
  code: text("code").primaryKey(),
  namePt: text("name_pt").notNull(),
  nameEs: text("name_es").notNull(),
  featureKey: text("feature_key").references(() => features.key, { onDelete: "set null" }),
  quotaIncrement: integer("quota_increment"),
  amountMinor: integer("amount_minor").notNull(),
  currencyCode: text("currency_code").notNull().default("BRL"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull()
});

export const subscriptionAddOns = sqliteTable(
  "subscription_add_ons",
  {
    id: text("id").primaryKey(),
    subscriptionId: text("subscription_id")
      .notNull()
      .references(() => subscriptions.id, { onDelete: "cascade" }),
    addOnCode: text("add_on_code")
      .notNull()
      .references(() => addOnProducts.code, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull().default(1),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [index("idx_subscription_add_ons_sub").on(table.subscriptionId)]
);

export const usageCounters = sqliteTable(
  "usage_counters",
  {
    id: text("id").primaryKey(),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    featureKey: text("feature_key")
      .notNull()
      .references(() => features.key, { onDelete: "cascade" }),
    periodKey: text("period_key").notNull(),
    usedCount: integer("used_count").notNull().default(0),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_usage_counters_subject_feature_period").on(
      table.subjectType,
      table.subjectId,
      table.featureKey,
      table.periodKey
    )
  ]
);
