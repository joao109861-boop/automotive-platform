/**
 * Utilitários WCAG 2.1 para garantir contraste acessível nas superfícies grafite/laranja
 * e em cores personalizáveis de Lojas Próprias.
 */

function parseHexRgb(hex: string): [number, number, number] {
  const normalized = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    throw new Error(`Invalid 6-digit hex color: ${hex}`);
  }
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  return [r, g, b];
}

function linearizeChannel(channel255: number): number {
  const srgb = channel255 / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b);
}

export function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function meetsWcagAA(foregroundHex: string, backgroundHex: string, largeText = false): boolean {
  return contrastRatio(foregroundHex, backgroundHex) >= (largeText ? 3 : 4.5);
}

export function meetsWcagAAA(foregroundHex: string, backgroundHex: string, largeText = false): boolean {
  return contrastRatio(foregroundHex, backgroundHex) >= (largeText ? 4.5 : 7);
}

export function pickAccessibleForeground(backgroundHex: string): "#121416" | "#F4F5F7" {
  const darkRatio = contrastRatio("#121416", backgroundHex);
  const lightRatio = contrastRatio("#F4F5F7", backgroundHex);
  return darkRatio >= lightRatio ? "#121416" : "#F4F5F7";
}
