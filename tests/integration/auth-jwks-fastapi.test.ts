import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createAuthInstance, getSessionAndJwtFromHeaders } from "@automotive-platform/authentication";
import { runMigrations } from "@automotive-platform/database";

const MONOREPO_ROOT = path.resolve(__dirname, "../..");
const tempDirs: string[] = [];

function makeTempDbUrl(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ap-auth-int-"));
  tempDirs.push(dir);
  return `file:${path.join(dir, "auth-int.db").replace(/\\/g, "/")}`;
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

async function waitForHealth(baseUrl: string, timeoutMs = 15000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`);
      if (res.ok) return;
    } catch {
      // retry until timeout
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`FastAPI failed to respond at ${baseUrl}`);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
      } catch {
        // Ignore transient Windows file lock
      }
    }
  }
});

describe("Real Better Auth JWT/JWKS <-> FastAPI integration", () => {
  it("validates Better Auth EdDSA JWT via live JWKS and rejects after sign-out revocation", async () => {
    const dbUrl = makeTempDbUrl();
    await runMigrations(dbUrl);

    const jwksPort = 18230;
    const apiPort = 18231;
    const issuer = `http://127.0.0.1:${jwksPort}`;
    const apiBaseUrl = `http://127.0.0.1:${apiPort}`;

    const authBundle = await createAuthInstance({
      databaseUrl: dbUrl,
      secret: "integration-better-auth-secret-32-chars",
      baseURL: issuer,
      issuer,
      audience: "automotive-platform-api"
    });

    // Expose Better Auth JWKS endpoint over local HTTP for FastAPI PyJWKClient
    const jwksServer = http.createServer(async (req, res) => {
      const authRes = await authBundle.auth.handler(
        new Request(`${issuer}${req.url ?? "/api/auth/jwks"}`, { method: req.method })
      );
      res.statusCode = authRes.status;
      authRes.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(await authRes.text());
    });

    await new Promise<void>((resolve) => jwksServer.listen(jwksPort, "127.0.0.1", () => resolve()));

    let apiProc: ChildProcess | null = null;
    try {
      apiProc = spawn(
        "uv",
        [
          "run",
          "--directory",
          "apps/api",
          "uvicorn",
          "app.main:app",
          "--host",
          "127.0.0.1",
          "--port",
          String(apiPort)
        ],
        {
          cwd: MONOREPO_ROOT,
          env: {
            ...process.env,
            TURSO_DATABASE_URL: dbUrl,
            TURSO_AUTH_TOKEN: "",
            AUTH_ISSUER: issuer,
            AUTH_AUDIENCE: "automotive-platform-api",
            AUTH_JWKS_URL: `${issuer}/api/auth/jwks`,
            AUTH_REQUIRE_ACTIVE_SESSION: "true"
          },
          stdio: "pipe"
        }
      );

      await waitForHealth(apiBaseUrl);

      // 1. Register via Better Auth
      const signUpRes = await authBundle.auth.handler(
        new Request(`${issuer}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: issuer },
          body: JSON.stringify({
            name: "Lucas Ferreira",
            email: "lucas@example.com",
            password: "StrongPassword123!"
          })
        })
      );
      expect(signUpRes.status).toBe(200);
      const cookie = extractCookieHeader(signUpRes);

      // 2. Mint real EdDSA JWT from Better Auth
      const sessionJwt = await getSessionAndJwtFromHeaders(
        authBundle.auth,
        issuer,
        new Headers({ cookie })
      );
      expect(sessionJwt).not.toBeNull();

      // 3. Call FastAPI protected endpoint with real Better Auth JWT
      const meRes = await fetch(`${apiBaseUrl}/api/v1/identity/me`, {
        headers: { Authorization: `Bearer ${sessionJwt!.token}` }
      });
      expect(meRes.status).toBe(200);
      const meBody = (await meRes.json()) as {
        user: { email: string };
        profiles: Array<{ profileType: string }>;
      };
      expect(meBody.user.email).toBe("lucas@example.com");
      expect(meBody.profiles[0]?.profileType).toBe("buyer");

      // 4. Sign out in Better Auth and prove FastAPI rejects the previously minted JWT
      const signOutRes = await authBundle.auth.handler(
        new Request(`${issuer}/api/auth/sign-out`, {
          method: "POST",
          headers: { cookie, origin: issuer }
        })
      );
      expect(signOutRes.status).toBe(200);

      const afterLogoutRes = await fetch(`${apiBaseUrl}/api/v1/identity/me`, {
        headers: { Authorization: `Bearer ${sessionJwt!.token}` }
      });
      expect(afterLogoutRes.status).toBe(401);
    } finally {
      if (apiProc && !apiProc.killed) apiProc.kill();
      await new Promise<void>((resolve) => jwksServer.close(() => resolve()));
      authBundle.bundle.client.close();
    }
  });
});
