import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const EVIDENCE_DIR = path.resolve(process.cwd(), "docs/evidence/etapa-03");

test.describe("Etapa 03 — Autenticação, Perfis Exclusivos e Multi-Tenant IDOR E2E", () => {
  test("supports progressive registration, dealer org/branch, 403 admin block, cross-tenant IDOR protection, and sandbox reset", async ({
    browser
  }) => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    const suffix = Date.now();
    const emailA = `user.a.${suffix}@example.com`;
    const emailB = `user.b.${suffix}@example.com`;
    const password = "AutoPlatform#2026";

    const contextA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageA = await contextA.newPage();

    const consoleErrors: string[] = [];
    pageA.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // 1. Login page screenshot (desktop)
    await pageA.goto("/auth/login", { waitUntil: "networkidle" });
    await expect(pageA.getByTestId("login-submit-btn")).toBeVisible();
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "login-desktop-1440x900.png"),
      fullPage: true
    });

    // 2. Progressive registration in mobile viewport (no CNPJ/RUC/address demanded)
    await pageA.setViewportSize({ width: 390, height: 844 });
    await pageA.goto("/auth/register", { waitUntil: "networkidle" });
    await expect(pageA.getByTestId("register-name-input")).toBeVisible();
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "register-mobile-390x844.png"),
      fullPage: true
    });

    await pageA.getByTestId("register-name-input").fill("Alice Ferreira");
    await pageA.getByTestId("register-email-input").fill(emailA);
    await pageA.getByTestId("register-password-input").fill(password);
    await pageA.getByTestId("register-terms-checkbox").check();
    await pageA.getByTestId("register-submit-btn").click();

    await pageA.waitForURL("**/app");
    await pageA.setViewportSize({ width: 1440, height: 900 });
    await expect(pageA.getByTestId("active-profile-buyer")).toBeVisible();

    // 3. Exclusive area /app/buyer works; /app/admin is blocked (403)
    await pageA.getByTestId("open-area-buyer").click();
    await pageA.waitForURL("**/app/buyer");
    await expect(pageA.getByTestId("exclusive-area-buyer")).toBeVisible();

    await pageA.goto("/app/admin", { waitUntil: "networkidle" });
    await expect(pageA.getByTestId("area-forbidden-403")).toBeVisible();
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "admin-restricted-desktop-1440x900.png"),
      fullPage: true
    });

    // 4. Activate dealer profile, create unverified dealer org + branch
    await pageA.goto("/app", { waitUntil: "networkidle" });
    await pageA.getByTestId("activate-profile-select").selectOption("dealer");
    await pageA.getByTestId("activate-profile-submit").click();
    await expect(pageA.getByTestId("active-profile-dealer")).toBeVisible();

    await pageA.getByTestId("create-org-name-input").fill(`Horizonte Motors ${suffix}`);
    await pageA.getByTestId("create-org-submit").click();
    const orgCard = pageA.locator('[data-testid^="org-card-"]').first();
    await expect(orgCard).toBeVisible();
    await expect(orgCard).toContainText("Não verificada");

    const orgTestId = await orgCard.getAttribute("data-testid");
    const orgId = orgTestId!.replace("org-card-", "");

    await orgCard.getByTestId("branch-name-input").fill("Matriz Curitiba");
    await orgCard.getByTestId("branch-city-input").fill("Curitiba");
    await orgCard.getByTestId("add-branch-btn").click();
    await expect(pageA.getByText("Filial criada (Matriz Curitiba)")).toBeVisible();

    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "app-hub-desktop-1440x900.png"),
      fullPage: true
    });

    // 5. Exclusive dealer area shows org + branch
    await pageA.getByTestId("open-area-dealer").click();
    await pageA.waitForURL("**/app/dealer");
    await expect(pageA.getByTestId("exclusive-area-dealer")).toBeVisible();
    await expect(pageA.getByText("Matriz Curitiba — Curitiba")).toBeVisible();
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "dealer-area-desktop-1440x900.png"),
      fullPage: true
    });

    // 6. Sign out and test User B cross-tenant IDOR isolation in a fresh context
    await pageA.getByTestId("header-signout-btn").click();
    await pageA.waitForURL("**/");

    const contextB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageB = await contextB.newPage();

    await pageB.goto("/auth/register", { waitUntil: "networkidle" });
    await pageB.getByTestId("register-name-input").fill("Bob Oliveira");
    await pageB.getByTestId("register-email-input").fill(emailB);
    await pageB.getByTestId("register-password-input").fill(password);
    await pageB.getByTestId("register-terms-checkbox").check();
    await pageB.getByTestId("register-submit-btn").click();
    await pageB.waitForURL("**/app");

    // User B cannot read User A's organization via BFF
    const idorRes = await pageB.request.get(`/api/identity/organizations/${orgId}`);
    expect(idorRes.status()).toBe(403);

    // 7. Sandbox forgot password route works without external email provider
    await pageB.goto("/auth/forgot-password", { waitUntil: "networkidle" });
    await pageB.getByTestId("forgot-email-input").fill(emailB);
    await pageB.getByTestId("forgot-submit-btn").click();
    await expect(pageB.getByTestId("forgot-success")).toBeVisible();

    expect(consoleErrors).toEqual([]);
    await contextA.close();
    await contextB.close();
  });
});
