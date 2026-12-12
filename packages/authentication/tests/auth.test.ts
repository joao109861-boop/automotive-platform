import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runMigrations } from "@automotive-platform/database";
import {
  clearSandboxPasswordResetOutbox,
  createAuthInstance,
  getSandboxPasswordResetOutbox,
  getSessionAndJwtFromHeaders,
  resolveBetterAuthSecret,
  resolveTrustedOrigins,
  resolveApiBaseUrl,
  resolveAppEnvironment,
  resolveWebBaseUrl,
  DEFAULT_VERCEL_API_URL,
  DEFAULT_VERCEL_WEB_URL
} from "../src/index";

const tempDirs: string[] = [];

function makeTempDbUrl(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ap-auth-test-"));
  tempDirs.push(dir);
  return `file:${path.join(dir, "auth-test.db").replace(/\\/g, "/")}`;
}

function extractCookieHeader(res: Response): string {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) return "";
  return setCookie
    .split(/,(?=\s*[a-zA-Z0-9_.-]+=)/)
    .map((part) => part.split(";")[0]?.trim())
    .filter(Boolean)
    .join("; ");
}

afterEach(() => {
  clearSandboxPasswordResetOutbox();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
      } catch {
        // Ignore transient Windows SQLite file lock in temp cleanup
      }
    }
  }
});

describe("@automotive-platform/authentication", () => {
  it("requires explicit BETTER_AUTH_SECRET in production", () => {
    const prevEnv = process.env.NODE_ENV;
    const prevSecret = process.env.BETTER_AUTH_SECRET;
    try {
      process.env.NODE_ENV = "production";
      delete process.env.BETTER_AUTH_SECRET;
      expect(() => resolveBetterAuthSecret()).toThrow(/BETTER_AUTH_SECRET/);
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevSecret !== undefined) {
        process.env.BETTER_AUTH_SECRET = prevSecret;
      }
    }
  });

  it("resolves trusted origins from AUTH_TRUSTED_ORIGINS and VERCEL_URL without duplicating protocols", () => {
    const origins = resolveTrustedOrigins(
      "https://web-preview.vercel.app/",
      "https://web-custom.vercel.app, web-alt.vercel.app/",
      "web-branch-123.vercel.app"
    );
    expect(origins).toContain("https://web-preview.vercel.app");
    expect(origins).toContain("https://web-custom.vercel.app");
    expect(origins).toContain("https://web-alt.vercel.app");
    expect(origins).toContain("https://web-branch-123.vercel.app");
    expect(origins).toContain("http://localhost:3000");
    expect(origins).toContain("http://127.0.0.1:3000");
  });

  it("ignores loopback URLs and development APP_ENV only when running on Vercel", () => {
    const vercelEnv = {
      VERCEL: "1",
      APP_ENV: "development",
      API_BASE_URL: "http://localhost:8000",
      NEXT_PUBLIC_API_BASE_URL: "http://localhost:8000",
      BETTER_AUTH_URL: "http://localhost:3000"
    } as NodeJS.ProcessEnv;
    expect(resolveAppEnvironment(vercelEnv)).toBe("staging");
    expect(resolveApiBaseUrl(vercelEnv)).toBe(DEFAULT_VERCEL_API_URL);
    expect(resolveWebBaseUrl(vercelEnv)).toBe(DEFAULT_VERCEL_WEB_URL);
    expect(
      resolveWebBaseUrl({ ...vercelEnv, VERCEL_PROJECT_PRODUCTION_URL: "my-web.vercel.app" })
    ).toBe("https://my-web.vercel.app");

    const localEnv = {
      APP_ENV: "development",
      API_BASE_URL: "http://localhost:8000",
      BETTER_AUTH_URL: "http://localhost:3000"
    } as NodeJS.ProcessEnv;
    expect(resolveAppEnvironment(localEnv)).toBe("development");
    expect(resolveApiBaseUrl(localEnv)).toBe("http://localhost:8000");
    expect(resolveWebBaseUrl(localEnv)).toBe("http://localhost:3000");
  });

  it("initializes Better Auth with Drizzle adapter and exposes JWKS endpoint", async () => {
    const dbUrl = makeTempDbUrl();
    await runMigrations(dbUrl);

    const { auth, bundle, isEphemeralDevFallback } = await createAuthInstance({
      databaseUrl: dbUrl,
      secret: "test-only-better-auth-secret-32-chars-min",
      baseURL: "http://localhost:3000"
    });

    try {
      expect(isEphemeralDevFallback).toBe(false);
      const response = await auth.handler(new Request("http://localhost:3000/api/auth/jwks"));
      expect(response.status).toBe(200);
      const body = (await response.json()) as { keys?: Array<{ kid?: string; kty?: string }> };
      expect(Array.isArray(body.keys)).toBe(true);
      expect(body.keys!.length).toBeGreaterThanOrEqual(1);
    } finally {
      bundle.client.close();
    }
  });

  it("supports sign-up, JWT minting, sandbox password reset, and session revocation on sign-out", async () => {
    const dbUrl = makeTempDbUrl();
    await runMigrations(dbUrl);

    const { auth, bundle, baseURL } = await createAuthInstance({
      databaseUrl: dbUrl,
      secret: "test-only-better-auth-secret-32-chars-min",
      baseURL: "http://127.0.0.1:3000"
    });

    try {
      const signUpRes = await auth.handler(
        new Request(`${baseURL}/api/auth/sign-up/email`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: baseURL
          },
          body: JSON.stringify({
            name: "Ana Souza",
            email: "ana@example.com",
            password: "Password123!"
          })
        })
      );
      expect(signUpRes.status).toBe(200);
      const cookieHeader = extractCookieHeader(signUpRes);
      expect(cookieHeader).toContain("better-auth.session_token");

      const sessionJwt = await getSessionAndJwtFromHeaders(
        auth,
        baseURL,
        new Headers({ cookie: cookieHeader })
      );
      expect(sessionJwt).not.toBeNull();
      expect(sessionJwt!.user.email).toBe("ana@example.com");
      expect(sessionJwt!.token.split(".")).toHaveLength(3);

      // Sandbox password reset request must not call external email provider
      const resetRes = await auth.handler(
        new Request(`${baseURL}/api/auth/request-password-reset`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: baseURL
          },
          body: JSON.stringify({
            email: "ana@example.com",
            redirectTo: `${baseURL}/auth/login`
          })
        })
      );
      expect(resetRes.status).toBe(200);
      expect(getSandboxPasswordResetOutbox()).toHaveLength(1);
      expect(getSandboxPasswordResetOutbox()[0]?.tokenIssued).toBe(true);

      // Sign out revokes session
      const signOutRes = await auth.handler(
        new Request(`${baseURL}/api/auth/sign-out`, {
          method: "POST",
          headers: {
            cookie: cookieHeader,
            origin: baseURL
          }
        })
      );
      expect(signOutRes.status).toBe(200);

      const afterLogout = await getSessionAndJwtFromHeaders(
        auth,
        baseURL,
        new Headers({ cookie: cookieHeader })
      );
      expect(afterLogout).toBeNull();
    } finally {
      bundle.client.close();
    }
  });
});
