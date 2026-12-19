import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const EVIDENCE_DIR = path.resolve(process.cwd(), "docs/evidence/etapa-04");

test.describe("Etapa 04 — Vehicle Master E2E", () => {
  test("explores multi-market catalog provenance, registers masked physical JDM vehicle, and enforces IDOR", async ({
    browser
  }) => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    const suffix = String(Date.now()).slice(-6);
    const rawChassis = `NZE161-7${suffix}`;
    const expectedMasked = `NZE161-****${rawChassis.slice(-3)}`;

    const contextA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageA = await contextA.newPage();

    const consoleErrors: string[] = [];
    pageA.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // 1. /catalog desktop + filter JP + open provenance dialog
    await pageA.goto("/catalog", { waitUntil: "networkidle" });
    await expect(pageA.locator('[data-testid^="catalog-card-"]')).toHaveCount(5);

    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "catalog-desktop-1440x900.png"),
      fullPage: true
    });

    await pageA.getByTestId("catalog-market-select").selectOption("JP");
    await expect(pageA.locator('[data-testid^="catalog-card-"]')).toHaveCount(1);
    await pageA.getByTestId("view-specs-cfg-toyota-corolla-jp-2019-axio").click();
    await expect(pageA.getByRole("dialog")).toBeVisible();
    await expect(pageA.getByRole("dialog")).toContainText("Indisponível (não inventado)");
    await expect(pageA.getByRole("dialog")).toContainText("Fixture Técnica Autorizada");
    await pageA.keyboard.press("Escape");
    await expect(pageA.getByRole("dialog")).toBeHidden();

    // Mobile catalog screenshot
    await pageA.setViewportSize({ width: 390, height: 844 });
    await pageA.getByTestId("catalog-market-select").selectOption("ALL");
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "catalog-mobile-390x844.png"),
      fullPage: true
    });

    // 2. Register User A and register JDM vehicle in /app/vehicles
    await pageA.setViewportSize({ width: 1440, height: 900 });
    await pageA.goto("/auth/register", { waitUntil: "networkidle" });
    await pageA.getByTestId("register-name-input").fill("Diego Giménez");
    await pageA.getByTestId("register-email-input").fill(`vm.a.${suffix}@example.com`);
    await pageA.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageA.getByTestId("register-terms-checkbox").check();
    await pageA.getByTestId("register-submit-btn").click();
    await pageA.waitForURL("**/app");

    await pageA.getByTestId("hub-vehicles-link").click();
    await pageA.waitForURL("**/app/vehicles");

    await pageA.getByTestId("vehicle-config-select").selectOption("cfg-toyota-corolla-jp-2019-axio");
    await pageA.getByTestId("vehicle-mfg-year-input").fill("2018");
    await pageA.getByTestId("vehicle-model-year-input").fill("2019");
    await pageA.getByTestId("vehicle-origin-market-select").selectOption("JP");
    await pageA.getByTestId("vehicle-sale-country-select").selectOption("PY");
    await pageA.getByTestId("vehicle-steering-select").selectOption("LHD");
    await pageA.getByTestId("vehicle-conversion-select").selectOption("converted_documented");
    await pageA.getByTestId("vehicle-id-type-select").selectOption("chassis_jdm");
    await pageA.getByTestId("vehicle-id-value-input").fill(rawChassis);
    await pageA.getByTestId("vehicle-odometer-input").fill("45000");
    await pageA.getByTestId("vehicle-submit-btn").click();

    const vehicleCard = pageA.locator('[data-testid^="vehicle-item-"]').first();
    await expect(vehicleCard).toBeVisible();
    await expect(vehicleCard).toContainText(expectedMasked);

    // Ensure full raw chassis NEVER appears in rendered DOM
    const bodyText = await pageA.locator("body").innerText();
    expect(bodyText).not.toContain(rawChassis);

    const vehTestId = await vehicleCard.getAttribute("data-testid");
    const vehicleId = vehTestId!.replace("vehicle-item-", "");

    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "vehicles-desktop-1440x900.png"),
      fullPage: true
    });

    // 3. Register User B and verify cross-tenant IDOR protection on /api/vehicles/{id}
    const contextB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageB = await contextB.newPage();
    await pageB.goto("/auth/register", { waitUntil: "networkidle" });
    await pageB.getByTestId("register-name-input").fill("Elena Rojas");
    await pageB.getByTestId("register-email-input").fill(`vm.b.${suffix}@example.com`);
    await pageB.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageB.getByTestId("register-terms-checkbox").check();
    await pageB.getByTestId("register-submit-btn").click();
    await pageB.waitForURL("**/app");

    const idorRes = await pageB.request.get(`/api/vehicles/${vehicleId}`);
    expect(idorRes.status()).toBe(403);

    expect(consoleErrors).toEqual([]);
    await contextA.close();
    await contextB.close();
  });
});
