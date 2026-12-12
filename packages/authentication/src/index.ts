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
