import { expect, test, type Page } from "@playwright/test";

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  expect(overflow).toBe(false);
}

test.describe("Ciclo 5 — Fase 6: AutoTrade Intelligence", () => {
  test("redirects /app/loja/inteligencia to /app/intelligence, evaluates and saves margin, persists on reload, fits mobile", async ({
    browser
  }) => {
    const suffix = String(Date.now()).slice(-6);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    const consoleErrors: string[] = [];
    const serverErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("response", (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    // 1. Registrar usuário e acessar alias PT /app/loja/inteligencia -> /app/intelligence
    await page.goto("/auth/register?next=/app/loja/inteligencia", { waitUntil: "networkidle" });
    await page.getByTestId("register-name-input").fill("Marina AutoTrade");
    await page.getByTestId("register-email-input").fill(`at.e2e.${suffix}@example.com`);
    await page.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await page.getByTestId("register-terms-checkbox").check();
    await page.getByTestId("register-submit-btn").click();
    await page.waitForURL("**/app/intelligence", { timeout: 20000 });

    await expect(page.getByTestId("autotrade-panel")).toBeVisible();
    await expect(page.getByTestId("intel-ipd-section")).toBeVisible();

    // 2. Avaliar e salvar aquisição (140k - 118k - 6k = R$ 16.000,00)
    await page.getByTestId("autotrade-label-input").fill(`Corolla XEi E2E ${suffix}`);
    await page.getByTestId("autotrade-resale-input").fill("140000");
    await page.getByTestId("autotrade-acquisition-input").fill("118000");
    await page.getByTestId("autotrade-prep-input").fill("6000");
    await page.getByTestId("autotrade-expenses-input").fill("0");
    await page.getByTestId("autotrade-save-checkbox").check();
    await page.getByTestId("autotrade-submit-btn").click();

    await expect(page.getByTestId("autotrade-result")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("autotrade-gross-margin")).toContainText(/R\$\s*16\.000(,00)?/);
    await expect(page.getByTestId("autotrade-net-margin")).toContainText(/R\$\s*16\.000(,00)?/);
    await expect(page.getByTestId("autotrade-saved-list")).toContainText(
      `Corolla XEi E2E ${suffix}`
    );

    // 3. Recarregar página e confirmar persistência no banco
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByTestId("autotrade-saved-list")).toContainText(
      `Corolla XEi E2E ${suffix}`
    );
    await expect(page.getByTestId("autotrade-gross-margin")).toContainText(/R\$\s*16\.000(,00)?/);

    // 4. Testar layout mobile 390x844 sem overflow horizontal
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId("autotrade-panel")).toBeVisible();
    await assertNoHorizontalOverflow(page);

    expect(consoleErrors).toEqual([]);
    expect(serverErrors).toEqual([]);

    await context.close();
  });
});
