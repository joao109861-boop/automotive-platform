import zlib from "node:zlib";
import { expect, test, type Page } from "@playwright/test";

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c ^= buf[i] ?? 0;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tag = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0);
  return Buffer.concat([len, tag, data, crcBuf]);
}

function createSyntheticPng(): Buffer {
  const w = 240;
  const h = 160;
  const raw = Buffer.alloc((1 + w * 3) * h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const i = y * (1 + w * 3) + 1 + x * 3;
      raw[i] = 48;
      raw[i + 1] = 56;
      raw[i + 2] = 68;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  expect(overflow).toBe(false);
}

test.describe("Ciclo 3 — Fase 4: AutoReport Web, Biblioteca e PDF", () => {
  test("publishes eligible sponsored listing, checks /historico-veicular, emits AutoReport, opens viewer, verifies PDF and checks mobile layout", async ({
    browser
  }) => {
    const suffix = String(Date.now()).slice(-6);
    const chassis = `ZWE211-7${suffix}`;
    const pngBuffer = createSyntheticPng();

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

    // 1. Criar vendedor e publicar anúncio com patrocínio
    await page.goto("/auth/register?next=/app/sell", { waitUntil: "networkidle" });
    await page.getByTestId("register-name-input").fill("Carlos Report");
    await page.getByTestId("register-email-input").fill(`ar.e2e.${suffix}@example.com`);
    await page.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await page.getByTestId("register-terms-checkbox").check();
    await page.getByTestId("register-submit-btn").click();
    await page.waitForURL("**/app/sell");

    await page.getByTestId("sell-config-select").selectOption("cfg-toyota-corolla-br-2023-hybrid");
    await page.getByTestId("sell-mfg-year-input").fill("2023");
    await page.getByTestId("sell-model-year-input").fill("2023");
    await page.getByTestId("sell-odometer-input").fill("36000");
    await page.getByTestId("sell-city-input").fill("Curitiba");
    await page.getByTestId("sell-draft-title-input").fill(`Corolla AutoReport ${suffix}`);
    await page.getByTestId("sell-price-input").fill("146000");
    await page.getByTestId("sell-step1-continue-btn").click();
    await expect(page.getByTestId("sell-step2-card")).toBeVisible();

    await page.getByTestId("sell-file-input").setInputFiles({
      name: "capa.png",
      mimeType: "image/png",
      buffer: pngBuffer
    });
    await expect(page.getByTestId("sell-photo-card-front_left_34")).toBeVisible({
      timeout: 15000
    });
    await page.getByTestId("sell-step2-continue-btn").click();

    await expect(page.getByTestId("sell-step3-card")).toBeVisible();
    await page.getByTestId("sell-maintenance-file-input").setInputFiles({
      name: "revisao.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4\n%AutoReport E2E\n%%EOF\n", "utf8")
    });
    await expect(page.getByTestId("sell-maintenance-doc-item")).toHaveCount(1);
    await page.getByTestId("sell-step3-continue-btn").click();

    await expect(page.getByTestId("sell-step4-card")).toBeVisible();
    await page.getByTestId("sell-step4-id-type-select").selectOption("chassis_jdm");
    await page.getByTestId("sell-step4-id-value-input").fill(chassis);
    await page.getByTestId("sell-step4-resolve-btn").click();
    await expect(page.getByTestId("sell-vin-validated-badge")).toBeVisible();
    await page.getByTestId("sell-step4-continue-btn").click();

    await expect(page.getByTestId("sell-step5-card")).toBeVisible();
    await page.getByTestId("sell-step5-sponsorship-toggle").check();
    await page.getByTestId("sell-step5-terms-checkbox").check();
    await page.getByTestId("sell-preview-btn").click();
    await page.getByTestId("sell-publish-btn").click();
    await expect(page.getByTestId("sell-published-success-card")).toBeVisible();

    // 2. Consultar disponibilidade em /historico-veicular (2 eventos: published + maintenance_document_attached)
    await page.goto("/historico-veicular", { waitUntil: "networkidle" });
    await assertNoHorizontalOverflow(page);
    await page.getByTestId("autoreport-id-type-select").selectOption("chassis_jdm");
    await page.getByTestId("autoreport-id-input").fill(chassis);
    await page.getByTestId("autoreport-check-btn").click();
    await expect(page.getByTestId("autoreport-availability-result")).toContainText(
      "Relatório disponível"
    );
    await expect(page.getByTestId("autoreport-availability-result")).toContainText(
      "Oferecido pelo vendedor"
    );

    // 3. Emitir AutoReport e visualizar Telas Visuais 3-7 em /app/reports/[id]
    await page.getByTestId("autoreport-generate-btn").click();
    await page.waitForURL("**/app/reports/**");
    await expect(page.getByTestId("autoreport-viewer")).toBeVisible();
    await expect(page.getByTestId("report-sponsored-badge")).toBeVisible();
    await expect(page.getByTestId("autotrust-score-card")).toBeVisible();
    await expect(page.getByTestId("odometer-chart-card")).toBeVisible();
    await expect(page.getByTestId("damage-topview-map")).toBeVisible();
    await expect(page.getByTestId("price-history-card")).toBeVisible();
    await expect(page.getByTestId("cost-forecast-card")).toBeVisible();
    await expect(page.getByTestId("negotiation-simulator")).toBeVisible();

    // Testar troca de horizonte na previsão de gastos (12m -> 24m)
    const total12 = await page.getByTestId("cost-forecast-total").innerText();
    await page.getByTestId("cost-horizon-24").click();
    const total24 = await page.getByTestId("cost-forecast-total").innerText();
    expect(total24).not.toBe(total12);

    // Testar recálculo ao vivo no simulador de negociação
    const baseTotal = await page.getByTestId("sim-total-cost").innerText();
    await page.getByTestId("sim-extras-input").fill("2500");
    const updatedTotal = await page.getByTestId("sim-total-cost").innerText();
    expect(updatedTotal).not.toBe(baseTotal);

    // Validar mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 4. Baixar PDF autenticado e validar magic bytes %PDF-
    const pdfHref = await page.getByTestId("autoreport-download-pdf-btn").getAttribute("href");
    expect(pdfHref).toBeTruthy();
    const pdfRes = await page.request.get(pdfHref!);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["content-type"]).toContain("application/pdf");
    const pdfBuf = await pdfRes.body();
    expect(pdfBuf.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    // 5. Biblioteca /app/reports lista o relatório emitido (label canônico + chassi mascarado)
    await page.goto("/app/reports", { waitUntil: "networkidle" });
    await expect(page.getByTestId("reports-library")).toContainText("Toyota Corolla");
    await expect(page.getByTestId("reports-library")).toContainText("Oferecido pelo vendedor");
    await expect(page.getByTestId("reports-library")).toContainText(suffix.slice(-3));

    expect(consoleErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
    await context.close();
  });
});
