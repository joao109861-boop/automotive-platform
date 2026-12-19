import { expect, test } from "@playwright/test";

test.describe("Marco 3 — Estoque, Ciclos, Transferências Atômicas, Aging e CRM WhatsApp", () => {
  test("executes inventory lifecycle (entry, reserve, atomic transfer, sale, Recharts aging dashboard), WhatsApp-only CRM funnel, 403 buyer guard, and mobile responsiveness", async ({
    browser
  }) => {
    const suffix = String(Date.now()).slice(-6);
    const dealerEmail = `m3.dealer.${suffix}@example.com`;
    const buyerEmail = `m3.buyer.${suffix}@example.com`;
    const orgName = `Garagem Marco3 ${suffix}`;

    // 1. Register Buyer-only account and confirm 403 on /app/inventory & /app/crm
    const ctxBuyer = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageBuyer = await ctxBuyer.newPage();
    await pageBuyer.goto("/auth/register", { waitUntil: "networkidle" });
    await pageBuyer.getByTestId("register-name-input").fill("Comprador Bloqueado");
    await pageBuyer.getByTestId("register-email-input").fill(buyerEmail);
    await pageBuyer.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageBuyer.getByTestId("register-terms-checkbox").check();
    await pageBuyer.getByTestId("register-submit-btn").click();
    await pageBuyer.waitForURL("**/app");

    await pageBuyer.goto("/app/inventory", { waitUntil: "networkidle" });
    await expect(pageBuyer.getByTestId("area-forbidden-403")).toBeVisible();
    await pageBuyer.goto("/app/crm", { waitUntil: "networkidle" });
    await expect(pageBuyer.getByTestId("area-forbidden-403")).toBeVisible();
    await ctxBuyer.close();

    // 2. Register Dealer, activate dealer profile, create org + 2 branches, register physical vehicle
    const ctxDealer = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctxDealer.newPage();
    await page.goto("/auth/register", { waitUntil: "networkidle" });
    await page.getByTestId("register-name-input").fill("Marcos Lojista M3");
    await page.getByTestId("register-email-input").fill(dealerEmail);
    await page.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await page.getByTestId("register-terms-checkbox").check();
    await page.getByTestId("register-submit-btn").click();
    await page.waitForURL("**/app");

    await page.getByTestId("activate-profile-select").selectOption("dealer");
    await page.getByTestId("activate-profile-submit").click();
    await expect(page.getByTestId("active-profile-dealer")).toBeVisible();

    await page.getByTestId("create-org-type-select").selectOption("dealer");
    await page.getByTestId("create-org-name-input").fill(orgName);
    await page.getByTestId("create-org-submit").click();

    const openConsoleBtn = page.locator('[data-testid^="open-org-console-"]').first();
    await expect(openConsoleBtn).toBeVisible();
    await openConsoleBtn.click();
    await page.waitForURL("**/app/organization**");

    await page.getByTestId("org-tab-branches").click();
    await page.getByTestId("new-branch-name-input").fill("Filial Alpha");
    await page.getByTestId("new-branch-city-input").fill("Curitiba");
    await page.getByTestId("create-branch-submit-btn").click();
    await expect(page.getByText("Filial Alpha — Curitiba")).toBeVisible();

    await page.getByTestId("new-branch-name-input").fill("Filial Beta");
    await page.getByTestId("new-branch-city-input").fill("Londrina");
    await page.getByTestId("create-branch-submit-btn").click();
    await expect(page.getByText("Filial Beta — Londrina")).toBeVisible();

    // Register physical vehicle on /app/vehicles
    await page.goto("/app/vehicles", { waitUntil: "networkidle" });
    await page.getByTestId("vehicle-id-type-select").selectOption("chassis_non_standard");
    await page.getByTestId("vehicle-id-value-input").fill(`M3-CHASSI-${suffix}`);
    await page.getByTestId("vehicle-odometer-input").fill("45000");
    await page.getByTestId("vehicle-submit-btn").click();
    await expect(page.locator("body")).toContainText(`****${suffix.slice(-3)}`);

    // 3. Open /app/inventory, create entry, reserve, atomic transfer, record sale with physical exit, check Dashboard
    await page.goto("/app/inventory", { waitUntil: "networkidle" });
    await expect(page.getByTestId("inventory-console")).toBeVisible();

    await page.getByTestId("inv-entry-submit-btn").click();
    await expect(page.getByTestId("inventory-console-feedback")).toContainText(
      "Entrada de ativo registrada"
    );

    const firstPeriodCard = page.locator('[data-testid^="inventory-period-card-"]').first();
    await expect(firstPeriodCard).toBeVisible();

    // Reserve does not exit stock
    await firstPeriodCard.locator('[data-testid^="reserve-period-btn-"]').click();
    await expect(page.getByTestId("inventory-console-feedback")).toContainText("reservada");

    // Atomic transfer to second branch
    await firstPeriodCard.locator('[data-testid^="transfer-btn-"]').click();
    await expect(page.getByTestId("inventory-console-feedback")).toContainText(
      "Transferência atômica concluída"
    );

    // Confirm sale with physical exit on new active period
    const activePeriodCard = page.locator('[data-testid^="inventory-period-card-"]', {
      hasText: "Em aberto no pátio"
    });
    await expect(activePeriodCard).toHaveCount(1);
    await activePeriodCard.locator('[data-testid^="sale-confirm-exit-"]').check();
    await activePeriodCard.locator('[data-testid^="record-sale-btn-"]').click();
    await expect(page.getByTestId("inventory-console-feedback")).toContainText(
      "Venda declarada e saída física confirmada"
    );

    // Check Aging & Financial Dashboard tab
    await page.getByTestId("inventory-tab-dashboard").click();
    await expect(page.getByTestId("inventory-dashboard-panel")).toBeVisible();
    await expect(page.getByTestId("aging-chart-container")).toBeVisible();
    await expect(page.getByTestId("dash-sold-days")).not.toContainText("Dados insuficientes");

    // 4. Open /app/crm, create contact + lead, test WhatsApp intent (no internal chat), add manual activity, update stage
    await page.goto("/app/crm", { waitUntil: "networkidle" });
    await expect(page.getByTestId("crm-console")).toBeVisible();
    await expect(page.locator("body")).toContainText("Sem chat interno");

    await page.getByTestId("crm-contact-name-input").fill("Juliana Interessada");
    await page.getByTestId("crm-contact-phone-input").fill("+5541999223344");
    await page.getByTestId("crm-contact-submit-btn").click();
    await expect(page.getByTestId("crm-console-feedback")).toContainText("Contato salvo");

    await page.getByTestId("crm-lead-submit-btn").click();
    await expect(page.getByTestId("crm-console-feedback")).toContainText("Lead adicionado");

    const leadCard = page.locator('[data-testid^="crm-lead-card-"]').first();
    await expect(leadCard).toBeVisible();
    await leadCard.locator('[data-testid^="crm-wa-intent-btn-"]').click();
    await expect(leadCard.locator('[data-testid^="crm-wa-link-"]')).toBeVisible();
    await expect(leadCard.locator('[data-testid^="crm-lead-wa-count-"]')).toContainText("1");
    await expect(leadCard.locator('[data-testid^="crm-lead-stage-badge-"]')).toContainText(
      "Interesse"
    );

    await leadCard
      .locator('[data-testid^="crm-activity-summary-"]')
      .fill("Test-drive realizado no pátio");
    await leadCard.locator('[data-testid^="crm-add-activity-btn-"]').click();
    await expect(page.locator("body")).toContainText("Test-drive realizado no pátio");

    await leadCard.locator('[data-testid^="crm-stage-select-"]').selectOption("won");
    await leadCard.locator('[data-testid^="crm-save-stage-btn-"]').click();
    await expect(leadCard.locator('[data-testid^="crm-lead-stage-badge-"]')).toContainText(
      "Venda registrada"
    );

    // 5. Mobile responsiveness (390x844) without horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/app/inventory", { waitUntil: "networkidle" });
    const invOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(invOverflow).toBe(false);

    await page.goto("/app/crm", { waitUntil: "networkidle" });
    const crmOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(crmOverflow).toBe(false);

    await ctxDealer.close();
  });
});
