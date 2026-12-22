import { betterAuth } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { jwt } from "better-auth/plugins/jwt";
import { passkey } from "@better-auth/passkey";
import {
  createDatabaseBundle,
  account,
  jwks,
  passkey as passkeyTable,
  session,
  user,
  userFaceDescriptor,
  verification,
  type DatabaseBundle
} from "@automotive-platform/database";
import {
  normalizeOriginUrl,
  pickConfiguredUrl,
  resolveAppEnvironment,
  resolveWebBaseUrl
} from "./deployment-env";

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

export interface SandboxPasswordResetEntry {
  userId: string;
  requestedAtUtc: string;
  tokenIssued: boolean;
}

const sandboxPasswordResetOutbox: SandboxPasswordResetEntry[] = [];

export function getSandboxPasswordResetOutbox(): readonly SandboxPasswordResetEntry[] {
  return sandboxPasswordResetOutbox;
}

export function clearSandboxPasswordResetOutbox(): void {
  sandboxPasswordResetOutbox.length = 0;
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

export interface AuthenticatedSessionJwt {
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
  };
  session: {
    id: string;
    expiresAt: string;
  };
  token: string;
}

export async function getSessionAndJwtFromHeaders(
  auth: BetterAuthInstance,
  baseURL: string,
  incomingHeaders: Headers
): Promise<AuthenticatedSessionJwt | null> {
  const cookieHeader = incomingHeaders.get("cookie");
  if (!cookieHeader) {
    return null;
  }

  const forwardHeaders = new Headers({ cookie: cookieHeader });
  const sessionRes = await auth.handler(
    new Request(`${baseURL}/api/auth/get-session`, {
      method: "GET",
      headers: forwardHeaders
    })
  );
  if (!sessionRes.ok) {
    return null;
  }

  const sessionData = (await sessionRes.json()) as {
    user?: AuthenticatedSessionJwt["user"];
    session?: AuthenticatedSessionJwt["session"];
  } | null;

  if (!sessionData?.user?.id || !sessionData.session?.id) {
    return null;
  }

  const tokenRes = await auth.handler(
    new Request(`${baseURL}/api/auth/token`, {
      method: "GET",
      headers: forwardHeaders
    })
  );
  if (!tokenRes.ok) {
    return null;
  }

  const tokenPayload = (await tokenRes.json()) as { token?: string } | null;
  if (!tokenPayload?.token) {
    return null;
  }

  return {
    user: sessionData.user,
    session: sessionData.session,
    token: tokenPayload.token
  };
}

export function resolveTrustedOrigins(
  baseURL: string,
  rawTrustedOrigins?: string,
  vercelUrl?: string
): string[] {
  const configuredList = (rawTrustedOrigins ?? process.env.AUTH_TRUSTED_ORIGINS ?? "")
    .split(",")
    .map(normalizeOriginUrl)
    .filter(Boolean);
  const vercelHosts = [
    vercelUrl ?? process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
  ]
    .map((host) => (host?.trim() ? normalizeOriginUrl(host) : ""))
    .filter(Boolean);

  return Array.from(
    new Set([
      normalizeOriginUrl(baseURL),
      ...configuredList,
      ...vercelHosts,
      "http://localhost:3000",
      "http://127.0.0.1:3000"
    ])
  );
}

const FACE_LOGIN_DISTANCE_THRESHOLD = 0.45;
const FACE_LOGIN_MARGIN_THRESHOLD = 0.08;

function isValidDescriptor(input: unknown): input is number[] {
  return (
    Array.isArray(input) &&
    input.length === 128 &&
    input.every((v) => typeof v === "number" && Number.isFinite(v))
  );
}

function euclideanDistance(a: readonly number[], b: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < 128; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

function faceRecognitionPlugin(db: DatabaseBundle["db"]) {
  return {
    id: "face-recognition",
    endpoints: {
      signInWithFace: createAuthEndpoint(
        "/face/sign-in",
        { method: "POST" },
        async (ctx) => {
          const rawBody = ctx.body as { descriptor?: unknown } | null | undefined;
          const descriptor = rawBody?.descriptor;
          if (!isValidDescriptor(descriptor)) {
            throw new APIError("BAD_REQUEST", {
              code: "invalid_face_descriptor",
              message: "Descritor facial inválido (esperado vetor de 128 números)."
            });
          }

          const rows = await db
            .select({
              userId: userFaceDescriptor.userId,
              descriptorJson: userFaceDescriptor.descriptorJson
            })
            .from(userFaceDescriptor);

          if (rows.length === 0) {
            throw new APIError("UNAUTHORIZED", {
              code: "face_not_recognized",
              message:
                "Nenhum rosto cadastrado ainda. Entre com e-mail e senha e cadastre seu rosto em Minha Conta."
            });
          }

          const scored: Array<{ userId: string; distance: number }> = [];
          for (const row of rows) {
            try {
              const stored = JSON.parse(row.descriptorJson) as unknown;
              if (!isValidDescriptor(stored)) continue;
              scored.push({
                userId: row.userId,
                distance: euclideanDistance(descriptor, stored)
              });
            } catch {
              continue;
            }
          }

          scored.sort((a, b) => a.distance - b.distance);
          const best = scored[0];
          const second = scored[1];

          const passesThreshold = Boolean(best && best.distance < FACE_LOGIN_DISTANCE_THRESHOLD);
          const passesMargin =
            !second || !best || second.distance - best.distance >= FACE_LOGIN_MARGIN_THRESHOLD;

          if (!best || !passesThreshold || !passesMargin) {
            throw new APIError("UNAUTHORIZED", {
              code: "face_not_recognized",
              message:
                "Rosto não reconhecido. Tente novamente em boa iluminação ou entre com e-mail e senha."
            });
          }

          const createdSession = await ctx.context.internalAdapter.createSession(best.userId);
          if (!createdSession) {
            throw new APIError("INTERNAL_SERVER_ERROR", {
              code: "unable_to_create_session",
              message: "Não foi possível criar a sessão após reconhecimento facial."
            });
          }

          const matchedUser = await ctx.context.internalAdapter.findUserById(best.userId);
          if (!matchedUser) {
            throw new APIError("INTERNAL_SERVER_ERROR", {
              code: "user_not_found",
              message: "Usuário não encontrado."
            });
          }

          await setSessionCookie(ctx, {
            session: createdSession,
            user: matchedUser
          });

          return ctx.json({
            ok: true,
            user: {
              id: matchedUser.id,
              name: matchedUser.name,
              email: matchedUser.email
            }
          });
        }
      )
    }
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
  const baseURL = options?.baseURL?.trim() || resolveWebBaseUrl();
  const issuer =
    options?.issuer?.trim() || pickConfiguredUrl(process.env.AUTH_ISSUER) || baseURL;
  const audience =
    options?.audience?.trim() ||
    process.env.AUTH_AUDIENCE?.trim() ||
    "automotive-platform-api";

  const trustedOrigins = resolveTrustedOrigins(baseURL);
  const appEnv = resolveAppEnvironment();

  const auth = betterAuth({
    secret,
    baseURL,
    trustedOrigins,
    session: {
      expiresIn: 60 * 60 * 24, // 24 horas
      updateAge: 60 * 60 // renovação deslizante a cada 1 hora de atividade
    },
    rateLimit: {
      enabled: appEnv !== "test"
    },
    advanced: {
      ipAddress: {
        ipAddressHeaders: ["x-forwarded-for", "x-real-ip"]
      }
    },
    database: drizzleAdapter(bundle.db, {
      provider: "sqlite",
      schema: {
        user,
        session,
        account,
        verification,
        jwks,
        passkey: passkeyTable,
        user_face_descriptors: userFaceDescriptor
      }
    }),
    emailAndPassword: {
      enabled: true,
      async sendResetPassword(data) {
        const testMode = (process.env.NOTIFICATIONS_TEST_MODE ?? "true") !== "false";
        const appEnv = resolveAppEnvironment();
        if (testMode && appEnv !== "production") {
          sandboxPasswordResetOutbox.push({
            userId: data.user.id,
            requestedAtUtc: new Date().toISOString(),
            tokenIssued: Boolean(data.token)
          });
          return;
        }
        throw new Error("Real email provider is not configured for password reset.");
      }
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
      }),
      passkey({
        rpName: "AutoPlatform",
        rpID: new URL(baseURL).hostname,
        origin: trustedOrigins
      }),
      faceRecognitionPlugin(bundle.db)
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
