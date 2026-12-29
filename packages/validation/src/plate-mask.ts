import type { NormalizedBBox, PlateMaskResizeCorner } from "@automotive-platform/types";
import { z } from "zod";

export type { NormalizedBBox, PlateMaskResizeCorner };

export const PLATE_MASK_MIN_W = 0.04;
export const PLATE_MASK_MIN_H = 0.03;
export const DEFAULT_MANUAL_PLATE_BBOX: NormalizedBBox = [0.32, 0.56, 0.56, 0.66];

export interface ImageRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const normalizedBBoxSchema = z
  .tuple([
    z.number().min(0).max(1),
    z.number().min(0).max(1),
    z.number().min(0).max(1),
    z.number().min(0).max(1)
  ])
  .refine(([x1, y1, x2, y2]) => x2 > x1 && y2 > y1, {
    message: "plateBbox must have positive width and height"
  });

export const assetPlateUpdateSchema = z.object({
  plateDetected: z.boolean(),
  plateBbox: normalizedBBoxSchema.nullable().optional()
});

export function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function roundCoord(value: number): number {
  return Number(clamp01(value).toFixed(4));
}

/**
 * Calcula o retângulo exato onde a imagem real é renderizada dentro de um container
 * com ajuste proporcional (contain), evitando desvios por faixas pretas laterais ou verticais.
 */
export function computeRenderedImageRect(
  containerWidth: number,
  containerHeight: number,
  naturalWidth: number,
  naturalHeight: number
): ImageRect {
  if (
    containerWidth <= 0 ||
    containerHeight <= 0 ||
    naturalWidth <= 0 ||
    naturalHeight <= 0
  ) {
    return {
      left: 0,
      top: 0,
      width: Math.max(0, containerWidth),
      height: Math.max(0, containerHeight)
    };
  }
  const scale = Math.min(containerWidth / naturalWidth, containerHeight / naturalHeight);
  const width = naturalWidth * scale;
  const height = naturalHeight * scale;
  return {
    left: (containerWidth - width) / 2,
    top: (containerHeight - height) / 2,
    width,
    height
  };
}

export function clientPointToNormalized(
  clientX: number,
  clientY: number,
  imageRect: ImageRect
): { nx: number; ny: number } | null {
  if (imageRect.width <= 0 || imageRect.height <= 0) {
    return null;
  }
  return {
    nx: clamp01((clientX - imageRect.left) / imageRect.width),
    ny: clamp01((clientY - imageRect.top) / imageRect.height)
  };
}

export function createTapPlateBBox(
  nx: number,
  ny: number,
  halfW = 0.08,
  halfH = 0.035
): NormalizedBBox {
  const safeHalfW = Math.max(PLATE_MASK_MIN_W / 2, Math.min(0.5, halfW));
  const safeHalfH = Math.max(PLATE_MASK_MIN_H / 2, Math.min(0.5, halfH));
  const w = Math.min(1, safeHalfW * 2);
  const h = Math.min(1, safeHalfH * 2);
  const x1 = Math.max(0, Math.min(1 - w, clamp01(nx) - w / 2));
  const y1 = Math.max(0, Math.min(1 - h, clamp01(ny) - h / 2));
  return [x1, y1, x1 + w, y1 + h];
}

export function moveNormalizedBBox(
  initial: NormalizedBBox,
  dx: number,
  dy: number
): NormalizedBBox {
  const [ix1, iy1, ix2, iy2] = initial;
  const w = ix2 - ix1;
  const h = iy2 - iy1;
  const nx1 = Math.max(0, Math.min(1 - w, ix1 + dx));
  const ny1 = Math.max(0, Math.min(1 - h, iy1 + dy));
  return [nx1, ny1, nx1 + w, ny1 + h];
}

export function resizeNormalizedBBox(
  initial: NormalizedBBox,
  corner: PlateMaskResizeCorner,
  dx: number,
  dy: number,
  minW = PLATE_MASK_MIN_W,
  minH = PLATE_MASK_MIN_H
): NormalizedBBox {
  let [x1, y1, x2, y2] = initial;
  if (corner === "nw" || corner === "sw") {
    x1 = Math.max(0, Math.min(x2 - minW, x1 + dx));
  }
  if (corner === "ne" || corner === "se") {
    x2 = Math.min(1, Math.max(x1 + minW, x2 + dx));
  }
  if (corner === "nw" || corner === "ne") {
    y1 = Math.max(0, Math.min(y2 - minH, y1 + dy));
  }
  if (corner === "sw" || corner === "se") {
    y2 = Math.min(1, Math.max(y1 + minH, y2 + dy));
  }
  return [x1, y1, x2, y2];
}

export function drawNormalizedBBox(
  startX: number,
  startY: number,
  curX: number,
  curY: number,
  minW = PLATE_MASK_MIN_W,
  minH = PLATE_MASK_MIN_H
): NormalizedBBox | null {
  const x1 = Math.min(clamp01(startX), clamp01(curX));
  const y1 = Math.min(clamp01(startY), clamp01(curY));
  const x2 = Math.max(clamp01(startX), clamp01(curX));
  const y2 = Math.max(clamp01(startY), clamp01(curY));
  if (x2 - x1 < minW || y2 - y1 < minH) {
    return null;
  }
  return [x1, y1, x2, y2];
}

/**
 * Pontua candidatos de placa priorizando o veículo principal (maior área e mais próximo
 * da região central-inferior) em vez de carros distantes estacionados ao fundo.
 */
export function rankPlateCandidateScore(bbox: NormalizedBBox, score: number): number {
  const [x1, y1, x2, y2] = bbox;
  const cx = (x1 + x2) / 2;
  const cy = (y1 + y2) / 2;
  const area = Math.max(0.0001, (x2 - x1) * (y2 - y1));
  const distFromFocus = Math.hypot((cx - 0.5) * 1.15, (cy - 0.58) * 0.85);
  const positionBonus = Math.max(0.55, 1.0 - distFromFocus * 0.45);
  const areaFactor = Math.min(1.35, 0.75 + Math.sqrt(area) * 2.2);
  return score * positionBonus * areaFactor;
}
