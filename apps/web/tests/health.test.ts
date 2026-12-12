import { describe, expect, it } from "vitest";
import { normalizeLocale } from "../src/i18n/request";

describe("@automotive-platform/web locale helper", () => {
  it("defaults to pt-BR and accepts es-PY", () => {
    expect(normalizeLocale(undefined)).toBe("pt-BR");
    expect(normalizeLocale("en-US")).toBe("pt-BR");
    expect(normalizeLocale("es-PY")).toBe("es-PY");
  });
});
