import { describe, expect, it } from "vitest";
import {
  assetPlateUpdateSchema,
  clamp01,
  clientPointToNormalized,
  computeRenderedImageRect,
  createTapPlateBBox,
  drawNormalizedBBox,
  moveNormalizedBBox,
  normalizedBBoxSchema,
  PLATE_MASK_MIN_H,
  PLATE_MASK_MIN_W,
  rankPlateCandidateScore,
  resizeNormalizedBBox,
  roundCoord,
  type NormalizedBBox
} from "../src/plate-mask";

describe("plate-mask geometry helpers", () => {
  it("computes rendered rect accurately for portrait, landscape, and square images", () => {
    // Portrait 9:16 inside 460x380 container -> height-bound with centered pillarbox
    const portrait = computeRenderedImageRect(460, 380, 900, 1600);
    expect(portrait.height).toBeCloseTo(380, 4);
    expect(portrait.width).toBeCloseTo(213.75, 4);
    expect(portrait.left).toBeCloseTo(123.125, 4);
    expect(portrait.top).toBeCloseTo(0, 4);

    // Landscape 16:9 inside 460x380 container -> width-bound with centered letterbox
    const landscape = computeRenderedImageRect(460, 380, 1600, 900);
    expect(landscape.width).toBeCloseTo(460, 4);
    expect(landscape.height).toBeCloseTo(258.75, 4);
    expect(landscape.left).toBeCloseTo(0, 4);
    expect(landscape.top).toBeCloseTo(60.625, 4);

    // Square 1:1 inside 400x400 container
    const square = computeRenderedImageRect(400, 400, 1000, 1000);
    expect(square).toEqual({ left: 0, top: 0, width: 400, height: 400 });
  });

  it("handles invalid dimensions safely in computeRenderedImageRect", () => {
    expect(computeRenderedImageRect(300, 200, 0, 100)).toEqual({
      left: 0,
      top: 0,
      width: 300,
      height: 200
    });
    expect(computeRenderedImageRect(-10, 200, 100, 100)).toEqual({
      left: 0,
      top: 0,
      width: 0,
      height: 200
    });
  });

  it("maps client points relative to rendered portrait image without compressing toward 0.5", () => {
    const portrait = computeRenderedImageRect(460, 380, 900, 1600);
    // Point at 75% across the actual portrait image (to the right of center)
    const clientX = portrait.left + portrait.width * 0.75;
    const clientY = portrait.top + portrait.height * 0.6;
    const mapped = clientPointToNormalized(clientX, clientY, portrait);
    expect(mapped).not.toBeNull();
    expect(mapped?.nx).toBeCloseTo(0.75, 4);
    expect(mapped?.ny).toBeCloseTo(0.6, 4);

    // Point inside left pillarbox clamps to 0
    const leftPad = clientPointToNormalized(10, 190, portrait);
    expect(leftPad?.nx).toBe(0);
    expect(leftPad?.ny).toBeCloseTo(0.5, 4);

    expect(clientPointToNormalized(10, 10, { left: 0, top: 0, width: 0, height: 100 })).toBeNull();
  });

  it("clamps and rounds coordinates correctly", () => {
    expect(clamp01(Number.NaN)).toBe(0);
    expect(clamp01(-0.5)).toBe(0);
    expect(clamp01(1.4)).toBe(1);
    expect(roundCoord(0.123456)).toBe(0.1235);
  });

  it("moves bbox while preserving dimensions and staying in [0,1]", () => {
    const initial: NormalizedBBox = [0.2, 0.3, 0.4, 0.4];
    expect(moveNormalizedBBox(initial, 0.1, 0.2)).toEqual([
      expect.closeTo(0.3, 5),
      expect.closeTo(0.5, 5),
      expect.closeTo(0.5, 5),
      expect.closeTo(0.6, 5)
    ]);
    // Clamp past bottom-right
    const clamped = moveNormalizedBBox(initial, 0.9, 0.9);
    expect(clamped[0]).toBeCloseTo(0.8, 5);
    expect(clamped[1]).toBeCloseTo(0.9, 5);
    expect(clamped[2]).toBeCloseTo(1, 5);
    expect(clamped[3]).toBeCloseTo(1, 5);
  });

  it("resizes all 4 corners and enforces minimum size and bounds", () => {
    const initial: NormalizedBBox = [0.3, 0.4, 0.6, 0.6];
    expect(resizeNormalizedBBox(initial, "nw", -0.1, -0.05)).toEqual([
      expect.closeTo(0.2, 5),
      expect.closeTo(0.35, 5),
      0.6,
      0.6
    ]);
    expect(resizeNormalizedBBox(initial, "ne", 0.5, -0.5)).toEqual([0.3, 0, 1, 0.6]);
    expect(resizeNormalizedBBox(initial, "sw", -0.5, 0.5)).toEqual([0, 0.4, 0.6, 1]);
    expect(resizeNormalizedBBox(initial, "se", 0.1, 0.1)).toEqual([
      0.3,
      0.4,
      expect.closeTo(0.7, 5),
      expect.closeTo(0.7, 5)
    ]);

    // Shrink past min size from nw corner
    const shrunk = resizeNormalizedBBox(initial, "nw", 0.5, 0.5);
    expect(shrunk[2] - shrunk[0]).toBeCloseTo(PLATE_MASK_MIN_W, 5);
    expect(shrunk[3] - shrunk[1]).toBeCloseTo(PLATE_MASK_MIN_H, 5);
  });

  it("draws and creates tap bboxes safely", () => {
    expect(drawNormalizedBBox(0.2, 0.2, 0.21, 0.21)).toBeNull();
    expect(drawNormalizedBBox(0.5, 0.6, 0.3, 0.5)).toEqual([0.3, 0.5, 0.5, 0.6]);

    const cornerTap = createTapPlateBBox(0.01, 0.99);
    expect(cornerTap[0]).toBe(0);
    expect(cornerTap[3]).toBe(1);
    expect(cornerTap[2] - cornerTap[0]).toBeCloseTo(0.16, 5);
    expect(cornerTap[3] - cornerTap[1]).toBeCloseTo(0.07, 5);
  });

  it("validates plate bbox schemas", () => {
    expect(normalizedBBoxSchema.safeParse([0.1, 0.2, 0.3, 0.4]).success).toBe(true);
    expect(normalizedBBoxSchema.safeParse([0.5, 0.2, 0.3, 0.4]).success).toBe(false);
    expect(normalizedBBoxSchema.safeParse([-0.1, 0.2, 0.3, 0.4]).success).toBe(false);
    expect(
      assetPlateUpdateSchema.safeParse({
        plateDetected: true,
        plateBbox: [0.2, 0.5, 0.4, 0.6]
      }).success
    ).toBe(true);
    expect(
      assetPlateUpdateSchema.safeParse({
        plateDetected: false,
        plateBbox: null
      }).success
    ).toBe(true);
  });

  it("prioritizes foreground primary vehicle plate over distant background car plate", () => {
    const foregroundPlate: NormalizedBBox = [0.42, 0.56, 0.64, 0.64];
    const backgroundPlate: NormalizedBBox = [0.05, 0.12, 0.11, 0.15];
    const fgRank = rankPlateCandidateScore(foregroundPlate, 0.72);
    const bgRank = rankPlateCandidateScore(backgroundPlate, 0.85);
    expect(fgRank).toBeGreaterThan(bgRank);
  });
});
