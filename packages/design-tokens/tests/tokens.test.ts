import { describe, expect, it } from "vitest";
import {
  colors,
  contrastRatio,
  meetsWcagAA,
  pickAccessibleForeground
} from "../src/index";

describe("@automotive-platform/design-tokens WCAG compliance", () => {
  it("satisfies WCAG AA (>= 4.5:1) for all primary and secondary text surfaces", () => {
    expect(meetsWcagAA(colors.textPrimary, colors.background)).toBe(true);
    expect(meetsWcagAA(colors.textPrimary, colors.navigation)).toBe(true);
    expect(meetsWcagAA(colors.textPrimary, colors.card)).toBe(true);
    expect(meetsWcagAA(colors.textSecondary, colors.background)).toBe(true);
    expect(meetsWcagAA(colors.textSecondary, colors.navigation)).toBe(true);
    expect(meetsWcagAA(colors.textSecondary, colors.card)).toBe(true);
    expect(meetsWcagAA(colors.actionHover, colors.background)).toBe(true);
  });

  it("enforces dark #121416 foreground on #FF6B00 action buttons for WCAG AA", () => {
    const ratio = contrastRatio(colors.actionForeground, colors.action);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    expect(meetsWcagAA(colors.actionForeground, colors.action)).toBe(true);
    expect(pickAccessibleForeground(colors.action)).toBe("#121416");
  });

  it("chooses accessible light or dark foreground for customizable dealer colors", () => {
    expect(pickAccessibleForeground("#1D4ED8")).toBe("#F4F5F7");
    expect(pickAccessibleForeground("#F59E0B")).toBe("#121416");
    expect(pickAccessibleForeground("#FF6B00")).toBe("#121416");
  });
});
