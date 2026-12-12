import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import {
  createDatabaseBundle,
  foundationProbeBatches,
  foundationProbeRecords,
  runMigrations
} from "../src/index";

const tempDirs: string[] = [];

function makeTempDbUrl(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ap-db-test-"));
  tempDirs.push(dir);
  return `file:${path.join(dir, "test.db").replace(/\\/g, "/")}`;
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

describe("@automotive-platform/database", () => {
  it("applies Drizzle migrations on an empty database and supports FK + integer money + UTC", async () => {
    const dbUrl = makeTempDbUrl();
    await runMigrations(dbUrl);

    const { client, db } = await createDatabaseBundle({ url: dbUrl });
    try {
      const batchId = "11111111-1111-4111-8111-111111111111";
      const recordId = "22222222-2222-4222-8222-222222222222";
      const nowUtc = "2026-12-11T23:55:00.000Z";

      await db.insert(foundationProbeBatches).values({
        id: batchId,
        label: "Drizzle Unit Probe",
        countryCode: "BR",
        createdAt: nowUtc
      });

      await db.insert(foundationProbeRecords).values({
        id: recordId,
        batchId,
        amountMinor: 14990000,
        currencyCode: "BRL",
        fxRateMicros: 5850000,
        fxQuotedAt: nowUtc,
        recordedAt: nowUtc,
        sourceWriter: "drizzle-ts"
      });

      const rows = await db
        .select()
        .from(foundationProbeRecords)
        .where(eq(foundationProbeRecords.batchId, batchId));

      expect(rows).toHaveLength(1);
      expect(rows[0]?.amountMinor).toBe(14990000);
      expect(rows[0]?.currencyCode).toBe("BRL");
      expect(rows[0]?.recordedAt).toBe(nowUtc);

      // Foreign key constraint must reject orphan records
      await expect(
        db.insert(foundationProbeRecords).values({
          id: "33333333-3333-4333-8333-333333333333",
          batchId: "99999999-9999-4999-8999-999999999999",
          amountMinor: 100,
          currencyCode: "USD",
          recordedAt: nowUtc,
          sourceWriter: "drizzle-ts"
        })
      ).rejects.toThrow();
    } finally {
      client.close();
    }
  });
});
