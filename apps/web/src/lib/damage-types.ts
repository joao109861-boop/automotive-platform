export type DamageTypeCode =
  | "scratch"
  | "dent"
  | "paint"
  | "wheel_tire"
  | "interior"
  | "glass_light"
  | "other";

export interface DamageTypeOption {
  value: DamageTypeCode;
  labelPt: string;
  labelEs: string;
}

export const DAMAGE_TYPE_OPTIONS: readonly DamageTypeOption[] = [
  { value: "scratch", labelPt: "Risco / Arranhão", labelEs: "Rayón / Arañazo" },
  { value: "dent", labelPt: "Amassado", labelEs: "Abolladura" },
  { value: "paint", labelPt: "Pintura / Verniz", labelEs: "Pintura / Barniz" },
  { value: "wheel_tire", labelPt: "Roda / Pneu", labelEs: "Llanta / Neumático" },
  { value: "interior", labelPt: "Interior / Estofamento", labelEs: "Interior / Tapizado" },
  { value: "glass_light", labelPt: "Vidro / Farol", labelEs: "Vidrio / Faro" },
  { value: "other", labelPt: "Outro", labelEs: "Otro" }
];

export function getDamageTypeLabel(code: string | null | undefined, isEs = false): string {
  const found = DAMAGE_TYPE_OPTIONS.find((opt) => opt.value === code);
  if (found) return isEs ? found.labelEs : found.labelPt;
  return isEs ? "Otro" : "Outro";
}
