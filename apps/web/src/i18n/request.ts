import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { messages, type TranslationLocale } from "@automotive-platform/translations";

export const LOCALE_COOKIE_NAME = "ap_locale";

export function normalizeLocale(raw?: string): TranslationLocale {
  return raw === "es-PY" ? "es-PY" : "pt-BR";
}

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const locale = normalizeLocale(cookieStore.get(LOCALE_COOKIE_NAME)?.value);

  return {
    locale,
    messages: messages[locale]
  };
});
