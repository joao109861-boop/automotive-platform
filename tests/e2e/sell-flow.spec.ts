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

test.describe("Fluxo Unificado de Anúncio e Venda (/app/sell)", () => {
  test("navigates from Home Sell shortcut, authenticates with ?next=/app/sell, completes 4-step wizard, and verifies mobile layout", async ({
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

    // 1. Home: verificar botão Vender no Header e painel contextual na Home
    await page.goto("/", { waitUntil: "networkidle" });
    await assertNoHorizontalOverflow(page);
    await expect(page.getByTestId("header-sell-link")).toBeVisible();

    await page.getByTestId("shortcut-sell").click();
    await expect(page.getByTestId("home-sell-panel")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("entra nas Etapas 05–07");

    // Checar também responsividade mobile (390x844) na Home com painel aberto
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    // 2. Clicar em "Iniciar anúncio agora" deslogado -> /auth/login?next=/app/sell -> cadastro preserva next
    await page.getByTestId("home-sell-start-btn").click();
    await page.waitForURL((url) => url.pathname === "/auth/login" && url.searchParams.get("next") === "/app/sell");

    await page.getByRole("link", { name: /Cadastre-se/i }).click();
    await page.waitForURL((url) => url.pathname === "/auth/register" && url.searchParams.get("next") === "/app/sell");

    await page.getByTestId("register-name-input").fill("Mariana Sales");
    await page.getByTestId("register-email-input").fill(`sell.wizard.${suffix}@example.com`);
    await page.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await page.getByTestId("register-terms-checkbox").check();
    await page.getByTestId("register-submit-btn").click();
    await page.waitForURL("**/app/sell");
    await assertNoHorizontalOverflow(page);

    // 3. Passo 1: Ativar perfil Particular + cadastrar unidade física inline + criar rascunho com preço humano
    await page.getByTestId("sell-activate-private_seller").click();
    await expect(page.getByTestId("sell-active-profile")).toContainText("Vendedor Particular");

    await page
      .getByTestId("sell-veh-config-select")
      .selectOption("cfg-toyota-corolla-br-2023-hybrid");
    await page.getByTestId("sell-veh-id-type-select").selectOption("chassis_jdm");
    await page.getByTestId("sell-veh-id-value-input").fill(`ZWE211-5${suffix}`);
    await page.getByTestId("sell-veh-submit-btn").click();
    await expect(page.getByTestId("sell-vehicle-select")).toBeVisible();

    await page.getByTestId("sell-draft-title-input").fill(`Corolla Hybrid Unificado ${suffix}`);
    await page.getByTestId("sell-draft-price-input").fill("148000");
    await page.getByTestId("sell-create-draft-btn").click();

    // 4. Passo 2: Upload de foto, orçamento + showroom virtual e aprovação em lote
    await expect(page.getByTestId("sell-file-input")).toBeVisible();
    await page.getByTestId("sell-file-input").setInputFiles({
      name: "corolla-sell.png",
      mimeType: "image/png",
      buffer: pngBuffer
    });
    await page.getByTestId("sell-upload-btn").click();
    await expect(page.getByTestId("sell-status-msg")).toContainText("Foto validada");

    await page.getByTestId("sell-quote-btn").click();
    await expect(page.getByTestId("sell-quote-panel")).toBeVisible();

    await page.getByTestId("sell-run-showroom-btn").click();
    await expect(page.getByTestId("sell-status-msg")).toContainText("Showroom virtual gerado");

    await page.getByTestId("sell-approve-all-btn").click();
    await expect(page.getByTestId("sell-goto-step-3")).toBeEnabled();
    await page.getByTestId("sell-goto-step-3").click();

    // 5. Passo 3: Ativar pacote sandbox particular inline e avançar
    await page.getByTestId("sell-buy-pkg-sandbox_private_30d").click();
    await expect(page.getByTestId("sell-paid-orders-box")).toBeVisible();
    await page.getByTestId("sell-goto-step-4").click();

    // 6. Passo 4: Revisar, publicar, configurar Mesa de Negócios e abrir anúncio publicado
    await expect(page.getByTestId("sell-publish-price-input")).toHaveValue("148000");
    await page.getByTestId("sell-publish-city-input").fill("Curitiba");
    await page.getByTestId("sell-publish-btn").click();

    await expect(page.getByTestId("sell-publish-success")).toBeVisible();
    await page.getByTestId("sell-threshold-input").fill("142000");
    await page.getByTestId("sell-threshold-save-btn").click();
    await expect(page.getByTestId("sell-threshold-save-btn")).toContainText("Limiar salvo");

    // Verificar mobile (390x844) no /app/sell antes de abrir o anúncio
    await page.setViewportSize({ width: 390, height: 844 });
    await assertNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.getByTestId("sell-view-listing-link").click();
    await page.waitForURL("**/marketplace/*");
    await expect(page.locator("body")).toContainText(`Corolla Hybrid Unificado ${suffix}`);
    await expect(page.locator("body")).toContainText("148.000");

    expect(consoleErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
    await context.close();
  });
});
