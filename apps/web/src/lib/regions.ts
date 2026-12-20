export interface RegionOption {
  value: string;
  label: string;
}

const BR_STATES = [
  ["AC", "Acre"], ["AL", "Alagoas"], ["AP", "Amapá"], ["AM", "Amazonas"], ["BA", "Bahia"],
  ["CE", "Ceará"], ["DF", "Distrito Federal"], ["ES", "Espírito Santo"], ["GO", "Goiás"],
  ["MA", "Maranhão"], ["MT", "Mato Grosso"], ["MS", "Mato Grosso do Sul"], ["MG", "Minas Gerais"],
  ["PA", "Pará"], ["PB", "Paraíba"], ["PR", "Paraná"], ["PE", "Pernambuco"], ["PI", "Piauí"],
  ["RJ", "Rio de Janeiro"], ["RN", "Rio Grande do Norte"], ["RS", "Rio Grande do Sul"],
  ["RO", "Rondônia"], ["RR", "Roraima"], ["SC", "Santa Catarina"], ["SP", "São Paulo"],
  ["SE", "Sergipe"], ["TO", "Tocantins"]
] as const;

const PY_DEPARTMENTS = [
  "Asunción", "Concepción", "San Pedro", "Cordillera", "Guairá", "Caaguazú", "Caazapá",
  "Itapúa", "Misiones", "Paraguarí", "Alto Paraná", "Central", "Ñeembucú", "Amambay",
  "Canindeyú", "Presidente Hayes", "Boquerón", "Alto Paraguay"
] as const;

export const REGIONS_BY_COUNTRY: Record<"BR" | "PY", readonly RegionOption[]> = {
  BR: BR_STATES.map(([value, label]) => ({ value, label: `${label} (${value})` })),
  PY: PY_DEPARTMENTS.map((label) => ({ value: label, label }))
};
