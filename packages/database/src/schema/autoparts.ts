import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { organizations } from "./identity";
import { vehicleConfigurations, vehicles } from "./vehicle-master";

/**
 * Schema da Etapa 09 — AutoParts Connect (F1):
 * catálogo opcional, referências OEM/equivalentes, compatibilidade com confiança explícita,
 * busca sem geração automática de lead, distribuição justa e igualitária a TODOS os
 * fornecedores elegíveis da região (inclusive sem catálogo), orçamentos sem estoque e sem
 * avaliações/estrelas públicas de autopeças.
 */

export const partsCategories = sqliteTable("parts_categories", {
  code: text("code").primaryKey(),
  namePt: text("name_pt").notNull(),
  nameEs: text("name_es").notNull()
});

export const partsSuppliers = sqliteTable(
  "parts_suppliers",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .unique()
      .references(() => organizations.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    countryCode: text("country_code").notNull(),
    city: text("city").notNull(),
    regionLabel: text("region_label").notNull(),
    deliveryModesJson: text("delivery_modes_json").notNull(),
    modularSubscriptionStatus: text("modular_subscription_status")
      .notNull()
      .default("active_sandbox"),
    hasOptionalCatalog: integer("has_optional_catalog", { mode: "boolean" })
      .notNull()
      .default(false),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [index("idx_parts_suppliers_country_city").on(table.countryCode, table.city)]
);

export const supplierLocations = sqliteTable(
  "supplier_locations",
  {
    id: text("id").primaryKey(),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => partsSuppliers.id, { onDelete: "cascade" }),
    countryCode: text("country_code").notNull(),
    city: text("city").notNull(),
    regionLabel: text("region_label").notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_supplier_locations_sup").on(table.supplierId)]
);

export const supplierSpecializations = sqliteTable(
  "supplier_specializations",
  {
    id: text("id").primaryKey(),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => partsSuppliers.id, { onDelete: "cascade" }),
    makeName: text("make_name"),
    modelName: text("model_name"),
    categoryCode: text("category_code")
      .notNull()
      .references(() => partsCategories.code, { onDelete: "restrict" }),
    partType: text("part_type").notNull().default("all"),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_supplier_specs_sup").on(table.supplierId)]
);

export const partsCatalog = sqliteTable(
  "parts_catalog",
  {
    id: text("id").primaryKey(),
    categoryCode: text("category_code")
      .notNull()
      .references(() => partsCategories.code, { onDelete: "restrict" }),
    canonicalName: text("canonical_name").notNull(),
    oemCode: text("oem_code").notNull(),
    equivalentCodesJson: text("equivalent_codes_json").notNull().default("[]"),
    referencePriceMinMinor: integer("reference_price_min_minor"),
    referencePriceMaxMinor: integer("reference_price_max_minor"),
    currencyCode: text("currency_code").notNull().default("BRL"),
    isAuthorizedFixture: integer("is_authorized_fixture", { mode: "boolean" })
      .notNull()
      .default(true),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    index("idx_parts_catalog_cat").on(table.categoryCode),
    index("idx_parts_catalog_oem").on(table.oemCode)
  ]
);

export const partsOemReferences = sqliteTable(
  "parts_oem_references",
  {
    id: text("id").primaryKey(),
    partCatalogId: text("part_catalog_id")
      .notNull()
      .references(() => partsCatalog.id, { onDelete: "cascade" }),
    codeValue: text("code_value").notNull(),
    codeType: text("code_type").notNull().default("oem"),
    manufacturerBrand: text("manufacturer_brand").notNull()
  },
  (table) => [index("idx_parts_oem_ref_code").on(table.codeValue)]
);

export const partsVehicleCompatibility = sqliteTable(
  "parts_vehicle_compatibility",
  {
    id: text("id").primaryKey(),
    partCatalogId: text("part_catalog_id")
      .notNull()
      .references(() => partsCatalog.id, { onDelete: "cascade" }),
    configurationId: text("configuration_id").references(() => vehicleConfigurations.id, {
      onDelete: "set null"
    }),
    makeName: text("make_name").notNull(),
    modelName: text("model_name").notNull(),
    yearFrom: integer("year_from"),
    yearTo: integer("year_to"),
    compatibilityConfidence: text("compatibility_confidence").notNull().default("probable_verify_vin"),
    notes: text("notes")
  },
  (table) => [index("idx_parts_compat_part").on(table.partCatalogId, table.configurationId)]
);

export const supplierProducts = sqliteTable(
  "supplier_products",
  {
    id: text("id").primaryKey(),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => partsSuppliers.id, { onDelete: "cascade" }),
    categoryCode: text("category_code")
      .notNull()
      .references(() => partsCategories.code, { onDelete: "restrict" }),
    partCatalogId: text("part_catalog_id").references(() => partsCatalog.id, {
      onDelete: "set null"
    }),
    title: text("title").notNull(),
    manufacturerBrand: text("manufacturer_brand").notNull(),
    oemCode: text("oem_code"),
    equivalentCodesJson: text("equivalent_codes_json").notNull().default("[]"),
    applicationSummary: text("application_summary").notNull(),
    condition: text("condition").notNull().default("new_oem"),
    optionalPriceMinor: integer("optional_price_minor"),
    currencyCode: text("currency_code").notNull().default("BRL"),
    warrantyDays: integer("warranty_days").notNull().default(90),
    description: text("description"),
    isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_supplier_products_sup").on(table.supplierId, table.categoryCode)]
);

export const partsSearchEvents = sqliteTable(
  "parts_search_events",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    inputMode: text("input_mode").notNull().default("text"),
    rawQuery: text("raw_query").notNull(),
    extractedOemCode: text("extracted_oem_code"),
    configurationId: text("configuration_id").references(() => vehicleConfigurations.id, {
      onDelete: "set null"
    }),
    resultCount: integer("result_count").notNull().default(0),
    paidCallBlocked: integer("paid_call_blocked", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_parts_search_events_user").on(table.userId, table.createdAt)]
);

export const partsRequests = sqliteTable(
  "parts_requests",
  {
    id: text("id").primaryKey(),
    requesterUserId: text("requester_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    vehicleId: text("vehicle_id").references(() => vehicles.id, { onDelete: "set null" }),
    configurationId: text("configuration_id").references(() => vehicleConfigurations.id, {
      onDelete: "set null"
    }),
    categoryCode: text("category_code")
      .notNull()
      .references(() => partsCategories.code, { onDelete: "restrict" }),
    partQuery: text("part_query").notNull(),
    oemCode: text("oem_code"),
    vehicleSummary: text("vehicle_summary").notNull(),
    countryCode: text("country_code").notNull(),
    city: text("city").notNull(),
    preferredPartType: text("preferred_part_type").notNull().default("any"),
    compatibilityStatus: text("compatibility_status").notNull().default("probable_verify_vin"),
    authorizedDistribution: integer("authorized_distribution", { mode: "boolean" })
      .notNull()
      .default(true),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    status: text("status").notNull().default("open"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_parts_requests_requester").on(table.requesterUserId),
    index("idx_parts_requests_geo").on(table.countryCode, table.city)
  ]
);

export const partsLeads = sqliteTable(
  "parts_leads",
  {
    id: text("id").primaryKey(),
    partsRequestId: text("parts_request_id")
      .notNull()
      .references(() => partsRequests.id, { onDelete: "cascade" }),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => partsSuppliers.id, { onDelete: "cascade" }),
    deliveryStatus: text("delivery_status").notNull().default("delivered"),
    deliveredAt: text("delivered_at").notNull(),
    viewedAt: text("viewed_at")
  },
  (table) => [
    uniqueIndex("uq_parts_lead_request_supplier").on(table.partsRequestId, table.supplierId),
    index("idx_parts_leads_supplier").on(table.supplierId, table.deliveryStatus)
  ]
);

export const partsQuotes = sqliteTable(
  "parts_quotes",
  {
    id: text("id").primaryKey(),
    partsLeadId: text("parts_lead_id")
      .notNull()
      .references(() => partsLeads.id, { onDelete: "cascade" }),
    partsRequestId: text("parts_request_id")
      .notNull()
      .references(() => partsRequests.id, { onDelete: "cascade" }),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => partsSuppliers.id, { onDelete: "cascade" }),
    responderUserId: text("responder_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    totalPriceMinor: integer("total_price_minor").notNull(),
    currencyCode: text("currency_code").notNull().default("BRL"),
    manufacturerBrand: text("manufacturer_brand").notNull(),
    condition: text("condition").notNull().default("new_oem"),
    oemCodeConfirmed: text("oem_code_confirmed"),
    deliveryDays: integer("delivery_days").notNull().default(2),
    warrantyDays: integer("warranty_days").notNull().default(90),
    availabilityConfirmedInQuote: integer("availability_confirmed_in_quote", { mode: "boolean" })
      .notNull()
      .default(true),
    notes: text("notes"),
    status: text("status").notNull().default("submitted"),
    paymentNotice: text("payment_notice")
      .notNull()
      .default("Pagamento externo direto ao fornecedor; sem custódia da plataforma."),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_parts_quote_request_supplier").on(table.partsRequestId, table.supplierId),
    index("idx_parts_quotes_req").on(table.partsRequestId)
  ]
);

export const partsQuoteItems = sqliteTable(
  "parts_quote_items",
  {
    id: text("id").primaryKey(),
    partsQuoteId: text("parts_quote_id")
      .notNull()
      .references(() => partsQuotes.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    oemCode: text("oem_code"),
    quantity: integer("quantity").notNull().default(1),
    unitPriceMinor: integer("unit_price_minor").notNull(),
    currencyCode: text("currency_code").notNull().default("BRL")
  },
  (table) => [index("idx_parts_quote_items_quote").on(table.partsQuoteId)]
);

export const partsSalesReports = sqliteTable(
  "parts_sales_reports",
  {
    id: text("id").primaryKey(),
    partsRequestId: text("parts_request_id")
      .notNull()
      .references(() => partsRequests.id, { onDelete: "cascade" }),
    partsQuoteId: text("parts_quote_id").references(() => partsQuotes.id, {
      onDelete: "set null"
    }),
    supplierId: text("supplier_id")
      .notNull()
      .references(() => partsSuppliers.id, { onDelete: "cascade" }),
    reportedByUserId: text("reported_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    declaredAmountMinor: integer("declared_amount_minor"),
    currencyCode: text("currency_code").notNull().default("BRL"),
    evidenceStatus: text("evidence_status").notNull().default("declared_by_partner"),
    notes: text("notes"),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_parts_sales_reports_sup").on(table.supplierId)]
);
