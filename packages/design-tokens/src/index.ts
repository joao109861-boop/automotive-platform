export const colors = {
  background: "#121416",
  navigation: "#1C1F23",
  card: "#282C31",
  cardElevated: "#30353B",
  borderSubtle: "#363B42",
  borderStrong: "#454C55",
  action: "#FF6B00",
  actionHover: "#FF9140",
  actionForeground: "#121416",
  textPrimary: "#F4F5F7",
  textSecondary: "#969DA6",
  statusOk: "#22C55E",
  statusWarning: "#F59E0B",
  statusError: "#EF4444",
  statusInfo: "#38BDF8"
} as const;

export const typography = {
  fontSans: "var(--font-inter), var(--font-manrope), Inter, Manrope, system-ui, sans-serif",
  fontDisplay: "var(--font-manrope), var(--font-inter), Manrope, Inter, system-ui, sans-serif",
  fontMono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
} as const;

export const radii = {
  sm: "0.375rem",
  md: "0.5rem",
  lg: "0.75rem",
  xl: "1rem",
  full: "9999px"
} as const;

export const spacing = {
  xs: "0.25rem",
  sm: "0.5rem",
  md: "1rem",
  lg: "1.5rem",
  xl: "2rem",
  "2xl": "3rem"
} as const;

export const shadows = {
  card: "0 4px 20px -2px rgba(0, 0, 0, 0.45)",
  elevated: "0 12px 32px -4px rgba(0, 0, 0, 0.65)",
  focusRing: "0 0 0 2px #121416, 0 0 0 4px #FF9140"
} as const;

export const designTokens = {
  colors,
  typography,
  radii,
  spacing,
  shadows
} as const;

export {
  contrastRatio,
  meetsWcagAA,
  meetsWcagAAA,
  pickAccessibleForeground,
  relativeLuminance
} from "./contrast";
