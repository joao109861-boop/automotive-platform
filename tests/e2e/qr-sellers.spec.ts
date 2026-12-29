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
      const inCar = x >= 40 && x <= 200 && y >= 50 && y <= 132;
      raw[px] = inCar ? 45 : 230;
      raw[px + 1] = inCar ? 50 : 234;
      raw[px + 2] = inCar ? 58 : 240;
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

test.describe("QR Code, Compartilhamento, Equipe Comercial & WhatsApp", () => {
  test("dealer manages sellers, publishes with QR & sheet preview, mobile QR scan works, and metrics update", async ({
    browser
  }) => {
    test.setTimeout(120_000);
    const suffix = String(Date.now()).slice(-6);
    const pngBuffer = createSyntheticVehiclePngBuffer();

    const dealerContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const dealerPage = await dealerContext.newPage();
    const consoleErrors: string[] = [];
    const serverErrors: string[] = [];
    dealerPage.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    dealerPage.on("response", (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
      if (res.status() === 404) serverErrors.push(`404 ${res.url()}`);
    });

    // 1. Cadastrar lojista e criar organização dealer
    await dealerPage.goto("/auth/register", { waitUntil: "networkidle" });
    await dealerPage.getByTestId("register-name-input").fill(`Loja QR ${suffix}`);
    await dealerPage.getByTestId("register-email-input").fill(`qr.dealer.${suffix}@example.com`);
    await dealerPage.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await dealerPage.getByTestId("register-terms-checkbox").check();
    await dealerPage.getByTestId("register-submit-btn").click();
    await dealerPage.waitForURL("**/app");

    await dealerPage.getByTestId("create-org-type-select").selectOption("dealer");
    await dealerPage.getByTestId("create-org-name-input").fill(`AutoPrime ${suffix}`);
    await dealerPage.getByTestId("create-org-address-input").fill("Av. Paulista, 1200");
    await dealerPage.getByTestId("create-org-submit").click();
    await expect(
      dealerPage.locator('[data-testid^="org-card-"]').filter({ hasText: `AutoPrime ${suffix}` })
    ).toBeVisible();

    // 2. Acessar Equipe Comercial (/app/team) e cadastrar vendedor sem conta prévia
    await dealerPage.goto("/app/team", { waitUntil: "networkidle" });
    await expect(dealerPage.getByTestId("commercial-team-console")).toBeVisible();
    await dealerPage.getByTestId("seller-fullname-input").fill("Carlos Eduardo Mendes");
    await dealerPage.getByTestId("seller-displayname-input").fill("Carlos Mendes");
    await dealerPage.getByTestId("seller-whatsapp-input").fill("+5511988887777");
    await dealerPage.getByTestId("seller-submit-btn").click();
    await expect(dealerPage.getByTestId("team-status-msg")).toContainText("Vendedor cadastrado");
    await expect(dealerPage.locator("body")).toContainText("Carlos Mendes");

    // 3. Publicar anúncio no /app/sell selecionando vendedor responsável + código de estoque
    await dealerPage.goto("/app/sell", { waitUntil: "networkidle" });
    await dealerPage.getByTestId("sell-activate-dealer").click();

    await dealerPage
      .getByTestId("sell-veh-config-select")
      .selectOption("cfg-toyota-corolla-br-2023-hybrid");
    await dealerPage.getByTestId("sell-veh-id-type-select").selectOption("chassis_jdm");
    await dealerPage.getByTestId("sell-veh-id-value-input").fill(`ZWE211-Q${suffix}`);
    await dealerPage.getByTestId("sell-veh-odometer-input").fill("45000");

    await dealerPage.getByTestId("sell-draft-title-input").fill(`Corolla QR ${suffix}`);
    await dealerPage.getByTestId("sell-draft-price-input").fill("154900");
    await dealerPage.getByTestId("sell-create-draft-btn").click();

    await expect(dealerPage.getByTestId("sell-file-input")).toBeVisible();
    await dealerPage.getByTestId("sell-file-input").setInputFiles({
      name: "corolla-qr.png",
      mimeType: "image/png",
      buffer: pngBuffer
    });
    await expect(dealerPage.getByTestId("sell-status-msg")).toContainText("Foto enviada");

    await expect(dealerPage.getByTestId("sell-quote-btn")).toBeDisabled();
    await expect(dealerPage.getByTestId("sell-run-showroom-btn")).toBeDisabled();
    await expect(dealerPage.getByTestId("sell-goto-step-3")).toBeEnabled();
    await dealerPage.getByTestId("sell-goto-step-3").click();

    // Ativar plano sandbox dealer
    await dealerPage.getByTestId("sell-buy-plan-prof_plus").click();
    await dealerPage.getByTestId("sell-goto-step-4").click();

    // Selecionar vendedor responsável + código em estoque e publicar
    const sellerOptions = await dealerPage
      .getByTestId("sell-responsible-seller-select")
      .locator("option")
      .allTextContents();
    expect(sellerOptions.some((opt) => opt.includes("Carlos Mendes"))).toBe(true);
    const carlosVal = await dealerPage
      .getByTestId("sell-responsible-seller-select")
      .locator("option", { hasText: "Carlos Mendes" })
      .getAttribute("value");
    if (carlosVal) {
      await dealerPage.getByTestId("sell-responsible-seller-select").selectOption(carlosVal);
    }
    await dealerPage.getByTestId("sell-stock-code-input").fill(`PM-${suffix}`);
    await dealerPage.getByTestId("sell-preview-btn").click();
    await expect(dealerPage.getByTestId("listing-preview-modal")).toBeVisible();
    await expect(dealerPage.getByTestId("sell-preview-page-view")).toContainText(
      "Loja Física / Concessionária"
    );
    await dealerPage.getByTestId("sell-publish-btn").click();

    // 4. Validar painel pós-publicação: QR Code, URL permanente e estúdio de ficha comercial
    await expect(dealerPage.getByTestId("listing-share-panel")).toBeVisible();
    await expect(dealerPage.getByTestId("listing-qr-image")).toBeVisible();
    await expect(dealerPage.getByTestId("share-panel-responsible-seller")).toContainText(
      "Carlos Mendes"
    );
    const publicUrlText = (await dealerPage.getByTestId("listing-public-url").textContent()) ?? "";
    const publicPath = new URL(publicUrlText.trim()).pathname;
    expect(publicPath.startsWith("/v/AF-")).toBe(true);

    await dealerPage.getByTestId("share-print-sheet-btn").click();
    await expect(dealerPage.getByTestId("commercial-sheet-studio")).toBeVisible();
    await dealerPage.getByTestId("sheet-format-select").selectOption("label_100x100");
    await expect(dealerPage.getByTestId("sheet-preview-card")).toContainText(
      "Escaneie o QR Code"
    );

    // 5. Visitante em smartphone (390x844) acessa diretamente /v/{publicId}?src=qr_vehicle
    const mobileGuestContext = await browser.newContext({
      viewport: { width: 390, height: 844 }
    });
    const mobilePage = await mobileGuestContext.newPage();
    await mobilePage.goto(`${publicPath}?src=qr_vehicle`, { waitUntil: "networkidle" });
    await assertNoHorizontalOverflow(mobilePage);
    await expect(mobilePage.locator("body")).toContainText(`Corolla QR ${suffix}`);
    await expect(mobilePage.getByTestId("guest-listing-gate")).toBeVisible();
    // Telefone do vendedor NUNCA deve vazar na página para visitante
    await expect(mobilePage.locator("body")).not.toContainText("+5511988887777");

    // 6. Comprador autenticado acessa /v/{publicId}?src=qr_vehicle e clica em Falar com vendedor
    await mobilePage.goto(`/auth/register?next=${encodeURIComponent(`${publicPath}?src=qr_vehicle`)}`, {
      waitUntil: "networkidle"
    });
    await mobilePage.getByTestId("register-name-input").fill(`Buyer QR ${suffix}`);
    await mobilePage.getByTestId("register-email-input").fill(`qr.buyer.${suffix}@example.com`);
    await mobilePage.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await mobilePage.getByTestId("register-terms-checkbox").check();
    await mobilePage.getByTestId("register-submit-btn").click();
    await mobilePage.waitForURL(`**${publicPath}**`);

    await mobilePage.getByTestId("whatsapp-click-btn").click();
    await expect(mobilePage.getByTestId("whatsapp-editable-message")).toBeVisible();
    const waText = await mobilePage.getByTestId("whatsapp-editable-message").inputValue();
    expect(waText).toContain("visita à loja");
    const waHref = await mobilePage.getByTestId("whatsapp-tracked-link").getAttribute("href");
    expect(waHref).toContain("https://wa.me/5511988887777");
    await mobileGuestContext.close();

    // 7. Conferir aba Métricas QR & Vendedores em /app/inventory
    await dealerPage.goto("/app/inventory", { waitUntil: "networkidle" });
    await dealerPage.getByTestId("inventory-tab-qr-metrics").click();
    await expect(dealerPage.getByTestId("qr-metrics-dashboard")).toBeVisible();
    await expect(dealerPage.getByTestId("qr-metrics-dashboard")).toContainText("Carlos Mendes");

    expect(serverErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
    await dealerContext.close();
  });
});
