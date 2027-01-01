import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex
} from "drizzle-orm/sqlite-core";
import { user } from "./auth";
import { organizations } from "./identity";

/**
 * Vehicle Master (Etapa 04 — Plano 02 Seção 4):
 * - Hierarquia técnica: fabricante > marca > modelo > geração > ano-modelo > mercado > versão > configuração
 * - Proveniência por campo: specification_sources + specifications (available | unavailable)
 * - Unidade física permanente separada de configuração e anúncio: vehicles + vehicle_identifiers
 */

export const manufacturers = sqliteTable("manufacturers", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  countryCode: text("country_code").notNull(),
  createdAt: text("created_at").notNull()
});

export const makes = sqliteTable(
  "makes",
  {
    id: text("id").primaryKey(),
    manufacturerId: text("manufacturer_id")
      .notNull()
      .references(() => manufacturers.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_makes_manufacturer_id").on(table.manufacturerId)]
);

export const vehicleModels = sqliteTable(
  "vehicle_models",
  {
    id: text("id").primaryKey(),
    makeId: text("make_id")
      .notNull()
      .references(() => makes.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    bodyStyle: text("body_style").notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_vehicle_models_make_slug").on(table.makeId, table.slug),
    index("idx_vehicle_models_make_id").on(table.makeId)
  ]
);

export const generations = sqliteTable(
  "generations",
  {
    id: text("id").primaryKey(),
    modelId: text("model_id")
      .notNull()
      .references(() => vehicleModels.id, { onDelete: "restrict" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    startYear: integer("start_year").notNull(),
    endYear: integer("end_year"),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_generations_model_code").on(table.modelId, table.code),
    index("idx_generations_model_id").on(table.modelId)
  ]
);

export const markets = sqliteTable("markets", {
  code: text("code").primaryKey(),
  name: text("name").notNull(),
  defaultSteering: text("default_steering").notNull(),
  unitSystem: text("unit_system").notNull()
});

export const modelYears = sqliteTable(
  "model_years",
  {
    id: text("id").primaryKey(),
    generationId: text("generation_id")
      .notNull()
      .references(() => generations.id, { onDelete: "restrict" }),
    modelYear: integer("model_year").notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_model_years_gen_year").on(table.generationId, table.modelYear),
    index("idx_model_years_gen_id").on(table.generationId)
  ]
);

export const trims = sqliteTable(
  "trims",
  {
    id: text("id").primaryKey(),
    modelYearId: text("model_year_id")
      .notNull()
      .references(() => modelYears.id, { onDelete: "restrict" }),
    marketCode: text("market_code")
      .notNull()
      .references(() => markets.code, { onDelete: "restrict" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_trims_year_market_slug").on(table.modelYearId, table.marketCode, table.slug),
    index("idx_trims_market_code").on(table.marketCode)
  ]
);

export const engines = sqliteTable("engines", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  displacementCc: integer("displacement_cc"),
  cylinders: integer("cylinders"),
  aspiration: text("aspiration"),
  fuelType: text("fuel_type").notNull(),
  powerKwX10: integer("power_kw_x10"),
  powerHp: integer("power_hp"),
  torqueNm: integer("torque_nm"),
  createdAt: text("created_at").notNull()
});

export const transmissions = sqliteTable("transmissions", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  transmissionType: text("transmission_type").notNull(),
  gears: integer("gears"),
  drivetrain: text("drivetrain").notNull(),
  createdAt: text("created_at").notNull()
});

export const vehicleConfigurations = sqliteTable(
  "vehicle_configurations",
  {
    id: text("id").primaryKey(),
    trimId: text("trim_id")
      .notNull()
      .references(() => trims.id, { onDelete: "restrict" }),
    marketCode: text("market_code")
      .notNull()
      .references(() => markets.code, { onDelete: "restrict" }),
    engineId: text("engine_id")
      .notNull()
      .references(() => engines.id, { onDelete: "restrict" }),
    transmissionId: text("transmission_id")
      .notNull()
      .references(() => transmissions.id, { onDelete: "restrict" }),
    bodyStyle: text("body_style").notNull(),
    steeringDefault: text("steering_default").notNull(),
    urbanConsumptionKmlX10: integer("urban_consumption_kml_x10"),
    highwayConsumptionKmlX10: integer("highway_consumption_kml_x10"),
    rangeKm: integer("range_km"),
    lengthMm: integer("length_mm"),
    widthMm: integer("width_mm"),
    heightMm: integer("height_mm"),
    wheelbaseMm: integer("wheelbase_mm"),
    curbWeightKg: integer("curb_weight_kg"),
    payloadKg: integer("payload_kg"),
    towingCapacityKg: integer("towing_capacity_kg"),
    equipmentJson: text("equipment_json").notNull().default("[]"),
    safetyJson: text("safety_json").notNull().default("[]"),
    optionsJson: text("options_json").notNull().default("[]"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_vehicle_configurations_market").on(table.marketCode),
    index("idx_vehicle_configurations_trim").on(table.trimId)
  ]
);

export const specificationSources = sqliteTable("specification_sources", {
  id: text("id").primaryKey(),
  sourceKey: text("source_key").notNull().unique(),
  name: text("name").notNull(),
  sourceType: text("source_type").notNull(),
  licenseStatus: text("license_status").notNull(),
  sourceUrl: text("source_url"),
  versionTag: text("version_tag").notNull(),
  ingestedAt: text("ingested_at").notNull()
});

export const specifications = sqliteTable(
  "specifications",
  {
    id: text("id").primaryKey(),
    configurationId: text("configuration_id")
      .notNull()
      .references(() => vehicleConfigurations.id, { onDelete: "cascade" }),
    fieldKey: text("field_key").notNull(),
    valueRaw: text("value_raw"),
    rawUnit: text("raw_unit"),
    valueNormalized: text("value_normalized"),
    normalizedUnit: text("normalized_unit"),
    availability: text("availability").notNull(),
    sourceId: text("source_id")
      .notNull()
      .references(() => specificationSources.id, { onDelete: "restrict" }),
    confidence: text("confidence").notNull(),
    evidenceRef: text("evidence_ref").notNull(),
    observedAt: text("observed_at").notNull(),
    isEditorialOverride: integer("is_editorial_override", { mode: "boolean" })
      .notNull()
      .default(false),
    reviewedByUserId: text("reviewed_by_user_id").references(() => user.id, {
      onDelete: "set null"
    })
  },
  (table) => [
    uniqueIndex("uq_specifications_config_field_source").on(
      table.configurationId,
      table.fieldKey,
      table.sourceId
    ),
    index("idx_specifications_config_id").on(table.configurationId)
  ]
);

export const vehicles = sqliteTable(
  "vehicles",
  {
    id: text("id").primaryKey(),
    configurationId: text("configuration_id").references(() => vehicleConfigurations.id, {
      onDelete: "set null"
    }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    organizationId: text("organization_id").references(() => organizations.id, {
      onDelete: "set null"
    }),
    manufactureYear: integer("manufacture_year").notNull(),
    modelYear: integer("model_year").notNull(),
    originMarketCode: text("origin_market_code")
      .notNull()
      .references(() => markets.code, { onDelete: "restrict" }),
    saleCountryCode: text("sale_country_code").notNull(),
    steeringPosition: text("steering_position").notNull(),
    steeringConversionStatus: text("steering_conversion_status").notNull(),
    exteriorColor: text("exterior_color"),
    interiorColor: text("interior_color"),
    currentOdometerKm: integer("current_odometer_km"),
    odometerUnit: text("odometer_unit").notNull().default("km"),
    mergedIntoVehicleId: text("merged_into_vehicle_id"),
    status: text("status").notNull().default("registered"),
    createdAt: text("created_at").notNull(),
    updatedAt: text("updated_at").notNull()
  },
  (table) => [
    index("idx_vehicles_owner_user").on(table.ownerUserId),
    index("idx_vehicles_organization").on(table.organizationId),
    index("idx_vehicles_status").on(table.status)
  ]
);

export const vehicleIdentifiers = sqliteTable(
  "vehicle_identifiers",
  {
    id: text("id").primaryKey(),
    vehicleId: text("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    identifierType: text("identifier_type").notNull(),
    normalizedHash: text("normalized_hash").notNull(),
    hmacDigest: text("hmac_digest"),
    hmacKeyVersion: integer("hmac_key_version").notNull().default(1),
    marketCode: text("market_code"),
    maskedValue: text("masked_value").notNull(),
    isIsoStandard: integer("is_iso_standard", { mode: "boolean" }).notNull(),
    validationStatus: text("validation_status").notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [
    uniqueIndex("uq_vehicle_identifiers_type_hash").on(table.identifierType, table.normalizedHash),
    index("idx_vehicle_identifiers_vehicle_id").on(table.vehicleId),
    index("idx_vehicle_identifiers_hmac").on(table.identifierType, table.hmacDigest)
  ]
);
