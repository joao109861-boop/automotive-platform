import { z } from "zod";

export const countryCodeSchema = z.enum(["BR", "PY"]);
export const currencyCodeSchema = z.enum(["BRL", "PYG", "USD"]);
export const supportedLocaleSchema = z.enum(["pt-BR", "es-PY"]);

export const profileTypeSchema = z.enum([
  "buyer",
  "private_seller",
  "independent_pro",
  "dealer",
  "workshop",
  "parts_supplier",
  "insurance_broker",
  "admin"
]);

export const selfActivatableProfileTypeSchema = z.enum([
  "buyer",
  "private_seller",
  "independent_pro",
  "dealer",
  "workshop",
  "parts_supplier",
  "insurance_broker"
]);

export const organizationTypeSchema = z.enum([
  "dealer",
  "workshop",
  "parts_supplier",
  "insurance_broker"
]);

export const progressiveRegisterSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  countryCode: countryCodeSchema.default("BR"),
  preferredLocale: supportedLocaleSchema.default("pt-BR"),
  acceptTerms: z.literal(true)
});

export const organizationCreateSchema = z.object({
  orgType: organizationTypeSchema,
  name: z.string().trim().min(2).max(120),
  countryCode: countryCodeSchema,
  legalName: z.string().trim().min(2).max(180).optional(),
  taxId: z.string().trim().min(4).max(32).optional(),
  commercialAddress: z.string().trim().min(5).max(240).optional(),
  responsibleName: z.string().trim().min(2).max(120).optional()
});

export const branchCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  countryCode: countryCodeSchema,
  city: z.string().trim().min(2).max(100),
  commercialAddress: z.string().trim().min(5).max(240).optional(),
  isHeadquarters: z.boolean().default(false)
});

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
