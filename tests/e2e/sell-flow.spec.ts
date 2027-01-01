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

function createSyntheticVehiclePngBuffer(): Buffer {
  const width = 240;
  const height = 160;
  const stride = 1 + width * 3;
  const raw = Buffer.alloc(stride * height);

  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 3;
      const inCar = x >= 42 && x <= 198 && y >= 54 && y <= 130;
      const inPlate = x >= 94 && x <= 146 && y >= 110 && y <= 122;
      if (inPlate) {
        raw[px] = 248;
        raw[px + 1] = 248;
        raw[px + 2] = 248;
      } else if (inCar) {
        raw[px] = 42;
        raw[px + 1] = 46;
        raw[px + 2] = 52;
      } else {
        raw[px] = 232;
        raw[px + 1] = 236;
        raw[px + 2] = 240;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const idat = zlib.deflateSync(raw);

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth > window.innerWidth;
  });
  expect(overflow).toBe(false);
}

test.describe("Novo Wizard 5 Passos (/app/sell) — Ciclo 1", () => {
  test("opens directly on Basic Data without Physical Unit jargon, supports 2 drafts without VIN, reload/resume, VIN + plate resolution, terms + sponsorship publish, and mobile layout", async ({
    browser
  }) => {
    const suffix = String(Date.now()).slice(-6);
    const pngBuffer = createSyntheticVehiclePngBuffer();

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

    // 1. Registrar usuário e cair direto no /app/sell
    await page.goto("/auth/register?next=/app/sell", { waitUntil: "networkidle" });
    await page.getByTestId("register-name-input").fill("Mariana Sales");
    await page.getByTestId("register-email-input").fill(`sell5.wizard.${suffix}@example.com`);
    await page.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await page.getByTestId("register-terms-checkbox").check();
    await page.getByTestId("register-submit-btn").click();
    await page.waitForURL("**/app/sell");
    await assertNoHorizontalOverflow(page);

    // 2. Entrada direta no Passo 1 — SEM "Unidade Física do Veículo"
    await expect(page.getByTestId("sell-step1-card")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Unidade Física do Veículo");

    // 3. Criar 1º rascunho SEM VIN
    await page.getByTestId("sell-config-select").selectOption("cfg-toyota-corolla-br-2023-hybrid");
    await page.getByTestId("sell-mfg-year-input").fill("2023");
    await page.getByTestId("sell-model-year-input").fill("2023");
    await page.getByTestId("sell-odometer-input").fill("38000");
    await page.getByTestId("sell-city-input").fill("Curitiba");
    await page.getByTestId("sell-draft-title-input").fill(`Corolla 5Passos ${suffix}`);
    await page.getByTestId("sell-price-input").fill("148000");
    await page.getByTestId("sell-step1-continue-btn").click();

    // Avançou para Etapa 2 (Fotos)
    await expect(page.getByTestId("sell-step2-card")).toBeVisible();

    // 4. Criar 2º rascunho paralelo sem VIN via faixa "Continuar rascunho" -> Novo anúncio
    await expect(page.getByTestId("sell-draft-resume-bar")).toBeVisible();
    await page.getByTestId("sell-resume-bar-new-btn").click();
    await expect(page.getByTestId("sell-step1-card")).toBeVisible();
    await page.getByTestId("sell-odometer-input").fill("22000");
    await page.getByTestId("sell-city-input").fill("São Paulo");
    await page.getByTestId("sell-draft-title-input").fill(`Rascunho Paralelo ${suffix}`);
    await page.getByTestId("sell-price-input").fill("98000");
    await page.getByTestId("sell-step1-continue-btn").click();
    await expect(page.getByTestId("sell-step2-card")).toBeVisible();

    // 5. Recarregar página e retomar 1º rascunho
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByTestId("sell-draft-resume-bar")).toContainText(`Corolla 5Passos ${suffix}`);
    await expect(page.getByTestId("sell-draft-resume-bar")).toContainText(`Rascunho Paralelo ${suffix}`);
    await page
      .locator('[data-testid^="sell-draft-chip-"]')
      .filter({ hasText: `Corolla 5Passos ${suffix}` })
      .locator('[data-testid^="sell-resume-draft-btn-"]')
      .click();
    await expect(page.getByTestId("sell-step2-card")).toBeVisible();

    // 6. Enviar fotos no Passo 2 em ordem sequencial a partir de "Frontal diagonal esquerda"
    const stepPills = page.locator('[data-testid^="sell-capture-step-"]');
    await expect(stepPills.first()).toHaveAttribute("data-testid", "sell-capture-step-front_left_34");
    await expect(page.getByTestId("sell-capture-step-front_left_34")).toHaveAttribute(
      "data-selected",
      "true"
    );
    await expect(page.getByTestId("sell-active-capture-step")).toContainText(
      "Frontal diagonal esquerda"
    );

    // 1ª foto -> entra como front_left_34 e auto-avança para #2 Frente alinhada
    await page.getByTestId("sell-file-input").setInputFiles({
      name: "corolla-front-left-34.png",
      mimeType: "image/png",
      buffer: pngBuffer
    });
    await expect(page.getByTestId("sell-step2-status-msg")).toContainText("Foto enviada");
    await expect(page.getByTestId("sell-photo-card-front_left_34")).toBeVisible();
    await expect(page.getByTestId("sell-capture-step-front")).toHaveAttribute(
      "data-selected",
      "true"
    );
    await expect(page.getByTestId("sell-active-capture-step")).toContainText("Frente alinhada");

    // 2ª foto (sem clicar manualmente) -> entra como front, abaixo de front_left_34, e avança para #3
    await page.getByTestId("sell-file-input").setInputFiles({
      name: "corolla-front.png",
      mimeType: "image/png",
      buffer: pngBuffer
    });
    await expect(page.getByTestId("sell-photo-card-front")).toBeVisible();
    await expect(page.getByTestId("sell-capture-step-front_right_34")).toHaveAttribute(
      "data-selected",
      "true"
    );
    const galleryCardTestIds = await page
      .locator('[data-testid^="sell-photo-card-"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-testid")));
    expect(galleryCardTestIds.indexOf("sell-photo-card-front_left_34")).toBeLessThan(
      galleryCardTestIds.indexOf("sell-photo-card-front")
    );
    await page.getByTestId("sell-step2-continue-btn").click();

    // 7. Passo 3 (Qualificação opcional + anexar PDF e foto de manutenção)
    await expect(page.getByTestId("sell-step3-card")).toBeVisible();
    await page.getByTestId("sell-description-input").fill("Veículo impecável, revisado em concessionária.");
    await page.getByTestId("sell-no-damages-checkbox").check();
    await page.getByTestId("sell-maintenance-file-input").setInputFiles([
      {
        name: "revisao-40k.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4\n%AutoPlatform E2E\n%%EOF\n", "utf8")
      },
      {
        name: "comprovante-oleo.png",
        mimeType: "image/png",
        buffer: pngBuffer
      }
    ]);
    await expect(page.getByTestId("sell-maintenance-upload-status")).toContainText("2 arquivo(s)");
    await expect(page.getByTestId("sell-maintenance-doc-item")).toHaveCount(2);
    await expect(page.getByTestId("sell-has-service-records-checkbox")).toBeChecked();
    await page.getByTestId("sell-step3-continue-btn").click();

    // 8. Passo 4 (Identificação: VIN + placa opcional)
    await expect(page.getByTestId("sell-step4-card")).toBeVisible();
    await expect(page.getByTestId("sell-step4-continue-btn")).toBeDisabled();
    await page.getByTestId("sell-step4-id-type-select").selectOption("chassis_jdm");
    await page.getByTestId("sell-step4-id-value-input").fill(`ZWE211-9${suffix}`);
    await page.getByTestId("sell-step4-plate-input").fill("ABC1D23");
    await page.getByTestId("sell-step4-resolve-btn").click();
    await expect(page.getByTestId("sell-vin-validated-badge")).toBeVisible();
    await page.getByTestId("sell-step4-continue-btn").click();

    // 9. Passo 5 (Revisão, Patrocínio A11, Termos A7 e Publicar)
    await expect(page.getByTestId("sell-step5-card")).toBeVisible();
    await expect(page.getByTestId("sell-preview-btn")).toBeDisabled();
    await page.getByTestId("sell-step5-sponsorship-toggle").check();
    await expect(page.getByTestId("sell-step5-sponsorship-preview-badge")).toContainText(
      "Relatório Liberado pelo Vendedor"
    );
    await page.getByTestId("sell-step5-sponsorship-max-input").fill("15");
    await page.getByTestId("sell-step5-terms-checkbox").check();
    await expect(page.getByTestId("sell-preview-btn")).toBeEnabled();

    // Mobile check (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.getByTestId("sell-preview-btn").click();
    await expect(page.getByTestId("listing-preview-modal")).toBeVisible();
    await expect(page.getByTestId("preview-report-sponsored-badge")).toContainText(
      "Relatório Liberado pelo Vendedor"
    );
    await page.getByTestId("sell-publish-btn").click();
    await expect(page.getByTestId("sell-published-success-card")).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
    await context.close();
  });

  test("handles damages question (Reparado Sim/Não): single photo when Não, before/after pair when Sim, and shows badges in Preview", async ({
    browser
  }) => {
    const suffix = String(Date.now()).slice(-6);
    const pngBuffer = createSyntheticVehiclePngBuffer();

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

    await page.goto("/auth/register?next=/app/sell", { waitUntil: "networkidle" });
    await page.getByTestId("register-name-input").fill("Lucas Avarias");
    await page.getByTestId("register-email-input").fill(`dmg.repair.${suffix}@example.com`);
    await page.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await page.getByTestId("register-terms-checkbox").check();
    await page.getByTestId("register-submit-btn").click();
    await page.waitForURL("**/app/sell");

    // Criar rascunho rápido e ir ao Passo 2
    await page.getByTestId("sell-config-select").selectOption("cfg-toyota-corolla-br-2023-hybrid");
    await page.getByTestId("sell-mfg-year-input").fill("2023");
    await page.getByTestId("sell-model-year-input").fill("2023");
    await page.getByTestId("sell-odometer-input").fill("41000");
    await page.getByTestId("sell-city-input").fill("Curitiba");
    await page.getByTestId("sell-draft-title-input").fill(`Corolla Avarias ${suffix}`);
    await page.getByTestId("sell-price-input").fill("142000");
    await page.getByTestId("sell-step1-continue-btn").click();
    await expect(page.getByTestId("sell-step2-card")).toBeVisible();

    // Foto de capa (#1) para ter galeria principal
    await page.getByTestId("sell-file-input").setInputFiles({
      name: "capa.png",
      mimeType: "image/png",
      buffer: pngBuffer
    });
    await expect(page.getByTestId("sell-photo-card-front_left_34")).toBeVisible();

    // Selecionar #16 Avarias / Detalhes reais
    await page.getByTestId("sell-capture-step-damages").click();
    await expect(page.getByTestId("sell-damage-repaired-no")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    // Quando Não, input não deve ter multiple (somente 1 foto)
    await expect(page.getByTestId("sell-file-input")).not.toHaveAttribute("multiple", "");

    // Enviar 1 foto não reparada
    await page.getByTestId("sell-file-input").setInputFiles({
      name: "avaria-nao-reparada.png",
      mimeType: "image/png",
      buffer: pngBuffer
    });
    await expect(
      page.getByTestId("sell-photo-card-damages").filter({ hasText: "Não reparado" })
    ).toBeVisible();

    // Alternar para Reparado = Sim -> campos Antes e Depois aparecem
    await page.getByTestId("sell-damage-repaired-yes").click();
    await expect(page.getByTestId("sell-damage-repaired-yes")).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await expect(page.getByTestId("sell-damage-before-btn")).toBeVisible();
    await expect(page.getByTestId("sell-damage-after-btn")).toBeVisible();

    await page.getByTestId("sell-damage-before-input").setInputFiles({
      name: "antes-reparo.png",
      mimeType: "image/png",
      buffer: pngBuffer
    });
    await expect(
      page.getByTestId("sell-photo-card-damages").filter({ hasText: "Reparado · Antes" })
    ).toBeVisible();

    await page.getByTestId("sell-damage-after-input").setInputFiles({
      name: "depois-reparo.png",
      mimeType: "image/png",
      buffer: pngBuffer
    });
    await expect(
      page.getByTestId("sell-photo-card-damages").filter({ hasText: "Reparado · Depois" })
    ).toBeVisible();

    // Avançar até Passo 5 e conferir selos na Prévia
    await page.getByTestId("sell-step2-continue-btn").click();
    await expect(page.getByTestId("sell-step3-card")).toBeVisible();
    await page.getByTestId("sell-step3-continue-btn").click();

    await expect(page.getByTestId("sell-step4-card")).toBeVisible();
    await page.getByTestId("sell-step4-id-type-select").selectOption("chassis_jdm");
    await page.getByTestId("sell-step4-id-value-input").fill(`ZWE211-8${suffix}`);
    await page.getByTestId("sell-step4-resolve-btn").click();
    await expect(page.getByTestId("sell-vin-validated-badge")).toBeVisible();
    await page.getByTestId("sell-step4-continue-btn").click();

    await expect(page.getByTestId("sell-step5-card")).toBeVisible();
    await page.getByTestId("sell-step5-terms-checkbox").check();
    await page.getByTestId("sell-preview-btn").click();
    await expect(page.getByTestId("listing-preview-modal")).toBeVisible();
    await expect(page.getByTestId("listing-preview-modal")).toContainText("Não reparado");
    await expect(page.getByTestId("listing-preview-modal")).toContainText("Reparado · Antes");
    await expect(page.getByTestId("listing-preview-modal")).toContainText("Reparado · Depois");

    expect(consoleErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
    await context.close();
  });
});
