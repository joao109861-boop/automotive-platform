import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import {
  branches,
  conversationMembers,
  conversations,
  createDatabaseBundle,
  creditAccounts,
  creditReservations,
  engines,
  entitlements,
  favorites,
  foundationProbeBatches,
  foundationProbeRecords,
  generations,
  listingDrafts,
  listingEvents,
  listingPackages,
  listingPublications,
  listings,
  makes,
  manufacturers,
  markets,
  memberships,
  modelYears,
  odometerRecords,
  organizations,
  ownershipLinks,
  partsCategories,
  partsLeads,
  partsRequests,
  partsSuppliers,
  paymentWebhookEvents,
  photoCaptureSteps,
  plans,
  profiles,
  roles,
  runMigrations,
  searchEvents,
  showroomTemplates,
  subscriptions,
  transmissions,
  trims,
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
});
