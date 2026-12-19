import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const EVIDENCE_DIR = path.resolve(process.cwd(), "docs/evidence/etapa-08");

test.describe("Etapa 08 — AutoPassport, Minha Garagem e AutoService E2E", () => {
  test("manages AutoPassport, detects non-accusatory odometer drop, projects severe maintenance, collects workshop quotes, completes appointment into passport, and enforces IDOR", async ({
    browser
  }) => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    const suffix = String(Date.now()).slice(-6);

    const contextA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageA = await contextA.newPage();
    const consoleErrorsA: string[] = [];
    pageA.on("console", (msg) => {
      if (msg.type() === "error") consoleErrorsA.push(msg.text());
    });

    // 1. Register Owner A and create physical vehicle linked to Corolla BR Hybrid
    await pageA.goto("/auth/register", { waitUntil: "networkidle" });
    await pageA.getByTestId("register-name-input").fill("Beatriz Rocha");
    await pageA.getByTestId("register-email-input").fill(`garage.owner.${suffix}@example.com`);
    await pageA.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageA.getByTestId("register-terms-checkbox").check();
    await pageA.getByTestId("register-submit-btn").click();
    await pageA.waitForURL("**/app");

    await pageA.getByTestId("hub-vehicles-link").click();
    await pageA.waitForURL("**/app/vehicles");
    await pageA
      .getByTestId("vehicle-config-select")
      .selectOption("cfg-toyota-corolla-br-2023-hybrid");
    await pageA.getByTestId("vehicle-id-type-select").selectOption("chassis_jdm");
    await pageA.getByTestId("vehicle-id-value-input").fill(`ZWE211-4${suffix}`);
    await pageA.getByTestId("vehicle-odometer-input").fill("45000");
    await pageA.getByTestId("vehicle-submit-btn").click();
    const firstVehicleTestId = await pageA
      .locator('[data-testid^="vehicle-item-"]')
      .first()
      .getAttribute("data-testid");
    const vehicleId = firstVehicleTestId!.replace("vehicle-item-", "");

    // 2. Open /app/garage -> verify unconfirmed maintenance, severe usage toggle & rollback alert
    await pageA.goto("/app/garage", { waitUntil: "networkidle" });
    await expect(pageA.getByTestId("plan-rule-oil_filters")).toContainText(
      "Não confirmada (sem prova)"
    );

    await pageA.getByTestId("plan-severe-usage-checkbox").check();
    await pageA.getByTestId("plan-recalc-btn").click();
    await expect(pageA.getByTestId("plan-rule-oil_filters")).toContainText("5000 km");

    await pageA.getByTestId("odometer-reading-input").fill("28000");
    await pageA.getByTestId("odometer-submit-btn").click();
    await expect(pageA.getByTestId("garage-status-msg")).toContainText("AutoPassport");

    await pageA.getByTestId("odometer-reading-input").fill("24000");
    await pageA.getByTestId("odometer-submit-btn").click();
    await expect(pageA.getByTestId("passport-rollback-alert")).toContainText(
      "sem acusação automática de fraude"
    );

    // 3. Create service request for workshops
    await pageA.getByTestId("sr-title-input").fill(`Revisão Híbrida ${suffix}`);
    await pageA.getByTestId("sr-submit-btn").click();
    await expect(pageA.getByTestId("garage-status-msg")).toContainText("Solicitação aberta");

    // 4. Register Workshop B, create workshop org, register in /app/workshops, and quote request
    const contextB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageB = await contextB.newPage();
    const consoleErrorsB: string[] = [];
    pageB.on("console", (msg) => {
      if (msg.type() === "error") consoleErrorsB.push(msg.text());
    });

    await pageB.goto("/auth/register", { waitUntil: "networkidle" });
    await pageB.getByTestId("register-name-input").fill("Oficina Batel Híbridos");
    await pageB.getByTestId("register-email-input").fill(`workshop.b.${suffix}@example.com`);
    await pageB.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageB.getByTestId("register-terms-checkbox").check();
    await pageB.getByTestId("register-submit-btn").click();
    await pageB.waitForURL("**/app");

    // IDOR: Workshop B cannot read Owner A's AutoPassport (403)
    const idorPassRes = await pageB.request.get(`/api/garage/vehicles/${vehicleId}/passport`);
    expect(idorPassRes.status()).toBe(403);

    await pageB.getByTestId("activate-profile-select").selectOption("workshop");
    await pageB.getByTestId("activate-profile-submit").click();
    await expect(pageB.getByTestId("active-profile-workshop")).toBeVisible();

    await pageB.getByTestId("create-org-type-select").selectOption("workshop");
    await pageB.getByTestId("create-org-name-input").fill(`AutoTech Batel ${suffix}`);
    await pageB.getByTestId("create-org-address-input").fill("Av. Batel, 780");
    await pageB.getByTestId("create-org-submit").click();
    await expect(pageB.locator('[data-testid^="org-card-"]').first()).toBeVisible();

    await pageB.getByTestId("hub-workshops-link").click();
    await pageB.waitForURL("**/app/workshops");
    await pageB.getByTestId("ws-name-input").fill(`AutoTech Batel ${suffix}`);
    await pageB.getByTestId("ws-register-btn").click();
    await expect(pageB.getByTestId("workshops-status-msg")).toContainText("Oficina cadastrada");

    await expect(pageB.locator('[data-testid^="quote-submit-btn-"]').first()).toBeVisible();
    await pageB.locator('[data-testid^="quote-submit-btn-"]').first().click();
    await expect(pageB.getByTestId("workshops-status-msg")).toContainText("Orçamento enviado");

    // 5. Owner A compares quote and schedules appointment
    await pageA.reload({ waitUntil: "networkidle" });
    await expect(pageA.locator('[data-testid^="quote-card-"]').first()).toContainText(
      "fora da plataforma"
    );
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "garage-quotes-desktop-1440x900.png"),
      fullPage: true
    });
    await pageA.locator('[data-testid^="schedule-quote-"]').first().click();
    await expect(pageA.getByTestId("garage-status-msg")).toContainText("Agendamento confirmado");

    // 6. Workshop B views scheduled appointment & completes with proof into AutoPassport
    await pageB.reload({ waitUntil: "networkidle" });
    await expect(pageB.locator('[data-testid^="complete-appt-btn-"]').first()).toBeVisible();
    await pageB.screenshot({
      path: path.join(EVIDENCE_DIR, "workshops-portal-desktop-1440x900.png"),
      fullPage: true
    });
    await pageB.locator('[data-testid^="complete-appt-btn-"]').first().click();
    await expect(pageB.getByTestId("workshops-status-msg")).toContainText(
      "registrado no AutoPassport"
    );

    // 7. Owner A refreshes /app/garage -> sees partner_verified record & Confirmed proof status
    await pageA.reload({ waitUntil: "networkidle" });
    await expect(pageA.getByTestId("maintenance-records-list")).toContainText("partner_verified");
    await expect(pageA.getByTestId("plan-rule-oil_filters")).toContainText(
      "Confirmada com evidência"
    );

    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "garage-passport-desktop-1440x900.png"),
      fullPage: true
    });

    // Mobile responsive check (390x844)
    await pageA.setViewportSize({ width: 390, height: 844 });
    const overflow = await pageA.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "garage-passport-mobile-390x844.png"),
      fullPage: true
    });

    expect(consoleErrorsA).toEqual([]);
    expect(consoleErrorsB).toEqual([]);
    await contextA.close();
    await contextB.close();
  });
});
