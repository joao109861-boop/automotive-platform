import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import {
  addOnProducts,
  aiAgentAssignments,
  aiAgents,
  aiExecutionLogs,
  aiRecommendations,
  b2bOffers,
  branchLocations,
  branchPhysicalVerifications,
  branches,
  conversationMembers,
  conversations,
  createDatabaseBundle,
  creditAccounts,
  creditReservations,
  crmActivities,
  crmContacts,
  crmLeads,
  engines,
  entitlements,
  favorites,
  features,
  foundationProbeBatches,
  foundationProbeRecords,
  generations,
  hierarchyLinks,
  inventoryMovements,
  inventoryPeriods,
  jobRuns,
  listingDrafts,
  listingEvents,
  listingPackages,
  listingPublications,
  listingQrCodes,
  listingShareLinks,
  listings,
  makes,
  manufacturers,
  markets,
  memberScopes,
  memberships,
  modelYears,
  odometerRecords,
  opportunityPreferences,
  opportunityResults,
  orgCustomRoles,
  orgMemberRoles,
  orgRolePermissions,
  organizations,
  ownershipLinks,
  partsCategories,
  partsLeads,
  partsRequests,
  partsSuppliers,
  paymentWebhookEvents,
  photoCaptureSteps,
  planFeatureVersions,
  planFeatures,
  plans,
  platformMessageTemplates,
  profiles,
  roles,
  runMigrations,
  salesRecords,
  scheduledJobs,
  searchEvents,
  sellerAssignmentHistory,
  sellerReviews,
  showroomTemplates,
  storeEvents,
  storeSellers,
  subscriptionAddOns,
  subscriptions,
  transmissions,
  trims,
  trustScores,
  usageCounters,
  user,
  userContactProfiles,
  userVerifications,
  vehicleConfigurations,
  vehicleIdentifiers,
  vehicleModels,
  vehicleTradeIns,
  vehicles,
  verificationBadges,
  verificationDocuments,
  workshops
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

  it("separates Vehicle Master catalog configurations by market and protects physical vehicle identifiers", async () => {
    const dbUrl = makeTempDbUrl();
    await runMigrations(dbUrl);

    const { client, db } = await createDatabaseBundle({ url: dbUrl });
    try {
      const now = new Date();
      const nowIso = now.toISOString();

      await db.insert(user).values({
        id: "owner-1",
        name: "Owner",
        email: "owner@example.com",
        emailVerified: false,
        createdAt: now,
        updatedAt: now
      });

      await db.insert(markets).values([
        { code: "BR", name: "Brasil", defaultSteering: "LHD", unitSystem: "metric" },
        { code: "JP", name: "Japan", defaultSteering: "RHD", unitSystem: "metric" }
      ]);
      await db.insert(manufacturers).values({
        id: "mfr-toyota",
        name: "Toyota Motor Corporation",
        countryCode: "JP",
        createdAt: nowIso
      });
      await db.insert(makes).values({
        id: "make-toyota",
        manufacturerId: "mfr-toyota",
        name: "Toyota",
        slug: "toyota",
        createdAt: nowIso
      });
      await db.insert(vehicleModels).values({
        id: "model-corolla",
        makeId: "make-toyota",
        name: "Corolla",
        slug: "corolla",
        bodyStyle: "sedan",
        createdAt: nowIso
      });
      await db.insert(generations).values({
        id: "gen-e160",
        modelId: "model-corolla",
        code: "E160",
        name: "E160 JDM",
        startYear: 2012,
        endYear: 2020,
        createdAt: nowIso
      });
      await db.insert(modelYears).values({
        id: "my-2019",
        generationId: "gen-e160",
        modelYear: 2019,
        createdAt: nowIso
      });
      await db.insert(trims).values({
        id: "trim-jp-hybrid",
        modelYearId: "my-2019",
        marketCode: "JP",
        name: "Axio Hybrid",
        slug: "axio-hybrid",
        createdAt: nowIso
      });
      await db.insert(engines).values({
        id: "eng-1nz",
        code: "1NZ-FXE",
        displacementCc: 1496,
        cylinders: 4,
        aspiration: "naturally_aspirated",
        fuelType: "hybrid",
        powerKwX10: 740,
        powerHp: 99,
        torqueNm: 111,
        createdAt: nowIso
      });
      await db.insert(transmissions).values({
        id: "tr-ecvt",
        code: "E-CVT-FWD",
        transmissionType: "ecvt",
        gears: null,
        drivetrain: "FWD",
        createdAt: nowIso
      });
      await db.insert(vehicleConfigurations).values({
        id: "cfg-jp-2019",
        trimId: "trim-jp-hybrid",
        marketCode: "JP",
        engineId: "eng-1nz",
        transmissionId: "tr-ecvt",
        bodyStyle: "sedan",
        steeringDefault: "RHD",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(vehicles).values({
        id: "veh-1",
        configurationId: "cfg-jp-2019",
        ownerUserId: "owner-1",
        manufactureYear: 2018,
        modelYear: 2019,
        originMarketCode: "JP",
        saleCountryCode: "PY",
        steeringPosition: "RHD",
        steeringConversionStatus: "original",
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await db.insert(vehicleIdentifiers).values({
        id: "vid-1",
        vehicleId: "veh-1",
        identifierType: "chassis_jdm",
        normalizedHash: "abc123hash",
        maskedValue: "NKE165-****345",
        isIsoStandard: false,
        validationStatus: "valid_non_standard",
        createdAt: nowIso
      });

      // Duplicate (identifier_type, normalized_hash) must fail
      await expect(
        db.insert(vehicleIdentifiers).values({
          id: "vid-dup",
          vehicleId: "veh-1",
          identifierType: "chassis_jdm",
          normalizedHash: "abc123hash",
          maskedValue: "NKE165-****345",
          isIsoStandard: false,
          validationStatus: "valid_non_standard",
          createdAt: nowIso
        })
      ).rejects.toThrow();
    } finally {
      client.close();
    }
  });

  it("enforces AutoStudio drafts, showroom templates, credit account idempotency, and FKs", async () => {
    const dbUrl = makeTempDbUrl();
    await runMigrations(dbUrl);

    const { client, db } = await createDatabaseBundle({ url: dbUrl });
    try {
      const now = new Date();
      const nowIso = now.toISOString();

      await db.insert(user).values({
        id: "studio-user-1",
        name: "Roberto Lima",
        email: "roberto@example.com",
        emailVerified: false,
        createdAt: now,
        updatedAt: now
      });
      await db.insert(markets).values({
        code: "BR",
        name: "Brasil",
        defaultSteering: "LHD",
        unitSystem: "metric"
      });

      await db.insert(vehicles).values({
        id: "studio-veh-1",
        configurationId: null,
        ownerUserId: "studio-user-1",
        manufactureYear: 2023,
        modelYear: 2024,
        originMarketCode: "BR",
        saleCountryCode: "BR",
        steeringPosition: "LHD",
        steeringConversionStatus: "original",
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await db.insert(showroomTemplates).values({
        id: "tpl-neutral",
        slug: "neutral_studio",
        namePt: "Estúdio Neutro",
        nameEs: "Estudio Neutro",
        categoryTagsJson: "[]",
        supportedAnglesJson: "[]",
        paletteTopHex: "#20242A",
        paletteBottomHex: "#15181C",
        floorHex: "#101215",
        accentHex: "#FF6B00",
        licenseStatus: "licensed_internal",
        isActive: true,
        createdAt: nowIso
      });
      await db.insert(photoCaptureSteps).values({
        code: "front_left_34",
        sortOrder: 1,
        isRequired: true,
        angleGroup: "exterior",
        titlePt: "Frontal diagonal esquerda",
        titleEs: "Frontal diagonal izquierda",
        guidePt: "Enquadre 3/4 dianteiro esquerdo",
        guideEs: "Encuadre 3/4 delantero izquierdo",
        silhouetteKey: "front_left_34"
      });
      await db.insert(listingDrafts).values({
        id: "draft-1",
        vehicleId: "studio-veh-1",
        ownerUserId: "studio-user-1",
        title: "Rascunho Corolla 2024",
        status: "draft",
        currencyCode: "BRL",
        selectedTemplateId: "tpl-neutral",
        autoSavedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await db.insert(creditAccounts).values({
        id: "acct-1",
        ownerType: "user",
        ownerId: "studio-user-1",
        availableCredits: 25,
        reservedCredits: 0,
        isSandbox: true,
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await db.insert(creditReservations).values({
        id: "res-1",
        accountId: "acct-1",
        idempotencyKey: "idem-job-1",
        amountCredits: 2,
        status: "reserved",
        reason: "showroom_compose",
        referenceType: "processing_job",
        referenceId: "job-1",
        createdAt: nowIso
      });

      // Duplicate idempotency_key on credit_reservations must fail
      await expect(
        db.insert(creditReservations).values({
          id: "res-2",
          accountId: "acct-1",
          idempotencyKey: "idem-job-1",
          amountCredits: 2,
          status: "reserved",
          reason: "showroom_compose",
          referenceType: "processing_job",
          referenceId: "job-2",
          createdAt: nowIso
        })
      ).rejects.toThrow();

      // Etapa 06 Marketplace FKs & unique (userId, listingId) / idempotencyKey
      await db.insert(listingPackages).values({
        id: "pkg-priv-30",
        code: "sandbox_private_30d",
        sellerScope: "private_seller",
        namePt: "Pacote Particular 30d (Sandbox)",
        nameEs: "Paquete Particular 30d (Sandbox)",
        durationDays: 30,
        isSandbox: true,
        isActive: true,
        createdAt: nowIso
      });
      await db.insert(listings).values({
        id: "lst-1",
        draftId: "draft-1",
        vehicleId: "studio-veh-1",
        configurationId: null,
        ownerUserId: "studio-user-1",
        organizationId: null,
        sellerProfileType: "private_seller",
        slug: "corolla-2024-sandbox",
        title: "Corolla 2024 Sandbox",
        description: "Anúncio de prova Drizzle Marketplace",
        status: "published",
        countryCode: "BR",
        regionLabel: "Zona Sul SP",
        city: "São Paulo",
        approximateLocationOnly: true,
        acceptsExchange: false,
        publishedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await db.insert(listingPublications).values({
        id: "pub-1",
        listingId: "lst-1",
        packageId: "pkg-priv-30",
        actorUserId: "studio-user-1",
        idempotencyKey: "idem-pub-1",
        isSandbox: true,
        startedAt: nowIso,
        createdAt: nowIso
      });
      await db.insert(favorites).values({
        id: "fav-1",
        userId: "studio-user-1",
        listingId: "lst-1",
        createdAt: nowIso
      });
      await expect(
        db.insert(favorites).values({
          id: "fav-dup",
          userId: "studio-user-1",
          listingId: "lst-1",
          createdAt: nowIso
        })
      ).rejects.toThrow();

      await db.insert(plans).values({
        code: "pro_test_monthly",
        name: "PRO Test Monthly",
        targetProfileType: "independent_pro",
        billingCycle: "monthly",
        amountMinor: 19900,
        currencyCode: "BRL",
        unlimitedListings: true,
        aiCreditsMonthlyAllowance: 25,
        isSandbox: true,
        isActive: true,
        createdAt: nowIso
      });
      await db.insert(subscriptions).values({
        id: "sub-test-1",
        userId: "studio-user-1",
        planCode: "pro_test_monthly",
        status: "active",
        startsAt: nowIso,
        expiresAt: nowIso,
        isSandbox: true,
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await db.insert(paymentWebhookEvents).values({
        id: "wh-1",
        provider: "sandbox_mock",
        providerEventId: "evt_sandbox_uniq_1",
        eventType: "payment.succeeded",
        signatureValid: true,
        payloadJson: "{}",
        processedAt: nowIso
      });
      await expect(
        db.insert(paymentWebhookEvents).values({
          id: "wh-2",
          provider: "sandbox_mock",
          providerEventId: "evt_sandbox_uniq_1",
          eventType: "payment.succeeded",
          signatureValid: true,
          payloadJson: "{}",
          processedAt: nowIso
        })
      ).rejects.toThrow();

      await db.insert(conversations).values({
        id: "conv-1",
        listingId: "lst-1",
        buyerUserId: "studio-user-1",
        sellerUserId: "studio-user-1",
        subject: "Proposta",
        status: "open",
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await db.insert(conversationMembers).values({
        id: "cm-1",
        conversationId: "conv-1",
        userId: "studio-user-1",
        roleInConversation: "buyer",
        joinedAt: nowIso
      });
      await expect(
        db.insert(conversationMembers).values({
          id: "cm-2",
          conversationId: "conv-1",
          userId: "studio-user-1",
          roleInConversation: "seller",
          joinedAt: nowIso
        })
      ).rejects.toThrow();

      await db.insert(ownershipLinks).values({
        id: "own-1",
        vehicleId: "studio-veh-1",
        ownerUserId: "studio-user-1",
        startedAt: nowIso,
        isCurrent: true,
        createdAt: nowIso
      });
      await db.insert(odometerRecords).values({
        id: "odo-1",
        vehicleId: "studio-veh-1",
        recordedByUserId: "studio-user-1",
        readingKm: 25000,
        recordedAt: nowIso,
        evidenceLevel: "declared",
        sourceLabel: "Painel",
        rollbackReviewFlagged: false,
        createdAt: nowIso
      });
      await db.insert(organizations).values({
        id: "org-ws-1",
        slug: "oficina-db-1",
        orgType: "workshop",
        name: "Oficina DB Test",
        countryCode: "BR",
        createdByUserId: "studio-user-1",
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await db.insert(workshops).values({
        id: "ws-1",
        organizationId: "org-ws-1",
        ownerUserId: "studio-user-1",
        name: "Oficina DB Test",
        countryCode: "BR",
        city: "Curitiba",
        regionLabel: "Centro",
        providerCategoriesJson: '["mechanics"]',
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await expect(
        db.insert(workshops).values({
          id: "ws-dup",
          organizationId: "org-ws-1",
          ownerUserId: "studio-user-1",
          name: "Duplicate Workshop Org",
          countryCode: "BR",
          city: "Curitiba",
          regionLabel: "Centro",
          providerCategoriesJson: '["mechanics"]',
          createdAt: nowIso,
          updatedAt: nowIso
        })
      ).rejects.toThrow();

      await db.insert(partsCategories).values({
        code: "filters_fluids",
        namePt: "Filtros e Fluidos",
        nameEs: "Filtros y Fluidos"
      });
      await db.insert(organizations).values({
        id: "org-ps-1",
        slug: "autopecas-db-1",
        orgType: "parts_supplier",
        name: "Autopeças DB Test",
        countryCode: "BR",
        createdByUserId: "studio-user-1",
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await db.insert(partsSuppliers).values({
        id: "sup-1",
        organizationId: "org-ps-1",
        ownerUserId: "studio-user-1",
        name: "Autopeças DB Test",
        countryCode: "BR",
        city: "Curitiba",
        regionLabel: "Centro",
        deliveryModesJson: '["pickup","local_delivery"]',
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await expect(
        db.insert(partsSuppliers).values({
          id: "sup-dup",
          organizationId: "org-ps-1",
          ownerUserId: "studio-user-1",
          name: "Duplicate Org Supplier",
          countryCode: "BR",
          city: "Curitiba",
          regionLabel: "Centro",
          deliveryModesJson: '["pickup"]',
          createdAt: nowIso,
          updatedAt: nowIso
        })
      ).rejects.toThrow();
      await db.insert(partsRequests).values({
        id: "pr-1",
        requesterUserId: "studio-user-1",
        categoryCode: "filters_fluids",
        partQuery: "Filtro de óleo 90915-YZZN1",
        vehicleSummary: "Corolla Hybrid 2023",
        countryCode: "BR",
        city: "Curitiba",
        idempotencyKey: "pr-idem-db-1",
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await db.insert(partsLeads).values({
        id: "pl-1",
        partsRequestId: "pr-1",
        supplierId: "sup-1",
        deliveredAt: nowIso
      });
      await expect(
        db.insert(partsLeads).values({
          id: "pl-dup",
          partsRequestId: "pr-1",
          supplierId: "sup-1",
          deliveredAt: nowIso
        })
      ).rejects.toThrow();
    } finally {
      client.close();
    }
  });

  it("enforces Marco 1 verifications, unique badges, trade-ins, and event tracking tables", async () => {
    const dbUrl = makeTempDbUrl();
    await runMigrations(dbUrl);

    const { client, db } = await createDatabaseBundle({ url: dbUrl });
    try {
      const now = new Date();
      const nowIso = now.toISOString();

      await db.insert(user).values({
        id: "marco1-user-1",
        name: "Ana Costa",
        email: "ana.marco1@example.com",
        emailVerified: false,
        createdAt: now,
        updatedAt: now
      });

      await db.insert(userContactProfiles).values({
        userId: "marco1-user-1",
        phoneE164: "+5541999990001",
        city: "Curitiba",
        countryCode: "BR",
        canonicalProfileCode: "INDIVIDUAL",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(userVerifications).values({
        id: "verif-1",
        userId: "marco1-user-1",
        channelOrKind: "personal_identity",
        status: "in_review",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(verificationDocuments).values({
        id: "vdoc-1",
        verificationId: "verif-1",
        userId: "marco1-user-1",
        documentKind: "government_id_front",
        storageKey: "private/verif/vdoc-1.png",
        mimeType: "image/png",
        sha256Hex: "abc123",
        status: "uploaded",
        createdAt: nowIso
      });

      await db.insert(verificationBadges).values({
        id: "badge-1",
        subjectType: "user",
        subjectId: "marco1-user-1",
        badgeCode: "email_confirmed",
        status: "active",
        grantedAt: nowIso
      });

      await expect(
        db.insert(verificationBadges).values({
          id: "badge-dup",
          subjectType: "user",
          subjectId: "marco1-user-1",
          badgeCode: "email_confirmed",
          status: "active",
          grantedAt: nowIso
        })
      ).rejects.toThrow();

      await db.insert(vehicleTradeIns).values({
        id: "ti-1",
        userId: "marco1-user-1",
        title: "Honda Fit EXL 2019",
        makeModelSummary: "Honda Fit EXL 1.5",
        modelYear: 2019,
        odometerKm: 58000,
        conditionNotes: "Revisado em concessionária",
        estimatedValueMinor: 7800000,
        currencyCode: "BRL",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(searchEvents).values({
        id: "se-1",
        actorUserId: "marco1-user-1",
        queryText: "SUV híbrido",
        filtersJson: '{"countryCode":"BR"}',
        resultsCount: 0,
        isZeroResults: true,
        searchMode: "structured",
        countryCode: "BR",
        createdAt: nowIso
      });

      const savedTradeIns = await db
        .select()
        .from(vehicleTradeIns)
        .where(eq(vehicleTradeIns.userId, "marco1-user-1"));
      expect(savedTradeIns).toHaveLength(1);
    } finally {
      client.close();
    }
  });

  it("enforces Marco 2 branch maps, physical verifications, org RBAC hierarchy, and plan matrix tables", async () => {
    const dbUrl = makeTempDbUrl();
    await runMigrations(dbUrl);

    const { client, db } = await createDatabaseBundle({ url: dbUrl });
    try {
      const now = new Date();
      const nowIso = now.toISOString();

      await db.insert(user).values({
        id: "m2-owner",
        name: "Roberto Lima",
        email: "roberto.m2@example.com",
        emailVerified: true,
        createdAt: now,
        updatedAt: now
      });

      await db.insert(organizations).values({
        id: "m2-org-1",
        slug: "m2-motors",
        orgType: "dealer",
        name: "M2 Motors",
        countryCode: "BR",
        createdByUserId: "m2-owner",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(branches).values({
        id: "m2-branch-1",
        organizationId: "m2-org-1",
        name: "Matriz SP",
        countryCode: "BR",
        city: "São Paulo",
        isHeadquarters: true,
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(branchLocations).values({
        branchId: "m2-branch-1",
        latitude: -23.55052,
        longitude: -46.633308,
        formattedAddress: "Av. Paulista, 1000 - São Paulo, BR",
        city: "São Paulo",
        stateRegion: "SP",
        countryCode: "BR",
        geocodeSource: "manual_pin",
        pinConfirmedAt: nowIso,
        confirmedByUserId: "m2-owner",
        updatedAt: nowIso
      });

      await db.insert(branchPhysicalVerifications).values({
        id: "bpv-1",
        branchId: "m2-branch-1",
        organizationId: "m2-org-1",
        submittedByUserId: "m2-owner",
        responsibleUserId: "m2-owner",
        status: "pending",
        facadePhotoKey: "evidence/facade-1.jpg",
        locationPinConfirmed: true,
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(roles).values({ id: "owner", scope: "organization", description: "Owner" });
      await db.insert(memberships).values({
        id: "m2-mem-1",
        organizationId: "m2-org-1",
        userId: "m2-owner",
        roleId: "owner",
        status: "active",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(orgCustomRoles).values({
        id: "m2-role-custom",
        organizationId: "m2-org-1",
        code: "supervisor_loja",
        name: "Supervisor de Loja",
        description: "Supervisão local",
        isSystem: false,
        isActive: true,
        rankLevel: 70,
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(orgRolePermissions).values({
        roleId: "m2-role-custom",
        permissionKey: "inventory.view"
      });

      await db.insert(orgMemberRoles).values({
        membershipId: "m2-mem-1",
        orgRoleId: "m2-role-custom"
      });

      await db.insert(memberScopes).values({
        id: "m2-scope-1",
        membershipId: "m2-mem-1",
        organizationId: "m2-org-1",
        scopeType: "branch",
        branchId: "m2-branch-1",
        createdAt: nowIso
      });

      await db.insert(hierarchyLinks).values({
        id: "m2-hier-1",
        organizationId: "m2-org-1",
        subordinateMembershipId: "m2-mem-1",
        supervisorMembershipId: "m2-mem-1",
        createdByUserId: "m2-owner",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await expect(
        db.insert(hierarchyLinks).values({
          id: "m2-hier-dup",
          organizationId: "m2-org-1",
          subordinateMembershipId: "m2-mem-1",
          supervisorMembershipId: "m2-mem-1",
          createdAt: nowIso,
          updatedAt: nowIso
        })
      ).rejects.toThrow();

      await db.insert(plans).values({
        code: "individual_free",
        name: "Particular Gratuito",
        targetProfileType: "private_seller",
        billingCycle: "monthly",
        amountMinor: 0,
        currencyCode: "BRL",
        unlimitedListings: false,
        aiCreditsMonthlyAllowance: 0,
        createdAt: nowIso
      });

      await db.insert(features).values({
        key: "free_individual_listing",
        category: "anuncios",
        namePt: "Anúncio Particular Gratuito",
        nameEs: "Aviso Particular Gratuito",
        valueType: "quota",
        createdAt: nowIso
      });

      await db.insert(planFeatures).values({
        id: "pf-1",
        planCode: "individual_free",
        featureKey: "free_individual_listing",
        accessMode: "quota",
        quotaLimit: 1,
        isPublicVisible: true,
        effectivePolicy: "immediate",
        versionNumber: 1,
        updatedAt: nowIso
      });

      await db.insert(planFeatureVersions).values({
        id: "pfv-1",
        planCode: "individual_free",
        featureKey: "free_individual_listing",
        versionNumber: 1,
        newJson: '{"accessMode":"quota","quotaLimit":1}',
        effectivePolicy: "immediate",
        changedByUserId: "m2-owner",
        reason: "Initial seed",
        createdAt: nowIso
      });

      await db.insert(addOnProducts).values({
        code: "addon_extra_listing",
        namePt: "Anúncio Extra",
        nameEs: "Aviso Extra",
        featureKey: "free_individual_listing",
        quotaIncrement: 1,
        amountMinor: 4900,
        currencyCode: "BRL",
        createdAt: nowIso
      });

      await db.insert(subscriptions).values({
        id: "sub-m2-1",
        userId: "m2-owner",
        planCode: "individual_free",
        status: "active",
        startsAt: nowIso,
        expiresAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(subscriptionAddOns).values({
        id: "sub-addon-1",
        subscriptionId: "sub-m2-1",
        addOnCode: "addon_extra_listing",
        quantity: 2,
        status: "active",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(usageCounters).values({
        id: "uc-1",
        subjectType: "user",
        subjectId: "m2-owner",
        featureKey: "free_individual_listing",
        periodKey: "2026-12",
        usedCount: 1,
        updatedAt: nowIso
      });

      const savedLocations = await db
        .select()
        .from(branchLocations)
        .where(eq(branchLocations.branchId, "m2-branch-1"));
      expect(savedLocations).toHaveLength(1);
    } finally {
      client.close();
    }
  });

  it("enforces Marco 3 inventory periods, movements, sales records, store events, and CRM WhatsApp tables", async () => {
    const dbUrl = makeTempDbUrl();
    await runMigrations(dbUrl);

    const { client, db } = await createDatabaseBundle({ url: dbUrl });
    try {
      const now = new Date();
      const nowIso = "2026-12-01T10:00:00.000Z";

      await db.insert(user).values({
        id: "m3-owner",
        name: "Luciana Dealer",
        email: "luciana.m3@example.com",
        emailVerified: true,
        createdAt: now,
        updatedAt: now
      });

      await db.insert(markets).values({
        code: "BR",
        name: "Brasil",
        defaultSteering: "left",
        unitSystem: "metric"
      });

      await db.insert(organizations).values({
        id: "m3-org-1",
        slug: "m3-motors",
        orgType: "dealer",
        name: "M3 Motors",
        countryCode: "BR",
        createdByUserId: "m3-owner",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(branches).values({
        id: "m3-branch-1",
        organizationId: "m3-org-1",
        name: "Matriz M3",
        countryCode: "BR",
        city: "Curitiba",
        isHeadquarters: true,
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(vehicles).values({
        id: "m3-veh-1",
        ownerUserId: "m3-owner",
        organizationId: "m3-org-1",
        manufactureYear: 2022,
        modelYear: 2023,
        originMarketCode: "BR",
        saleCountryCode: "BR",
        steeringPosition: "left",
        steeringConversionStatus: "original",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(inventoryPeriods).values({
        id: "m3-per-1",
        organizationId: "m3-org-1",
        ownerUserId: "m3-owner",
        branchId: "m3-branch-1",
        vehicleId: "m3-veh-1",
        cycleNumber: 1,
        stockCategory: "owned",
        stockStatus: "in_stock",
        stockEntryAt: nowIso,
        acquisitionCostMinor: 9000000,
        askingPriceMinor: 11200000,
        currencyCode: "BRL",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(inventoryMovements).values({
        id: "m3-mov-1",
        periodId: "m3-per-1",
        organizationId: "m3-org-1",
        branchId: "m3-branch-1",
        vehicleId: "m3-veh-1",
        movementType: "entry",
        occurredAt: nowIso,
        actorUserId: "m3-owner",
        createdAt: nowIso
      });

      await db.insert(crmContacts).values({
        id: "m3-contact-1",
        organizationId: "m3-org-1",
        ownerUserId: "m3-owner",
        name: "Felipe Interessado",
        phoneE164: "+5541999112233",
        city: "Curitiba",
        countryCode: "BR",
        originChannel: "whatsapp",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(crmLeads).values({
        id: "m3-lead-1",
        organizationId: "m3-org-1",
        branchId: "m3-branch-1",
        ownerUserId: "m3-owner",
        contactId: "m3-contact-1",
        vehicleId: "m3-veh-1",
        stage: "interest",
        currencyCode: "BRL",
        lastActivityAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(crmActivities).values({
        id: "m3-act-1",
        leadId: "m3-lead-1",
        organizationId: "m3-org-1",
        actorUserId: "m3-owner",
        activityType: "whatsapp_click",
        summary: "Clique no botão WhatsApp registrado como intenção",
        createdAt: nowIso
      });

      await db.insert(salesRecords).values({
        id: "m3-sale-1",
        organizationId: "m3-org-1",
        branchId: "m3-branch-1",
        ownerUserId: "m3-owner",
        periodId: "m3-per-1",
        leadId: "m3-lead-1",
        vehicleId: "m3-veh-1",
        saleAt: "2026-12-11T10:00:00.000Z",
        salePriceMinor: 11000000,
        acquisitionCostMinor: 9000000,
        currencyCode: "BRL",
        physicalExitConfirmed: false,
        createdAt: "2026-12-11T10:00:00.000Z"
      });

      await db.insert(storeEvents).values({
        id: "m3-se-1",
        organizationId: "m3-org-1",
        branchId: "m3-branch-1",
        eventType: "store_view",
        sourceChannel: "web",
        countryCode: "BR",
        createdAt: nowIso
      });

      const savedPeriods = await db
        .select()
        .from(inventoryPeriods)
        .where(eq(inventoryPeriods.organizationId, "m3-org-1"));
      expect(savedPeriods).toHaveLength(1);
    } finally {
      client.close();
    }
  });

  it("persists Marco 4 B2B, Radar IA, reputation, trust score and AI agent tables", async () => {
    const dbUrl = makeTempDbUrl();
    await runMigrations(dbUrl);
    const { client, db } = await createDatabaseBundle({ url: dbUrl });
    const nowIso = "2026-12-12T10:00:00.000Z";

    try {
      await db.insert(user).values({
        id: "m4-owner",
        name: "Owner M4",
        email: "m4@example.com",
        emailVerified: true,
        createdAt: new Date(nowIso),
        updatedAt: new Date(nowIso)
      });

      await db.insert(markets).values({
        code: "BR",
        name: "Brasil",
        defaultSteering: "left",
        unitSystem: "metric"
      });

      await db.insert(organizations).values({
        id: "m4-org-1",
        name: "AutoM4",
        slug: "autom4",
        orgType: "dealer",
        createdByUserId: "m4-owner",
        countryCode: "BR",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(vehicles).values({
        id: "m4-veh-1",
        ownerUserId: "m4-owner",
        organizationId: "m4-org-1",
        manufactureYear: 2021,
        modelYear: 2022,
        originMarketCode: "BR",
        saleCountryCode: "BR",
        steeringPosition: "left",
        steeringConversionStatus: "original",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(b2bOffers).values({
        id: "m4-b2b-1",
        organizationId: "m4-org-1",
        ownerUserId: "m4-owner",
        vehicleId: "m4-veh-1",
        visibility: "network_verified",
        b2bPriceMinor: 8400000,
        currencyCode: "BRL",
        status: "active",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(opportunityPreferences).values({
        id: "m4-pref-1",
        userId: "m4-owner",
        organizationId: "m4-org-1",
        isEnabled: true,
        targetCountriesJson: '["BR","PY"]',
        targetMakesJson: '["Toyota"]',
        targetModelsJson: '["Corolla"]',
        currencyCode: "BRL",
        minEstimatedMarginPct: 12.0,
        timezone: "America/Sao_Paulo",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(scheduledJobs).values({
        id: "m4-job-1",
        jobType: "DAILY_AI_OPPORTUNITY_SCAN",
        beneficiaryUserId: "m4-owner",
        organizationId: "m4-org-1",
        status: "active",
        cronExpression: "0 7 * * *",
        timezone: "America/Sao_Paulo",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(jobRuns).values({
        id: "m4-run-1",
        scheduledJobId: "m4-job-1",
        jobType: "DAILY_AI_OPPORTUNITY_SCAN",
        beneficiaryUserId: "m4-owner",
        localDateKey: "2026-12-12",
        status: "completed",
        attempts: 1,
        maxAttempts: 3,
        createdAt: nowIso
      });

      await db.insert(opportunityResults).values({
        id: "m4-res-1",
        jobRunId: "m4-run-1",
        beneficiaryUserId: "m4-owner",
        organizationId: "m4-org-1",
        localDateKey: "2026-12-12",
        vehicleId: "m4-veh-1",
        b2bOfferId: "m4-b2b-1",
        title: "Toyota Corolla B2B",
        sanitizedSummary: "Margem estimada acima de 12%",
        marketAvgPriceMinor: 9800000,
        offerPriceMinor: 8400000,
        estimatedProfitMinor: 1400000,
        estimatedMarginPct: 16.67,
        currencyCode: "BRL",
        ipdScore: 1.5,
        confidenceScore: 0.88,
        status: "new",
        requiresHumanApproval: true,
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(sellerReviews).values({
        id: "m4-rev-1",
        subjectType: "organization",
        subjectId: "m4-org-1",
        reviewerUserId: "m4-owner",
        rating: 5,
        comment: "Excelente atendimento.",
        status: "published",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(trustScores).values({
        id: "m4-ts-1",
        subjectType: "organization",
        subjectId: "m4-org-1",
        score: 82.5,
        identityVerifiedComponent: 30,
        physicalBranchComponent: 20,
        reviewAverageComponent: 25,
        reviewCount: 1,
        responseHistoryComponent: 7.5,
        breakdownJson: '{"formula":"independent_of_plans_no_corp_docs"}',
        computedAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(aiAgents).values({
        id: "m4-agent-1",
        code: "acquisition_analyst",
        name: "Analista de Aquisição",
        description: "Avalia margem de compra B2B",
        category: "acquisition",
        minTier: "pro",
        isEnabled: true,
        defaultPromptTemplate: "Analise compra B2B",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(aiAgentAssignments).values({
        id: "m4-assign-1",
        agentId: "m4-agent-1",
        userId: "m4-owner",
        organizationId: "m4-org-1",
        isActive: true,
        assignedAt: nowIso
      });

      await db.insert(aiRecommendations).values({
        id: "m4-rec-1",
        agentId: "m4-agent-1",
        userId: "m4-owner",
        organizationId: "m4-org-1",
        subjectType: "b2b_offer",
        subjectId: "m4-b2b-1",
        recommendationTitle: "Revisar compra B2B",
        recommendationBody: "Recomendação consultiva pendente de aprovação.",
        requiresHumanApproval: true,
        status: "pending_review",
        createdAt: nowIso
      });

      await db.insert(aiExecutionLogs).values({
        id: "m4-log-1",
        agentId: "m4-agent-1",
        userId: "m4-owner",
        organizationId: "m4-org-1",
        dateKey: "2026-12-12",
        inputSanitized: "avaliar corolla",
        outputSummary: "Compra atrativa mediante inspeção presencial",
        quotaUsedAfter: 1,
        quotaLimit: 5,
        requiresHumanApproval: true,
        status: "completed",
        createdAt: nowIso
      });

      const savedOffers = await db
        .select()
        .from(b2bOffers)
        .where(eq(b2bOffers.organizationId, "m4-org-1"));
      const savedResults = await db
        .select()
        .from(opportunityResults)
        .where(eq(opportunityResults.beneficiaryUserId, "m4-owner"));
      expect(savedOffers).toHaveLength(1);
      expect(savedResults).toHaveLength(1);
    } finally {
      client.close();
    }
  });

  it("enforces QR Code, share links, store sellers, assignment history, and message templates", async () => {
    const dbUrl = makeTempDbUrl();
    await runMigrations(dbUrl);
    const { client, db } = await createDatabaseBundle({ url: dbUrl });
    try {
      const nowIso = "2026-12-12T18:00:00.000Z";
      await db.insert(user).values({
        id: "qr-owner",
        name: "Owner QR",
        email: "owner-qr@example.com",
        emailVerified: true,
        createdAt: new Date(nowIso),
        updatedAt: new Date(nowIso)
      });
      await db.insert(organizations).values({
        id: "qr-org-1",
        slug: "qr-org-1",
        orgType: "dealer",
        name: "Auto QR Store",
        countryCode: "BR",
        commercialWhatsapp: "+5511999990000",
        createdByUserId: "qr-owner",
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await db.insert(branches).values({
        id: "qr-branch-1",
        organizationId: "qr-org-1",
        name: "Matriz SP",
        countryCode: "BR",
        city: "São Paulo",
        commercialWhatsapp: "+5511988880000",
        status: "active",
        isHeadquarters: true,
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await db.insert(storeSellers).values({
        id: "qr-seller-1",
        organizationId: "qr-org-1",
        branchId: "qr-branch-1",
        fullName: "Carlos Silva",
        displayName: "Carlos Vendas",
        email: "carlos@autoqr.test",
        phoneCountryCode: "+55",
        phoneE164: "+5511977771111",
        whatsappE164: "+5511977771111",
        jobTitle: "Consultor Comercial",
        invitationStatus: "not_invited",
        status: "active",
        availabilityStatus: "available",
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(markets).values({
        code: "BR",
        name: "Brasil",
        defaultSteering: "left",
        unitSystem: "metric"
      });

      await db.insert(vehicles).values({
        id: "qr-veh-1",
        ownerUserId: "qr-owner",
        organizationId: "qr-org-1",
        originMarketCode: "BR",
        saleCountryCode: "BR",
        manufactureYear: 2023,
        modelYear: 2024,
        steeringPosition: "left",
        steeringConversionStatus: "original",
        currentOdometerKm: 18500,
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await db.insert(listingDrafts).values({
        id: "qr-draft-1",
        vehicleId: "qr-veh-1",
        ownerUserId: "qr-owner",
        organizationId: "qr-org-1",
        title: "Corolla XEi 2024",
        status: "ready",
        autoSavedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await db.insert(listings).values({
        id: "qr-lst-1",
        draftId: "qr-draft-1",
        vehicleId: "qr-veh-1",
        ownerUserId: "qr-owner",
        organizationId: "qr-org-1",
        branchId: "qr-branch-1",
        publicId: "AF-QR2024A",
        responsibleSellerId: "qr-seller-1",
        stockCode: "STK-01",
        sellerProfileType: "dealer",
        slug: "corolla-xei-2024-afqr",
        title: "Corolla XEi 2024",
        description: "Veículo revisado com garantia de procedência.",
        status: "published",
        countryCode: "BR",
        regionLabel: "São Paulo",
        city: "São Paulo",
        publishedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso
      });

      await db.insert(listingShareLinks).values({
        id: "qr-share-1",
        listingId: "qr-lst-1",
        publicToken: "tok_qr_001",
        source: "qr_vehicle",
        sellerId: "qr-seller-1",
        createdByUserId: "qr-owner",
        status: "active",
        createdAt: nowIso
      });
      await db.insert(listingQrCodes).values({
        id: "qr-code-1",
        listingId: "qr-lst-1",
        shareLinkId: "qr-share-1",
        qrType: "vehicle_windshield",
        status: "active",
        createdAt: nowIso,
        updatedAt: nowIso
      });
      await db.insert(sellerAssignmentHistory).values({
        id: "qr-hist-1",
        listingId: "qr-lst-1",
        organizationId: "qr-org-1",
        newSellerId: "qr-seller-1",
        changedByUserId: "qr-owner",
        changeReason: "initial_publish",
        assignedAt: nowIso
      });
      await db.insert(platformMessageTemplates).values({
        id: "qr-tpl-1",
        templateKey: "whatsapp_listing_contact",
        locale: "pt-BR",
        bodyTemplate: "Olá, [Nome do vendedor]! Tenho interesse no [Marca] [Modelo].",
        updatedAt: nowIso
      });

      // Unique publicToken constraint
      await expect(
        db.insert(listingShareLinks).values({
          id: "qr-share-dup",
          listingId: "qr-lst-1",
          publicToken: "tok_qr_001",
          source: "whatsapp",
          createdAt: nowIso
        })
      ).rejects.toThrow();

      const sellers = await db
        .select()
        .from(storeSellers)
        .where(eq(storeSellers.organizationId, "qr-org-1"));
      const qrs = await db
        .select()
        .from(listingQrCodes)
        .where(eq(listingQrCodes.listingId, "qr-lst-1"));
      expect(sellers).toHaveLength(1);
      expect(qrs).toHaveLength(1);
    } finally {
      client.close();
    }
  });
});
