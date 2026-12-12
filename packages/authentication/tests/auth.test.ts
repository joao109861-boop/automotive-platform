import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runMigrations } from "@automotive-platform/database";
import { createAuthInstance, resolveBetterAuthSecret } from "../src/index";

const tempDirs: string[] = [];

function makeTempDbUrl(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ap-auth-test-"));
  tempDirs.push(dir);
  return `file:${path.join(dir, "auth-test.db").replace(/\\/g, "/")}`;
}

afterEach(() => {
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
});
