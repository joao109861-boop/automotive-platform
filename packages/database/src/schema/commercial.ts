import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { organizations } from "./identity";
import { listingPackages, listings } from "./marketplace";
import { vehicles } from "./vehicle-master";

/**
 * Schema da Etapa 07 — Comercialização, Monetização Sandbox,
 * Mesa de Negócios (ofertas simples e limiar privado), Permutas/B2B,
 * Chat incremental e Notificações/Outbox sem disparo financeiro real.
 */

export const plans = sqliteTable("plans", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  targetProfileType: text("target_profile_type").notNull(),
  billingCycle: text("billing_cycle").notNull().default("monthly"),
  amountMinor: integer("amount_minor").notNull(),
  currencyCode: text("currency_code").notNull().default("BRL"),
  unlimitedListings: integer("unlimited_listings", { mode: "boolean" }).notNull().default(false),
  aiCreditsMonthlyAllowance: integer("ai_credits_monthly_allowance").notNull().default(0),
  pricingStatus: text("pricing_status")
    .notNull()
    .default("sandbox_pending_commercial_approval"),
  isSandbox: integer("is_sandbox", { mode: "boolean" }).notNull().default(true),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull()
});

export const modules = sqliteTable("modules", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true)
});

export const planModules = sqliteTable(
  "plan_modules",
  {
    planCode: text("plan_code")
      .notNull()
      .references(() => plans.code, { onDelete: "cascade" }),
    moduleKey: text("module_key")
      .notNull()
      .references(() => modules.key, { onDelete: "cascade" })
  },
  (table) => [primaryKey({ columns: [table.planCode, table.moduleKey] })]
);

export const subscriptions = sqliteTable(
  "subscriptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    planCode: text("plan_code")
      .notNull()
      .references(() => plans.code, { onDelete: "restrict" }),
    status: text("status").notNull().default("active"),
    startsAt: text("starts_at").notNull(),
    expiresAt: text("expires_at").notNull(),
    graceUntil: text("grace_until"),
    autoRenew: integer("auto_renew", { mode: "boolean" }).notNull().default(false),
    isSandbox: integer("is_sandbox", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_subscriptions_user").on(table.userId),
    index("idx_subscriptions_org").on(table.organizationId),
    index("idx_subscriptions_status").on(table.status)
  ]
);

export const publicationOrders = sqliteTable(
  "publication_orders",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    packageCode: text("package_code")
      .notNull()
      .references(() => listingPackages.code, { onDelete: "restrict" }),
    listingId: text("listing_id").references(() => listings.id, { onDelete: "set null" }),
    amountMinor: integer("amount_minor").notNull(),
    currencyCode: text("currency_code").notNull().default("BRL"),
    status: text("status").notNull().default("pending"),
    paidAt: text("paid_at"),
    publishedAt: text("published_at"),
    expiresAt: text("expires_at"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_pub_orders_user").on(table.userId),
    index("idx_pub_orders_status").on(table.status)
  ]
);

export const paymentAttempts = sqliteTable(
  "payment_attempts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    provider: text("provider").notNull().default("sandbox_mock"),
    amountMinor: integer("amount_minor").notNull(),
    currencyCode: text("currency_code").notNull(),
    status: text("status").notNull().default("pending"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_payment_attempts_user").on(table.userId),
    index("idx_payment_attempts_target").on(table.targetType, table.targetId)
  ]
);

export const paymentWebhookEvents = sqliteTable(
  "payment_webhook_events",
  {
    id: text("id").primaryKey(),
    provider: text("provider").notNull(),
    providerEventId: text("provider_event_id").notNull().unique(),
    eventType: text("event_type").notNull(),
    signatureValid: integer("signature_valid", { mode: "boolean" }).notNull(),
    payloadJson: text("payload_json").notNull(),
    processedAt: text("processed_at").notNull()
  },
  (table) => [index("idx_webhook_events_provider").on(table.provider, table.eventType)]
);

export const privateOfferThresholds = sqliteTable("private_offer_thresholds", {
  id: text("id").primaryKey(),
  listingId: text("listing_id")
    .notNull()
    .unique()
    .references(() => listings.id, { onDelete: "cascade" }),
  ownerUserId: text("owner_user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  offersEnabled: integer("offers_enabled", { mode: "boolean" }).notNull().default(true),
  minInterestingAmountMinor: integer("min_interesting_amount_minor"),
  currencyCode: text("currency_code").notNull().default("BRL"),
  updatedAt: text("updated_at").notNull()
});

export const offers = sqliteTable(
  "offers",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    buyerUserId: text("buyer_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sellerUserId: text("seller_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    amountMinor: integer("amount_minor").notNull(),
    currencyCode: text("currency_code").notNull(),
    message: text("message"),
    status: text("status").notNull().default("received"),
    metPrivateThreshold: integer("met_private_threshold", { mode: "boolean" })
      .notNull()
      .default(false),
    viewedAt: text("viewed_at"),
    archivedAt: text("archived_at"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_offers_listing").on(table.listingId),
    index("idx_offers_buyer").on(table.buyerUserId),
    index("idx_offers_seller").on(table.sellerUserId)
  ]
);

export const exchangePreferences = sqliteTable("exchange_preferences", {
  id: text("id").primaryKey(),
  listingId: text("listing_id")
    .notNull()
    .unique()
    .references(() => listings.id, { onDelete: "cascade" }),
  ownerUserId: text("owner_user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  acceptsExchange: integer("accepts_exchange", { mode: "boolean" }).notNull().default(false),
  acceptedMakesJson: text("accepted_makes_json"),
  minModelYear: integer("min_model_year"),
  maxOdometerKm: integer("max_odometer_km"),
  maxValueMinor: integer("max_value_minor"),
  currencyCode: text("currency_code").notNull().default("BRL"),
  acceptsHigherValue: integer("accepts_higher_value", { mode: "boolean" })
    .notNull()
    .default(false),
  acceptsAnyForEvaluation: integer("accepts_any_for_evaluation", { mode: "boolean" })
    .notNull()
    .default(false),
  notes: text("notes"),
  updatedAt: text("updated_at").notNull()
});

export const exchangeProposals = sqliteTable(
  "exchange_proposals",
  {
    id: text("id").primaryKey(),
    targetListingId: text("target_listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    proposerUserId: text("proposer_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    proposerOrganizationId: text("proposer_organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    targetOwnerUserId: text("target_owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    offeredVehicleId: text("offered_vehicle_id").references(() => vehicles.id, {
      onDelete: "set null"
    }),
    offeredListingId: text("offered_listing_id").references(() => listings.id, {
      onDelete: "set null"
    }),
    offeredSummary: text("offered_summary").notNull(),
    estimatedValueMinor: integer("estimated_value_minor"),
    cashDifferenceMinor: integer("cash_difference_minor"),
    currencyCode: text("currency_code").notNull().default("BRL"),
    isB2b: integer("is_b2b", { mode: "boolean" }).notNull().default(false),
    status: text("status").notNull().default("received"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_exchange_proposals_target").on(table.targetListingId),
    index("idx_exchange_proposals_proposer").on(table.proposerUserId),
    index("idx_exchange_proposals_owner").on(table.targetOwnerUserId)
  ]
);

export const dealerExchangeVisibility = sqliteTable(
  "dealer_exchange_visibility",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .unique()
      .references(() => listings.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    enabledForB2b: integer("enabled_for_b2b", { mode: "boolean" }).notNull().default(true),
    wholesaleNotes: text("wholesale_notes"),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [index("idx_dealer_b2b_org").on(table.organizationId)]
);

export const conversations = sqliteTable(
  "conversations",
  {
    id: text("id").primaryKey(),
    listingId: text("listing_id")
      .notNull()
      .references(() => listings.id, { onDelete: "cascade" }),
    buyerUserId: text("buyer_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sellerUserId: text("seller_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    subject: text("subject").notNull(),
    status: text("status").notNull().default("open"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_conversations_listing").on(table.listingId),
    index("idx_conversations_buyer").on(table.buyerUserId),
    index("idx_conversations_seller").on(table.sellerUserId)
  ]
);

export const conversationMembers = sqliteTable(
  "conversation_members",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    roleInConversation: text("role_in_conversation").notNull(),
    joinedAt: text("joined_at").notNull(),
    lastReadAt: text("last_read_at")
  },
  (table) => [
    uniqueIndex("uq_conversation_members_pair").on(table.conversationId, table.userId),
    index("idx_conversation_members_user").on(table.userId)
  ]
);

export const messages = sqliteTable(
  "messages",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    senderUserId: text("sender_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    attachmentUrl: text("attachment_url"),
    isFlaggedAbuse: integer("is_flagged_abuse", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_messages_conversation").on(table.conversationId, table.createdAt)]
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    isRead: integer("is_read", { mode: "boolean" }).notNull().default(false),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_notifications_user").on(table.userId, table.isRead, table.createdAt)
  ]
);

export const outboxEvents = sqliteTable(
  "outbox_events",
  {
    id: text("id").primaryKey(),
    channel: text("channel").notNull(),
    recipientUserId: text("recipient_user_id").references(() => user.id, { onDelete: "set null" }),
    payloadJson: text("payload_json").notNull(),
    status: text("status").notNull().default("sandbox_logged"),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_outbox_channel").on(table.channel, table.createdAt)]
);
