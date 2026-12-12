/**
 * Resolução de URLs e ambiente em tempo de execução (local x Vercel Preview técnico).
 *
 * Na Vercel, valores de loopback (localhost / 127.0.0.1) copiados de `.env.example`
 * nunca são válidos: são ignorados e substituídos por URLs derivadas das variáveis
 * de sistema da Vercel ou pelos domínios públicos do Preview técnico (sem segredos).
 */

export const DEFAULT_VERCEL_WEB_URL = "https://automotive-platform-web.vercel.app";
export const DEFAULT_VERCEL_API_URL = "https://automotive-platform-api.vercel.app";

const LOOPBACK_PATTERN = /^(https?:\/\/)?(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?(\/|$)/i;

export function isVercelRuntime(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.VERCEL?.trim());
}

export function isLoopbackUrl(rawUrl: string | undefined): boolean {
  return Boolean(rawUrl && LOOPBACK_PATTERN.test(rawUrl.trim()));
}

export function normalizeOriginUrl(rawOrigin: string): string {
  const trimmed = rawOrigin.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** Retorna o valor configurado, exceto quando for loopback em runtime Vercel. */
export function pickConfiguredUrl(
  rawValue: string | undefined,
  env: NodeJS.ProcessEnv = process.env
): string | undefined {
  const value = rawValue?.trim();
  if (!value) return undefined;
  if (isVercelRuntime(env) && isLoopbackUrl(value)) return undefined;
  return normalizeOriginUrl(value);
}

export function resolveAppEnvironment(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.APP_ENV?.trim();
  if (isVercelRuntime(env)) {
    // Vercel nunca é ambiente "development" local; Preview técnico = staging.
    if (!configured || configured === "development" || configured === "test") {
      return "staging";
    }
    return configured;
  }
  return configured || env.NODE_ENV || "development";
}

export function resolveWebBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const configured = pickConfiguredUrl(env.BETTER_AUTH_URL, env);
  if (configured) return configured;
  if (isVercelRuntime(env)) {
    const productionHost = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
    if (productionHost) return normalizeOriginUrl(productionHost);
    return DEFAULT_VERCEL_WEB_URL;
  }
  return "http://localhost:3000";
}

export function resolveApiBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const configured =
    pickConfiguredUrl(env.API_BASE_URL, env) || pickConfiguredUrl(env.NEXT_PUBLIC_API_BASE_URL, env);
  if (configured) return configured;
  return isVercelRuntime(env) ? DEFAULT_VERCEL_API_URL : "http://127.0.0.1:8000";
}
