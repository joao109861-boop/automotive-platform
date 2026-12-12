import ptBR from "./messages/pt-BR.json" with { type: "json" };
import esPY from "./messages/es-PY.json" with { type: "json" };

export const messages = {
  "pt-BR": ptBR,
  "es-PY": esPY
} as const;

export type TranslationLocale = keyof typeof messages;
export { ptBR, esPY };
