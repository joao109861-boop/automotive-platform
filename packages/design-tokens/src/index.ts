export const colors = {
  background: "#121416",
  navigation: "#1C1F23",
  card: "#282C31",
  cardElevated: "#30353B",
  borderSubtle: "#363B42",
  action: "#FF6B00",
  actionHover: "#FF9140",
  textPrimary: "#F4F5F7",
  textSecondary: "#969DA6",
  statusOk: "#22C55E",
  statusWarning: "#F59E0B",
  statusError: "#EF4444"
} as const;

export const typography = {
  fontSans: "Inter, Manrope, system-ui, -apple-system, sans-serif",
  fontMono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
} as const;

export const designTokens = {
  colors,
  typography
} as const;
