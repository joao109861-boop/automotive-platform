import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import {
  branches,
  createDatabaseBundle,
  entitlements,
  foundationProbeBatches,
  foundationProbeRecords,
  memberships,
  organizations,
  profiles,
  roles,
  runMigrations,
  user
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

  it("enforces identity, multi-tenant organization, branch, membership, and entitlement constraints", async () => {
    const dbUrl = makeTempDbUrl();
    await runMigrations(dbUrl);

    const { client, db } = await createDatabaseBundle({ url: dbUrl });
    try {
      const now = new Date();
      const nowIso = now.toISOString();

      await db.insert(user).values({
        id: "user-1",
        name: "Maria Silva",
        email: "maria@example.com",
        emailVerified: false,
        createdAt: now,
        updatedAt: now
      });

      await db.insert(roles).values({
        id: "owner",
        scope: "organization",
        description: "Organization owner"
      });

      await db.insert(profiles).values({
        id: "prof-1",
        userId: "user-1",
        profileType: "buyer",
        status: "active",
        displayName: "Maria Silva",
        countryCode: "BR",
        preferredLocale: "pt-BR",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      // Duplicate (user_id, profile_type) must fail
      await expect(
        db.insert(profiles).values({
          id: "prof-dup",
          userId: "user-1",
          profileType: "buyer",
          status: "active",
          displayName: "Maria Dup",
          countryCode: "BR",
          preferredLocale: "pt-BR",
          createdAt: nowIso,
          updatedAt: nowIso
        })
      ).rejects.toThrow();

      // Progressive org without legalName/taxId/commercialAddress
      await db.insert(organizations).values({
        id: "org-1",
        slug: "loja-horizonte",
        orgType: "dealer",
        name: "Loja Horizonte",
        countryCode: "BR",
        verificationStatus: "unverified",
        createdByUserId: "user-1",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(branches).values({
        id: "branch-1",
        organizationId: "org-1",
        name: "Matriz Curitiba",
        countryCode: "BR",
        city: "Curitiba",
        isHeadquarters: true,
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(memberships).values({
        id: "mem-1",
        organizationId: "org-1",
        userId: "user-1",
        roleId: "owner",
        branchId: "branch-1",
        status: "active",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(entitlements).values({
        id: "ent-1",
        subjectType: "organization",
        subjectId: "org-1",
        moduleKey: "dealer_showroom",
        status: "sandbox",
        source: "sandbox_plan",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      const orgMembers = await db
        .select()
        .from(memberships)
        .where(eq(memberships.organizationId, "org-1"));
      expect(orgMembers).toHaveLength(1);
      expect(orgMembers[0]?.roleId).toBe("owner");
    } finally {
      client.close();
    }
  });
});
