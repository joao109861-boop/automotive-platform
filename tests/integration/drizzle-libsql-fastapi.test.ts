import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { createApiClient } from "@automotive-platform/api-client";
import {
  createDatabaseBundle,
  foundationProbeBatches,
  foundationProbeRecords,
  runMigrations
} from "@automotive-platform/database";

const MONOREPO_ROOT = path.resolve(__dirname, "../..");
const tempDirs: string[] = [];

function makeTempDbUrl(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ap-int-test-"));
  tempDirs.push(dir);
  return `file:${path.join(dir, "integration.db").replace(/\\/g, "/")}`;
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
  throw new Error(`FastAPI failed to respond at ${baseUrl}/api/v1/health within ${timeoutMs}ms`);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
      } catch {
        // Ignore transient Windows file lock during cleanup
      }
    }
  }
});

describe("Cross-stack proof: Drizzle migrations -> FastAPI write -> TypeScript libSQL read", () => {
  it("persists via FastAPI and reads exact rows via Drizzle ORM / @libsql/client", async () => {
    const dbUrl = makeTempDbUrl();
    await runMigrations(dbUrl);

    const port = 18123;
    const baseUrl = `http://127.0.0.1:${port}`;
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
          String(port)
        ],
        {
          cwd: MONOREPO_ROOT,
          env: {
            ...process.env,
            TURSO_DATABASE_URL: dbUrl,
            TURSO_AUTH_TOKEN: ""
          },
          stdio: "pipe"
        }
      );

      await waitForHealth(baseUrl);

      const client = createApiClient({
        baseUrl,
        correlationId: "integration-proof-001"
      });

      const dbHealth = await client.GET("/api/v1/health/db");
      expect(dbHealth.response.status).toBe(200);
      expect(dbHealth.data?.drizzleTablesReady).toBe(true);
      expect(dbHealth.data?.foreignKeysEnabled).toBe(true);

      const batchRes = await client.POST("/api/v1/foundation/batches", {
        body: {
          label: "Cross-Stack Drizzle-FastAPI Proof",
          countryCode: "PY"
        }
      });
      expect(batchRes.response.status).toBe(201);
      const batchId = batchRes.data!.id;

      const recRes = await client.POST("/api/v1/foundation/records", {
        body: {
          batchId,
          amountMinor: 245000000,
          currencyCode: "PYG",
          fxRateMicros: 7850000000,
          fxQuotedAt: "2026-12-12T00:00:00Z",
          sourceWriter: "fastapi-integration"
        }
      });
      expect(recRes.response.status).toBe(201);

      const rollbackRes = await client.POST("/api/v1/foundation/rollback-probe");
      expect(rollbackRes.response.status).toBe(200);
      expect(rollbackRes.data?.rolledBack).toBe(true);
      expect(rollbackRes.data?.persistedRowsAfterRollback).toBe(0);

      // Now read directly from TypeScript Drizzle SDK on the exact same libSQL database
      const tsBundle = await createDatabaseBundle({ url: dbUrl });
      try {
        const batches = await tsBundle.db
          .select()
          .from(foundationProbeBatches)
          .where(eq(foundationProbeBatches.id, batchId));
        expect(batches).toHaveLength(1);
        expect(batches[0]?.countryCode).toBe("PY");

        const records = await tsBundle.db
          .select()
          .from(foundationProbeRecords)
          .where(eq(foundationProbeRecords.batchId, batchId));
        expect(records).toHaveLength(1);
        expect(records[0]?.amountMinor).toBe(245000000);
        expect(records[0]?.currencyCode).toBe("PYG");
        expect(records[0]?.sourceWriter).toBe("fastapi-integration");
      } finally {
        tsBundle.client.close();
      }
    } finally {
      if (apiProc && !apiProc.killed) {
        apiProc.kill();
      }
    }
  });
});
