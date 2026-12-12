export {
  clearSandboxPasswordResetOutbox,
  createAuthInstance,
  getSandboxPasswordResetOutbox,
  getSessionAndJwtFromHeaders,
  resolveBetterAuthSecret,
  resolveTrustedOrigins,
  type AuthBundle,
  type AuthConfigurationOptions,
  type AuthenticatedSessionJwt,
  type BetterAuthInstance,
  type SandboxPasswordResetEntry
} from "./auth";
export { createPlatformAuthClient } from "./client";
export {
  DEFAULT_VERCEL_API_URL,
  DEFAULT_VERCEL_WEB_URL,
  isLoopbackUrl,
  isVercelRuntime,
  pickConfiguredUrl,
  resolveApiBaseUrl,
  resolveAppEnvironment,
  resolveWebBaseUrl
} from "./deployment-env";
