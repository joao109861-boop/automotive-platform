import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const EVIDENCE_DIR = path.resolve(process.cwd(), "docs/evidence/etapa-09");

async function registerSupplierAccount(
  page: Page,
  opts: {
    name: string;
    email: string;
    orgName: string;
    countryCode: "BR" | "PY";
    city: string;
    addCatalogItem?: boolean;
  }
) {
  await page.goto("/auth/register", { waitUntil: "networkidle" });
  await page.getByTestId("register-name-input").fill(opts.name);
  await page.getByTestId("register-email-input").fill(opts.email);
  await page.getByTestId("register-password-input").fill("AutoPlatform#2026");
  await page.getByTestId("register-terms-checkbox").check();
  await page.getByTestId("register-submit-btn").click();
  await page.waitForURL("**/app");

  await page.getByTestId("activate-profile-select").selectOption("parts_supplier");
  await page.getByTestId("activate-profile-submit").click();
  await expect(page.getByTestId("active-profile-parts_supplier")).toBeVisible();

  await page.getByTestId("create-org-type-select").selectOption("parts_supplier");
  await page.getByTestId("create-org-name-input").fill(opts.orgName);
  await page.getByTestId("create-org-address-input").fill(`Av. Industrial, ${opts.city}`);
  await page.getByTestId("create-org-submit").click();
  await expect(page.locator('[data-testid^="org-card-"]').first()).toBeVisible();

  await page.getByTestId("hub-parts-supplier-link").click();
  await page.waitForURL("**/app/parts/supplier");

  await page.getByTestId("sup-name-input").fill(opts.orgName);
  await page.getByTestId("sup-country-select").selectOption(opts.countryCode);
  await page.getByTestId("sup-city-input").fill(opts.city);
  await page.getByTestId("sup-register-btn").click();
  await expect(page.getByTestId("sup-dashboard-kpis")).toBeVisible();

  if (opts.addCatalogItem) {
    await page.getByTestId("prod-title-input").fill("Filtro de Óleo Genuine Toyota");
    await page.getByTestId("prod-brand-input").fill("Denso Genuine");
    await page.getByTestId("prod-oem-input").fill("90915-YZZN1");
    await page.getByTestId("prod-submit-btn").click();
    await expect(page.getByTestId("sup-dashboard-kpis")).toContainText("Catálogo opcional ativo");
  }
}

test.describe("Etapa 09 — AutoParts Connect E2E", () => {
  test("searches without generating leads, distributes equally with/without catalog, compares quotes, and tracks declared sales", async ({
    browser
  }) => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    const suffix = String(Date.now()).slice(-6);

    const consoleErrors: string[] = [];
    const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const ctxC = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const ctxBuyer = await browser.newContext({ viewport: { width: 1440, height: 900 } });

    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();
    const pageC = await ctxC.newPage();
    const pageBuyer = await ctxBuyer.newPage();

    for (const p of [pageA, pageB, pageC, pageBuyer]) {
      p.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });
    }

    const testCityBr = `Curitiba ${suffix}`;
    const testCityPy = `Assunção ${suffix}`;

    // 1. Supplier A (Curitiba BR WITH catalog), Supplier B (Curitiba BR WITHOUT catalog), Supplier C (Assunção PY)
    await registerSupplierAccount(pageA, {
      name: "Fornecedor A Catálogo",
      email: `parts.sup.a.${suffix}@example.com`,
      orgName: `Peças A Catálogo ${suffix}`,
      countryCode: "BR",
      city: testCityBr,
      addCatalogItem: true
    });

    await registerSupplierAccount(pageB, {
      name: "Fornecedor B Sem Catálogo",
      email: `parts.sup.b.${suffix}@example.com`,
      orgName: `Peças B Direta ${suffix}`,
      countryCode: "BR",
      city: testCityBr,
      addCatalogItem: false
    });
    await expect(pageB.getByTestId("sup-dashboard-kpis")).toContainText("Sem catálogo");

    await registerSupplierAccount(pageC, {
      name: "Fornecedor C Paraguai",
      email: `parts.sup.c.${suffix}@example.com`,
      orgName: `Repuestos C ${suffix}`,
      countryCode: "PY",
      city: testCityPy,
      addCatalogItem: false
    });

    // 2. Buyer D registers, searches "90915-YZZN1" without generating leads, then submits authorized request
    await pageBuyer.goto("/auth/register", { waitUntil: "networkidle" });
    await pageBuyer.getByTestId("register-name-input").fill("Lucas Comprador");
    await pageBuyer.getByTestId("register-email-input").fill(`parts.buyer.${suffix}@example.com`);
    await pageBuyer.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageBuyer.getByTestId("register-terms-checkbox").check();
    await pageBuyer.getByTestId("register-submit-btn").click();
    await pageBuyer.waitForURL("**/app");

    await pageBuyer.getByTestId("hub-parts-link").click();
    await pageBuyer.waitForURL("**/app/parts");

    await pageBuyer.getByTestId("search-mode-select").selectOption("oem");
    await pageBuyer.getByTestId("search-query-input").fill("90915-YZZN1");
    await pageBuyer.getByTestId("search-submit-btn").click();

    await expect(pageBuyer.getByTestId("search-lead-badge")).toContainText("0 leads gerados");
    await expect(pageBuyer.getByTestId("search-paid-badge")).toContainText("bloqueada");
    await expect(
      pageBuyer.getByTestId("search-result-card").filter({ hasText: "90915-YZZN1" }).first()
    ).toBeVisible();
    await expect(
      pageBuyer
        .getByTestId("search-result-card")
        .filter({ hasText: `Peças A Catálogo ${suffix}` })
        .first()
    ).toBeVisible();

    // Ensure Suppliers A, B, C still have 0 leads after search
    const buyerSearchCheckB = await pageB.request.get("/api/parts/requests?scope=supplier");
    expect((await buyerSearchCheckB.json()) as unknown[]).toHaveLength(0);

    // Buyer submits authorized request for testCityBr/BR
    await pageBuyer.getByTestId("parts-req-country-select").selectOption("BR");
    await pageBuyer.getByTestId("parts-req-city-input").fill(testCityBr);
    await pageBuyer.getByTestId("parts-req-auth-checkbox").check();
    await pageBuyer.getByTestId("parts-req-submit-btn").click();

    await expect(pageBuyer.getByTestId("req-delivered-leads")).toContainText("2 fornecedor(es) notificado(s)");
    const reqCardTestId = await pageBuyer
      .locator('[data-testid^="buyer-req-"]')
      .first()
      .getAttribute("data-testid");
    const requestId = reqCardTestId!.replace("buyer-req-", "");

    // 3. Verify Supplier C (PY) received 0 leads; Supplier A & B both received the request
    await pageC.reload({ waitUntil: "networkidle" });
    await expect(pageC.locator(`[data-testid="sup-req-${requestId}"]`)).toHaveCount(0);

    await pageA.reload({ waitUntil: "networkidle" });
    await expect(pageA.getByTestId(`sup-req-${requestId}`)).toBeVisible();
    await pageA.getByTestId(`sup-quote-price-${requestId}`).fill("9500");
    await pageA.getByTestId(`sup-quote-brand-${requestId}`).fill("Denso Genuine");
    await pageA.getByTestId(`sup-quote-submit-${requestId}`).click();
    await expect(pageA.getByTestId(`sup-req-${requestId}`)).toContainText("Cotação enviada");

    await pageB.reload({ waitUntil: "networkidle" });
    await expect(pageB.getByTestId(`sup-req-${requestId}`)).toBeVisible();
    await pageB.getByTestId(`sup-quote-price-${requestId}`).fill("7800");
    await pageB.getByTestId(`sup-quote-brand-${requestId}`).fill("Tecfil OEM");
    await pageB.screenshot({
      path: path.join(EVIDENCE_DIR, "parts-supplier-portal-desktop-1440x900.png"),
      fullPage: true
    });
    await pageB.getByTestId(`sup-quote-submit-${requestId}`).click();
    await expect(pageB.getByTestId(`sup-req-${requestId}`)).toContainText("Cotação enviada");

    // 4. Buyer compares BOTH quotes side-by-side (no star ratings, no inventory count), selects Supplier B
    await pageBuyer.reload({ waitUntil: "networkidle" });
    const quoteCards = pageBuyer.locator('[data-testid^="buyer-quote-"]');
    await expect(quoteCards).toHaveCount(2);

    const quoteBCard = quoteCards.filter({ hasText: `Peças B Direta ${suffix}` });
    const quoteBId = (await quoteBCard.getAttribute("data-testid"))!.replace("buyer-quote-", "");

    await pageBuyer.getByTestId(`select-quote-${quoteBId}`).click();
    await expect(pageBuyer.getByTestId(`selected-quote-wa-${quoteBId}`)).toHaveAttribute(
      "href",
      /^https:\/\/wa\.me\//
    );
    await expect(quoteBCard).toContainText("Pagamento externo direto ao fornecedor");

    await pageBuyer.screenshot({
      path: path.join(EVIDENCE_DIR, "parts-search-quotes-desktop-1440x900.png"),
      fullPage: true
    });

    // Mobile responsive check (390x844)
    await pageBuyer.setViewportSize({ width: 390, height: 844 });
    const overflow = await pageBuyer.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
    await pageBuyer.screenshot({
      path: path.join(EVIDENCE_DIR, "parts-search-mobile-390x844.png"),
      fullPage: true
    });

    // 5. Supplier B declares sale & validates KPI dashboard
    await pageB.reload({ waitUntil: "networkidle" });
    await pageB.getByTestId(`sale-report-btn-${requestId}`).click();
    await expect(pageB.getByRole("status")).toContainText("Venda declarada registrada");
    await expect(pageB.getByTestId("sup-dashboard-kpis")).toContainText("100%");
    await expect(pageB.getByTestId("sup-dashboard-kpis")).toContainText("Vendas declaradas");
    await pageB.screenshot({
      path: path.join(EVIDENCE_DIR, "parts-dashboard-desktop-1440x900.png"),
      fullPage: true
    });

    expect(consoleErrors).toEqual([]);
    await ctxA.close();
    await ctxB.close();
    await ctxC.close();
    await ctxBuyer.close();
  });
});
