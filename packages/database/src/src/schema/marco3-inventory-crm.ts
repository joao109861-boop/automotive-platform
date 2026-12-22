import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { branches, organizations } from "./identity";
import { listings } from "./marketplace";
import { vehicles } from "./vehicle-master";

/**
 * Schema aditivo do Marco 3 (Etapas 6, 7 e 8):
 * - Ciclos de estoque comercial/físico (`inventory_periods`) e movimentações (`inventory_movements`)
 * - CRM completo orientado exclusivamente a WhatsApp (`crm_contacts`, `crm_leads`, `crm_activities`)
 * - Registros declarados de vendas (`sales_records`) e eventos de vitrine/loja (`store_events`)
 */

export const inventoryPeriods = sqliteTable(
  "inventory_periods",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade"
    }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    branchId: text("branch_id").references(() => branches.id, { onDelete: "set null" }),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    cycleNumber: integer("cycle_number").notNull().default(1),
    originCycleId: text("origin_cycle_id"),
    stockCategory: text("stock_category").notNull().default("owned"),
    thirdPartyAuthorizationRef: text("third_party_authorization_ref"),
    thirdPartyAuthorizationExpiresAt: text("third_party_authorization_expires_at"),
    stockStatus: text("stock_status").notNull().default("in_stock"),
    stockEntryAt: text("stock_entry_at").notNull(),
    stockExitAt: text("stock_exit_at"),
    exitReason: text("exit_reason"),
    listingId: text("listing_id").references(() => listings.id, { onDelete: "set null" }),
    listingPublishedAt: text("listing_published_at"),
    saleAt: text("sale_at"),
    acquisitionCostMinor: integer("acquisition_cost_minor"),
    prepCostMinor: integer("prep_cost_minor").notNull().default(0),
    holdingDailyCostMinor: integer("holding_daily_cost_minor").notNull().default(0),
    askingPriceMinor: integer("asking_price_minor"),
    currencyCode: text("currency_code").notNull().default("BRL"),
    retroactiveReason: text("retroactive_reason"),
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "set null"
    }),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_inventory_periods_org_status").on(table.organizationId, table.stockStatus),
    index("idx_inventory_periods_branch_status").on(table.branchId, table.stockStatus),
    index("idx_inventory_periods_vehicle_exit").on(table.vehicleId, table.stockExitAt),
    index("idx_inventory_periods_owner_status").on(table.ownerUserId, table.stockStatus),
    index("idx_inventory_periods_origin_cycle").on(table.originCycleId)
  ]
);

export const inventoryMovements = sqliteTable(
  "inventory_movements",
  {
    id: text("id").primaryKey(),
    periodId: text("period_id")
      .notNull()
      .references(() => inventoryPeriods.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade"
    }),
    branchId: text("branch_id").references(() => branches.id, { onDelete: "set null" }),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    movementType: text("movement_type").notNull(),
    occurredAt: text("occurred_at").notNull(),
    actorUserId: text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
    reason: text("reason"),
    metadataJson: text("metadata_json"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_inventory_movements_period").on(table.periodId, table.occurredAt),
    index("idx_inventory_movements_vehicle").on(table.vehicleId, table.occurredAt)
  ]
);

export const crmContacts = sqliteTable(
  "crm_contacts",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade"
    }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phoneE164: text("phone_e164"),
    email: text("email"),
    city: text("city"),
    countryCode: text("country_code").notNull().default("BR"),
    originChannel: text("origin_channel").notNull().default("whatsapp"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_crm_contacts_org").on(table.organizationId),
    index("idx_crm_contacts_owner").on(table.ownerUserId)
  ]
);

export const crmLeads = sqliteTable(
  "crm_leads",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade"
    }),
    branchId: text("branch_id").references(() => branches.id, { onDelete: "set null" }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    assignedUserId: text("assigned_user_id").references(() => user.id, { onDelete: "set null" }),
    sellerId: text("seller_id"),
    customerUserId: text("customer_user_id"),
    source: text("source").notNull().default("direct"),
    qualificationRule: text("qualification_rule"),
    closedAt: text("closed_at"),
    contactId: text("contact_id")
      .notNull()
      .references(() => crmContacts.id, { onDelete: "cascade" }),
    vehicleId: text("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    listingId: text("listing_id").references(() => listings.id, { onDelete: "set null" }),
    stage: text("stage").notNull().default("interest"),
    budgetMinMinor: integer("budget_min_minor"),
    budgetMaxMinor: integer("budget_max_minor"),
    currencyCode: text("currency_code").notNull().default("BRL"),
    hasTradeIn: integer("has_trade_in", { mode: "boolean" }).notNull().default(false),
    tradeInNotes: text("trade_in_notes"),
    lossReason: text("loss_reason"),
    whatsappClickCount: integer("whatsapp_click_count").notNull().default(0),
    lastActivityAt: text("last_activity_at").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_crm_leads_org_stage").on(table.organizationId, table.stage),
    index("idx_crm_leads_owner_stage").on(table.ownerUserId, table.stage),
    index("idx_crm_leads_branch").on(table.branchId)
  ]
);

export const crmActivities = sqliteTable(
  "crm_activities",
  {
    id: text("id").primaryKey(),
    leadId: text("lead_id")
      .notNull()
      .references(() => crmLeads.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade"
    }),
    actorUserId: text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
    activityType: text("activity_type").notNull(),
    summary: text("summary").notNull(),
    whatsappPayloadText: text("whatsapp_payload_text"),
    scheduledFor: text("scheduled_for"),
    completedAt: text("completed_at"),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_crm_activities_lead").on(table.leadId, table.createdAt)]
);

export const salesRecords = sqliteTable(
  "sales_records",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade"
    }),
    branchId: text("branch_id").references(() => branches.id, { onDelete: "set null" }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sellerUserId: text("seller_user_id").references(() => user.id, { onDelete: "set null" }),
    sellerId: text("seller_id"),
    listingId: text("listing_id"),
    periodId: text("period_id").references(() => inventoryPeriods.id, { onDelete: "set null" }),
    leadId: text("lead_id").references(() => crmLeads.id, { onDelete: "set null" }),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    saleAt: text("sale_at").notNull(),
    salePriceMinor: integer("sale_price_minor").notNull(),
    discountMinor: integer("discount_minor").notNull().default(0),
    acquisitionCostMinor: integer("acquisition_cost_minor").notNull().default(0),
    prepCostMinor: integer("prep_cost_minor").notNull().default(0),
    holdingCostMinor: integer("holding_cost_minor").notNull().default(0),
    currencyCode: text("currency_code").notNull().default("BRL"),
    physicalExitConfirmed: integer("physical_exit_confirmed", { mode: "boolean" })
      .notNull()
      .default(false),
    notes: text("notes"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_sales_records_org_sale").on(table.organizationId, table.saleAt),
    index("idx_sales_records_owner_sale").on(table.ownerUserId, table.saleAt)
  ]
);

export const storeEvents = sqliteTable(
  "store_events",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade"
    }),
    branchId: text("branch_id").references(() => branches.id, { onDelete: "set null" }),
    sellerUserId: text("seller_user_id").references(() => user.id, { onDelete: "set null" }),
    actorUserId: text("actor_user_id").references(() => user.id, { onDelete: "set null" }),
    eventType: text("event_type").notNull(),
    sourceChannel: text("source_channel").notNull().default("web"),
    countryCode: text("country_code"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_store_events_org").on(table.organizationId, table.createdAt),
    index("idx_store_events_seller").on(table.sellerUserId, table.createdAt)
  ]
);
