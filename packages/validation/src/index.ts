import { z } from "zod";

export const countryCodeSchema = z.enum(["BR", "PY"]);
export const currencyCodeSchema = z.enum(["BRL", "PYG", "USD"]);
export const supportedLocaleSchema = z.enum(["pt-BR", "es-PY"]);

export const monetaryAmountSchema = z.object({
  amountMinor: z.number().int().nonnegative(),
  currencyCode: currencyCodeSchema,
  fxRateMicros: z.number().int().positive().nullable().optional(),
  fxQuotedAt: z.string().datetime({ offset: true }).nullable().optional()
});

export const foundationBatchInputSchema = z.object({
  label: z.string().trim().min(2).max(120),
  countryCode: countryCodeSchema
});

export const foundationRecordInputSchema = z.object({
  batchId: z.string().uuid(),
  amountMinor: z.number().int().nonnegative(),
  currencyCode: currencyCodeSchema,
  fxRateMicros: z.number().int().positive().nullable().optional(),
  fxQuotedAt: z.string().datetime({ offset: true }).nullable().optional(),
  sourceWriter: z.string().trim().min(2).max(40)
});
