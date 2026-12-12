import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { jwt } from "better-auth/plugins/jwt";
import {
  createDatabaseBundle,
  account,
  jwks,
  session,
  user,
  verification,
  type DatabaseBundle
} from "@automotive-platform/database";

export interface AuthConfigurationOptions {
  databaseUrl?: string;
  authToken?: string;
  secret?: string;
  baseURL?: string;
  issuer?: string;
  audience?: string;
}

export interface BetterAuthInstance {
  handler: (request: Request) => Promise<Response>;
}

export interface AuthBundle {
  auth: BetterAuthInstance;
  bundle: DatabaseBundle;
  isEphemeralDevFallback: boolean;
  issuer: string;
  audience: string;
  baseURL: string;
}

const EPHEMERAL_DEV_FALLBACK_SECRET =
  "foundation-local-dev-only-secret-change-via-env-before-any-staging-32bytes";

export function resolveBetterAuthSecret(explicitSecret?: string): {
  secret: string;
  isEphemeralDevFallback: boolean;
} {
  const envSecret = explicitSecret?.trim() || process.env.BETTER_AUTH_SECRET?.trim();
  if (envSecret && envSecret.length >= 32) {
    return { secret: envSecret, isEphemeralDevFallback: false };
  }

  const nodeEnv = process.env.NODE_ENV ?? "development";
  if (nodeEnv === "production") {
    throw new Error(
      "BETTER_AUTH_SECRET (>= 32 chars) is required in production. Never use fallback secrets."
    );
  }

  return {
    secret: EPHEMERAL_DEV_FALLBACK_SECRET,
    isEphemeralDevFallback: true
  };
}

export async function createAuthInstance(
  options?: AuthConfigurationOptions
): Promise<AuthBundle> {
  const bundle: DatabaseBundle = await createDatabaseBundle({
    url: options?.databaseUrl,
    authToken: options?.authToken
  });

  const { secret, isEphemeralDevFallback } = resolveBetterAuthSecret(options?.secret);
  const baseURL =
    options?.baseURL?.trim() || process.env.BETTER_AUTH_URL?.trim() || "http://localhost:3000";
  const issuer = options?.issuer?.trim() || process.env.AUTH_ISSUER?.trim() || baseURL;
  const audience =
    options?.audience?.trim() ||
    process.env.AUTH_AUDIENCE?.trim() ||
    "automotive-platform-api";

  const auth = betterAuth({
    secret,
    baseURL,
    database: drizzleAdapter(bundle.db, {
      provider: "sqlite",
      schema: {
        user,
        session,
        account,
        verification,
        jwks
      }
    }),
    emailAndPassword: {
      enabled: true
    },
    plugins: [
      jwt({
        jwt: {
          issuer,
          audience,
          expirationTime: "15m"
        },
        jwks: {
          keyPairConfig: {
            alg: "EdDSA",
            crv: "Ed25519"
          }
        }
      })
    ]
  });

  return {
    auth,
    bundle,
    isEphemeralDevFallback,
    issuer,
    audience,
    baseURL
  };
}
