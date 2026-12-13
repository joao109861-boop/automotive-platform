import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { subscriptions } from "./commercial";
import { branches, organizations } from "./identity";
import { listings } from "./marketplace";
import { vehicles } from "./vehicle-master";

/**
 * Schema aditivo do Marco 4 (Etapas 9 a 13):
 * - B2B entre profissionais verificados (`b2b_offers`)
 * - Preferências, agendamentos e execuções do Radar Diário IA (`opportunity_preferences`, `scheduled_jobs`, `job_runs`, `opportunity_results`)
 * - Reputação e Trust Score independente de planos/documentos empresariais (`seller_reviews`, `trust_scores`)
 * - Agentes de IA consultivos e auditoria de cotas (`ai_agents`, `ai_agent_assignments`, `ai_recommendations`, `ai_execution_logs`)
 */

export const b2bOffers = sqliteTable(
  "b2b_offers",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade"
    }),
    branchId: text("branch_id").references(() => branches.id, { onDelete: "set null" }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    listingId: text("listing_id").references(() => listings.id, { onDelete: "set null" }),
    visibility: text("visibility").notNull().default("network_verified"),
    b2bPriceMinor: integer("b2b_price_minor").notNull(),
    currencyCode: text("currency_code").notNull().default("BRL"),
    conditionNotes: text("condition_notes"),
    status: text("status").notNull().default("active"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_b2b_offers_visibility_status").on(table.visibility, table.status),
    index("idx_b2b_offers_org_status").on(table.organizationId, table.status),
    index("idx_b2b_offers_owner").on(table.ownerUserId, table.status),
    index("idx_b2b_offers_vehicle").on(table.vehicleId)
  ]
);

export const opportunityPreferences = sqliteTable(
  "opportunity_preferences",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade"
    }),
    isEnabled: integer("is_enabled", { mode: "boolean" }).notNull().default(true),
    targetCountriesJson: text("target_countries_json").notNull().default('["BR","PY"]'),
    targetMakesJson: text("target_makes_json").notNull().default("[]"),
    targetModelsJson: text("target_models_json").notNull().default("[]"),
    maxPriceMinor: integer("max_price_minor"),
    currencyCode: text("currency_code").notNull().default("BRL"),
    minEstimatedMarginPct: real("min_estimated_margin_pct").notNull().default(10.0),
    preferredFuelTypesJson: text("preferred_fuel_types_json").notNull().default("[]"),
    preferredTransmissionsJson: text("preferred_transmissions_json").notNull().default("[]"),
    minYear: integer("min_year"),
    maxYear: integer("max_year"),
    timezone: text("timezone").notNull().default("America/Sao_Paulo"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_opportunity_preferences_user").on(table.userId),
    index("idx_opportunity_preferences_org").on(table.organizationId)
  ]
);

export const scheduledJobs = sqliteTable(
  "scheduled_jobs",
  {
    id: text("id").primaryKey(),
    jobType: text("job_type").notNull(),
    beneficiaryUserId: text("beneficiary_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade"
    }),
    subscriptionId: text("subscription_id").references(() => subscriptions.id, {
      onDelete: "set null"
    }),
    status: text("status").notNull().default("active"),
    cronExpression: text("cron_expression").notNull().default("0 7 * * *"),
    timezone: text("timezone").notNull().default("America/Sao_Paulo"),
    nextRunAt: text("next_run_at"),
    lastRunAt: text("last_run_at"),
    lastSuccessAt: text("last_success_at"),
    pauseReason: text("pause_reason"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_scheduled_jobs_type_user").on(table.jobType, table.beneficiaryUserId),
    index("idx_scheduled_jobs_status_next").on(table.status, table.nextRunAt)
  ]
);

export const jobRuns = sqliteTable(
  "job_runs",
  {
    id: text("id").primaryKey(),
    scheduledJobId: text("scheduled_job_id").references(() => scheduledJobs.id, {
      onDelete: "set null"
    }),
    jobType: text("job_type").notNull(),
    beneficiaryUserId: text("beneficiary_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    localDateKey: text("local_date_key").notNull(),
    status: text("status").notNull(),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    errorMessage: text("error_message"),
    startedAt: text("started_at"),
    finishedAt: text("finished_at"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_job_runs_type_user_date").on(
      table.jobType,
      table.beneficiaryUserId,
      table.localDateKey
    ),
    index("idx_job_runs_user_date").on(table.beneficiaryUserId, table.localDateKey)
  ]
);

export const opportunityResults = sqliteTable(
  "opportunity_results",
  {
    id: text("id").primaryKey(),
    jobRunId: text("job_run_id").references(() => jobRuns.id, { onDelete: "set null" }),
    beneficiaryUserId: text("beneficiary_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade"
    }),
    localDateKey: text("local_date_key").notNull(),
    vehicleId: text("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    listingId: text("listing_id").references(() => listings.id, { onDelete: "set null" }),
    b2bOfferId: text("b2b_offer_id").references(() => b2bOffers.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    sanitizedSummary: text("sanitized_summary").notNull(),
    marketAvgPriceMinor: integer("market_avg_price_minor"),
    offerPriceMinor: integer("offer_price_minor").notNull(),
    estimatedProfitMinor: integer("estimated_profit_minor").notNull(),
    estimatedMarginPct: real("estimated_margin_pct").notNull(),
    currencyCode: text("currency_code").notNull().default("BRL"),
    ipdScore: real("ipd_score"),
    confidenceScore: real("confidence_score").notNull().default(0.7),
    status: text("status").notNull().default("new"),
    requiresHumanApproval: integer("requires_human_approval", { mode: "boolean" })
      .notNull()
      .default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_opportunity_results_user_date").on(table.beneficiaryUserId, table.localDateKey),
    index("idx_opportunity_results_user_status").on(table.beneficiaryUserId, table.status),
    index("idx_opportunity_results_org").on(table.organizationId)
  ]
);

export const sellerReviews = sqliteTable(
  "seller_reviews",
  {
    id: text("id").primaryKey(),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    reviewerUserId: text("reviewer_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    listingId: text("listing_id").references(() => listings.id, { onDelete: "set null" }),
    rating: integer("rating").notNull(),
    comment: text("comment").notNull(),
    status: text("status").notNull().default("published"),
    moderationReason: text("moderation_reason"),
    moderatedByUserId: text("moderated_by_user_id").references(() => user.id, {
      onDelete: "set null"
    }),
    moderatedAt: text("moderated_at"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_seller_reviews_subject_status").on(table.subjectType, table.subjectId, table.status),
    index("idx_seller_reviews_reviewer").on(table.reviewerUserId)
  ]
);

export const trustScores = sqliteTable(
  "trust_scores",
  {
    id: text("id").primaryKey(),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    score: real("score").notNull().default(50.0),
    identityVerifiedComponent: real("identity_verified_component").notNull().default(0.0),
    physicalBranchComponent: real("physical_branch_component").notNull().default(0.0),
    reviewAverageComponent: real("review_average_component").notNull().default(0.0),
    reviewCount: integer("review_count").notNull().default(0),
    responseHistoryComponent: real("response_history_component").notNull().default(0.0),
    breakdownJson: text("breakdown_json").notNull().default("{}"),
    computedAt: text("computed_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [uniqueIndex("uq_trust_scores_subject").on(table.subjectType, table.subjectId)]
);

export const aiAgents = sqliteTable(
  "ai_agents",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    category: text("category").notNull(),
    minTier: text("min_tier").notNull().default("pro"),
    isEnabled: integer("is_enabled", { mode: "boolean" }).notNull().default(true),
    defaultPromptTemplate: text("default_prompt_template").notNull(),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [uniqueIndex("uq_ai_agents_code").on(table.code)]
);

export const aiAgentAssignments = sqliteTable(
  "ai_agent_assignments",
  {
    id: text("id").primaryKey(),
    agentId: text("agent_id")
      .notNull()
      .references(() => aiAgents.id, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade"
    }),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    assignedAt: text("assigned_at").notNull()
  },
  (table) => [
    index("idx_ai_agent_assignments_agent").on(table.agentId, table.isActive),
    index("idx_ai_agent_assignments_user").on(table.userId),
    index("idx_ai_agent_assignments_org").on(table.organizationId)
  ]
);

export const aiRecommendations = sqliteTable(
  "ai_recommendations",
  {
    id: text("id").primaryKey(),
    agentId: text("agent_id")
      .notNull()
      .references(() => aiAgents.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade"
    }),
    subjectType: text("subject_type").notNull(),
    subjectId: text("subject_id").notNull(),
    recommendationTitle: text("recommendation_title").notNull(),
    recommendationBody: text("recommendation_body").notNull(),
    requiresHumanApproval: integer("requires_human_approval", { mode: "boolean" })
      .notNull()
      .default(true),
    status: text("status").notNull().default("pending_review"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_ai_recommendations_user_status").on(table.userId, table.status),
    index("idx_ai_recommendations_org").on(table.organizationId)
  ]
);

export const aiExecutionLogs = sqliteTable(
  "ai_execution_logs",
  {
    id: text("id").primaryKey(),
    agentId: text("agent_id")
      .notNull()
      .references(() => aiAgents.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "cascade"
    }),
    dateKey: text("date_key").notNull(),
    inputSanitized: text("input_sanitized").notNull(),
    outputSummary: text("output_summary").notNull(),
    quotaUsedAfter: integer("quota_used_after").notNull().default(1),
    quotaLimit: integer("quota_limit").notNull().default(5),
    requiresHumanApproval: integer("requires_human_approval", { mode: "boolean" })
      .notNull()
      .default(true),
    status: text("status").notNull().default("completed"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_ai_execution_logs_user_date").on(table.userId, table.dateKey),
    index("idx_ai_execution_logs_agent").on(table.agentId)
  ]
);
