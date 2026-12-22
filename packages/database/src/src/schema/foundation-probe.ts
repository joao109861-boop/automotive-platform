import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Tabelas da Prova Técnica Obrigatória da Etapa 01 (Plano 02 Seção 3):
 * - DDL gerenciada exclusivamente via Drizzle Kit.
 * - Escrita parametrizada via FastAPI (Python) e leitura via SDK TypeScript.
 * - Validação de FK, timestamps UTC, moeda ISO original e valor inteiro em unidade mínima.
 */
export const foundationProbeBatches = sqliteTable(
  "foundation_probe_batches",
  {
    id: text("id").primaryKey(),
    label: text("label").notNull(),
    countryCode: text("country_code").notNull(),
    createdAt: text("created_at").notNull()
  },
  (table) => [index("idx_foundation_probe_batches_country").on(table.countryCode)]
);

export const foundationProbeRecords = sqliteTable(
  "foundation_probe_records",
  {
    id: text("id").primaryKey(),
    batchId: text("batch_id")
      .notNull()
      .references(() => foundationProbeBatches.id, { onDelete: "restrict" }),
    amountMinor: integer("amount_minor").notNull(),
    currencyCode: text("currency_code").notNull(),
    fxRateMicros: integer("fx_rate_micros"),
    fxQuotedAt: text("fx_quoted_at"),
    recordedAt: text("recorded_at").notNull(),
    sourceWriter: text("source_writer").notNull()
  },
  (table) => [
    index("idx_foundation_probe_records_batch_id").on(table.batchId),
    index("idx_foundation_probe_records_currency").on(table.currencyCode)
  ]
);
