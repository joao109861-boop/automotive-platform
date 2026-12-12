import { describe, expect, it } from "vitest";
import { formatMileageKm, formatMinorCurrency } from "../src/lib/format";

describe("@automotive-platform/web formatting helpers", () => {
  it("formats BRL, PYG, and USD from integer minor units", () => {
    const brl = formatMinorCurrency(14890000, "BRL", "pt-BR");
    const pyg = formatMinorCurrency(185000000, "PYG", "es-PY");
    const usd = formatMinorCurrency(3250000, "USD", "es-PY");

    expect(brl).toContain("148.900");
    expect(pyg).toContain("185.000.000");
    expect(usd).toContain("32.500");
  });

  it("formats mileage consistently", () => {
    expect(formatMileageKm(42500, "pt-BR")).toBe("42.500 km");
  });
});
