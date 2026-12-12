import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const EVIDENCE_DIR = path.resolve(process.cwd(), "docs/evidence/etapa-02");

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > window.innerWidth;
  });
  expect(overflow).toBe(false);
}

test.describe("Etapa 02 — Identidade Visual e Design System E2E", () => {
  test("validates Home, Design System, Dealer, PRO, Dashboard, keyboard, i18n, and captures screenshots", async ({
    page
  }) => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    // 1. Home Desktop (1440x900)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/", { waitUntil: "networkidle" });
    await assertNoHorizontalOverflow(page);

    await expect(
      page.getByRole("heading", { name: "Descubra, compare e negocie com transparência técnica" })
    ).toBeVisible();
    await expect(page.getByTestId("results-count")).toContainText("6");

    await page.screenshot({
      path: path.join(EVIDENCE_DIR, "home-desktop-1440x900.png"),
      fullPage: true
    });

    // Testar busca textual e reset (empty state)
    await page.getByTestId("home-search-input").fill("Hilux");
    await expect(page.getByTestId("results-count")).toContainText("1");
    await page.getByTestId("home-search-input").fill("InexistenteXYZ");
    await expect(page.getByTestId("results-count")).toContainText("0");
    await page.getByRole("button", { name: "Limpar filtros" }).first().click();
    await expect(page.getByTestId("results-count")).toContainText("6");

    // Testar atalho Permutar + favorito funcional
    await page.getByTestId("shortcut-exchange").click();
    await expect(page.getByTestId("results-count")).toContainText("4");
    await page.getByTestId("shortcut-buy").click();
    await page.getByTestId("favorite-btn-demo-py-pickup-02").click();
    await expect(page.getByTestId("header-favorites-btn")).toContainText("2");

    // Testar navegação por teclado (Tab no link pular para o conteúdo)
    await page.keyboard.press("Tab");

    // 2. Home Mobile (390x844) + Drawer de filtros com Escape + troca es-PY
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: "networkidle" });
    await assertNoHorizontalOverflow(page);

    await page.getByTestId("mobile-filters-btn").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();

    // Trocar idioma para es-PY via menu mobile e capturar screenshot
    await page.getByTestId("mobile-menu-button").click();
    await page.getByRole("button", { name: "es-PY" }).click();
    await expect(
      page.getByRole("heading", { name: "Descubre, compara y negocia con transparencia técnica" })
    ).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, "home-mobile-390x844.png"),
      fullPage: true
    });

    // Restaurar pt-BR
    await page.getByTestId("mobile-menu-button").click();
    await page.getByRole("button", { name: "pt-BR" }).click();
    await expect(
      page.getByRole("heading", { name: "Descubra, compare e negocie com transparência técnica" })
    ).toBeVisible();

    // 3. /design-system (Desktop 1440x900)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/design-system", { waitUntil: "networkidle" });
    await assertNoHorizontalOverflow(page);
    await expect(
      page.getByRole("heading", { name: "Design System — Cinza Grafite & Laranja" })
    ).toBeVisible();

    await page.getByTestId("ds-open-modal-btn").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();

    // Testar navegação por teclado nas tabs
    const firstTab = page.getByRole("tab").first();
    await firstTab.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab").nth(1)).toHaveAttribute("aria-selected", "true");

    await page.screenshot({
      path: path.join(EVIDENCE_DIR, "design-system-desktop-1440x900.png"),
      fullPage: true
    });

    // 4. /layouts/dealer (Desktop e Mobile)
    await page.goto("/layouts/dealer", { waitUntil: "networkidle" });
    await assertNoHorizontalOverflow(page);
    await page.getByTestId("dealer-accent-1D4ED8").click();
    await expect(page.getByTestId("dealer-contrast-ratio")).toContainText("#F4F5F7");
    await page.getByTestId("dealer-accent-FF6B00").click();
    await expect(page.getByTestId("dealer-contrast-ratio")).toContainText("#121416");
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, "dealer-desktop-1440x900.png"),
      fullPage: true
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, "dealer-mobile-390x844.png"),
      fullPage: true
    });

    // 5. /layouts/pro (Desktop)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/layouts/pro", { waitUntil: "networkidle" });
    await assertNoHorizontalOverflow(page);
    await expect(page.getByText("sem endereço físico de loja simulado")).toBeVisible();
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, "pro-desktop-1440x900.png"),
      fullPage: true
    });

    // 6. /layouts/dashboard (Desktop e Mobile + Recharts + Sem dados)
    await page.goto("/layouts/dashboard", { waitUntil: "networkidle" });
    await assertNoHorizontalOverflow(page);
    await expect(page.getByTestId("dashboard-chart-container").locator("svg").first()).toBeVisible();
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, "dashboard-desktop-1440x900.png"),
      fullPage: true
    });

    await page.getByTestId("dashboard-mode-empty").click();
    await expect(page.getByText("Sem dados").first()).toBeVisible();
    await page.getByTestId("dashboard-mode-synthetic").click();

    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, "dashboard-mobile-390x844.png"),
      fullPage: true
    });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
