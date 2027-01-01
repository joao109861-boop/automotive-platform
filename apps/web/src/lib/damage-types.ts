export type DamageTypeCode =
  | "scratch"
  | "dent"
  | "paint"
  | "repaired_touchup"
  | "wheel_tire"
  | "interior"
  | "glass_light"
  | "other";

export interface DamageMarkerPoint {
  x: number;
  y: number;
  r: number;
}

export const MAX_DAMAGE_NOTES_LEN = 300;
export const MAX_DAMAGE_MARKERS_PER_ASSET = 10;
export const MAX_DAMAGE_PHOTOS_PER_DRAFT = 10;

export interface DamageTypeOption {
  value: DamageTypeCode;
  labelPt: string;
  labelEs: string;
}

export const DAMAGE_TYPE_OPTIONS: readonly DamageTypeOption[] = [
  { value: "scratch", labelPt: "Risco / Arranhão", labelEs: "Rayón / Arañazo" },
  { value: "dent", labelPt: "Amassado", labelEs: "Abolladura" },
  { value: "paint", labelPt: "Pintura / Verniz", labelEs: "Pintura / Barniz" },
  {
    value: "repaired_touchup",
    labelPt: "Reparo / Retoque realizado",
    labelEs: "Reparación / Retoque realizado"
  },
  { value: "wheel_tire", labelPt: "Roda / Pneu", labelEs: "Llanta / Neumático" },
  { value: "interior", labelPt: "Interior / Estofamento", labelEs: "Interior / Tapizado" },
  { value: "glass_light", labelPt: "Vidro / Farol", labelEs: "Vidrio / Faro" },
  { value: "other", labelPt: "Outro", labelEs: "Otro" }
];

export type DamagePhotoStage = "single" | "before" | "after";

export function getDamageTypeLabel(code: string | null | undefined, isEs = false): string {
  const found = DAMAGE_TYPE_OPTIONS.find((opt) => opt.value === code);
  if (found) return isEs ? found.labelEs : found.labelPt;
  return isEs ? "Otro" : "Outro";
}

export function getDamageRepairBadgeLabel(
  repaired: boolean | null | undefined,
  stage: string | null | undefined,
  isEs = false
): string {
  if (repaired) {
    if (stage === "before") {
      return isEs ? "Reparado · Antes" : "Reparado · Antes";
    }
    if (stage === "after") {
      return isEs ? "Reparado · Después" : "Reparado · Depois";
    }
    return isEs ? "Reparado" : "Reparado";
  }
  return isEs ? "No reparado" : "Não reparado";
}

export type TireConditionCode =
  | "at_limit"
  | "25_pct"
  | "50_pct"
  | "75_pct"
  | "newly_replaced";

export interface TireConditionOption {
  value: TireConditionCode;
  pct: number;
  labelPt: string;
  labelEs: string;
  barColor: string;
}

export const TIRE_CONDITION_OPTIONS: readonly TireConditionOption[] = [
  {
    value: "at_limit",
    pct: 10,
    labelPt: "No limite (troca próxima)",
    labelEs: "Al límite (cambio próximo)",
    barColor: "#EF4444"
  },
  {
    value: "25_pct",
    pct: 25,
    labelPt: "25% de vida útil",
    labelEs: "25% de vida útil",
    barColor: "#F97316"
  },
  {
    value: "50_pct",
    pct: 50,
    labelPt: "50% (meia-vida)",
    labelEs: "50% (media vida)",
    barColor: "#F59E0B"
  },
  {
    value: "75_pct",
    pct: 75,
    labelPt: "75% (bom estado)",
    labelEs: "75% (buen estado)",
    barColor: "#84CC16"
  },
  {
    value: "newly_replaced",
    pct: 100,
    labelPt: "Recém trocados (100%)",
    labelEs: "Recién cambiados (100%)",
    barColor: "#4ADE80"
  }
];

export function getTireConditionMeta(
  code: string | null | undefined,
  isEs = false
): (TireConditionOption & { label: string }) | null {
  if (!code) return null;
  const found = TIRE_CONDITION_OPTIONS.find((opt) => opt.value === code);
  if (!found) return null;
  return { ...found, label: isEs ? found.labelEs : found.labelPt };
}
