import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const EVIDENCE_DIR = path.resolve(process.cwd(), "docs/evidence/etapa-01");

test.describe("Etapa 01 — Fundação Tecnológica E2E", () => {
  test("renders health status on desktop and mobile, validates JWKS, and switches pt-BR <-> es-PY", async ({
    page
  }) => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    const serverErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("response", (res) => {
      if (res.status() >= 500) {
        serverErrors.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/status", { waitUntil: "networkidle" });

    await expect(page.getByRole("heading", { name: "Plataforma Automotiva Inteligente" })).toBeVisible();
    await expect(page.getByText("Operacional")).toHaveCount(4);

    // Screenshot desktop real
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, "desktop-1440x900.png"),
      fullPage: true
    });

    // Verificar /api/health e /api/auth/jwks
    const healthRes = await page.request.get("/api/health");
    expect(healthRes.status()).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.web.status).toBe("ok");
    expect(healthJson.api.status).toBe("ok");
    expect(healthJson.database.status).toBe("ok");
    expect(healthJson.auth.status).toBe("ok");

    const jwksRes = await page.request.get("/api/auth/jwks");
    expect(jwksRes.status()).toBe(200);
    const jwksJson = await jwksRes.json();
    expect(Array.isArray(jwksJson.keys)).toBe(true);
    expect(jwksJson.keys.length).toBeGreaterThanOrEqual(1);

    // Alternar para es-PY e testar mobile
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId("foundation-locale-es-PY").click();
    await expect(page.getByRole("heading", { name: "Plataforma Automotriz Inteligente" })).toBeVisible();
    await expect(page.getByText("Operativo")).toHaveCount(4);

    await page.screenshot({
      path: path.join(EVIDENCE_DIR, "mobile-390x844.png"),
      fullPage: true
    });

    // Restaurar pt-BR
    await page.getByTestId("foundation-locale-pt-BR").click();
    await expect(page.getByRole("heading", { name: "Plataforma Automotiva Inteligente" })).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
