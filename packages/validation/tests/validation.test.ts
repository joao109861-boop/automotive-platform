import { describe, expect, it } from "vitest";
import {
  countryCodeSchema,
  currencyCodeSchema,
  foundationBatchInputSchema,
  monetaryAmountSchema
} from "../src/index";

describe("validation schemas", () => {
  it("accepts valid BR and PY countries and BRL/PYG/USD currencies", () => {
    expect(countryCodeSchema.parse("BR")).toBe("BR");
    expect(countryCodeSchema.parse("PY")).toBe("PY");
    expect(currencyCodeSchema.parse("BRL")).toBe("BRL");
    expect(currencyCodeSchema.parse("PYG")).toBe("PYG");
    expect(currencyCodeSchema.parse("USD")).toBe("USD");
  });

  it("rejects fractional monetary minor units", () => {
    const result = monetaryAmountSchema.safeParse({
      amountMinor: 125.5,
      currencyCode: "BRL"
    });
    expect(result.success).toBe(false);
  });

  it("validates foundation probe batch input", () => {
    const parsed = foundationBatchInputSchema.parse({
      label: "Etapa 01 Smoke Probe",
      countryCode: "PY"
    });
    expect(parsed.label).toBe("Etapa 01 Smoke Probe");
    expect(parsed.countryCode).toBe("PY");
  });
});
