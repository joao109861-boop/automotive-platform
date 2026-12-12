import { describe, expect, it } from "vitest";
import { esPY, ptBR } from "../src/index";

function collectLeafKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const nextKey = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...collectLeafKeys(v as Record<string, unknown>, nextKey));
    } else {
      keys.push(nextKey);
    }
  }
  return keys.sort();
}

describe("@automotive-platform/translations parity", () => {
  it("keeps 100% key parity between pt-BR and es-PY", () => {
    const ptKeys = collectLeafKeys(ptBR);
    const esKeys = collectLeafKeys(esPY);
    expect(esKeys).toEqual(ptKeys);
    expect(ptKeys.length).toBeGreaterThan(40);
  });
});
