import { execFileSync } from "node:child_process";
import zlib from "node:zlib";
import { expect, test } from "@playwright/test";

function grantAdminProfileForE2E(email: string, suffix: string): void {
  const py = [
    "import libsql, sys, datetime",
    "email, suffix = sys.argv[1], sys.argv[2]",
    "conn = libsql.connect('../../.local/dev.db')",
    "row = conn.execute('SELECT id FROM user WHERE email = ?', (email,)).fetchone()",
    "assert row is not None, 'admin user missing'",
    "now = datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')",
    "conn.execute(\"INSERT INTO profiles (id, user_id, profile_type, status, display_name, country_code, preferred_locale, created_at, updated_at) VALUES (?, ?, 'admin', 'active', 'Admin Marco 1', 'BR', 'pt-BR', ?, ?)\", (f'prof-m1-adm-{suffix}', str(row[0]), now, now))",
    "conn.commit()",
    "conn.close()"
  ].join("\n");
  execFileSync("uv", ["run", "--directory", "apps/api", "python", "-c", py, email, suffix], {
    cwd: process.cwd()
  });
}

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
      raw[px] = inCar ? 45 : 230;
      raw[px + 1] = inCar ? 50 : 234;
      raw[px + 2] = inCar ? 58 : 238;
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

test.describe("Marco 1 — Cadastros, Visitante, Particular 1 Grátis, Verificações e WhatsApp", () => {
  test("enforces guest limits, free 1st individual listing + quota release, OTP badges, trade-ins, personal identity for formal offers, math financing simulator, and no internal chat", async ({
    browser
  }) => {
    const suffix = String(Date.now()).slice(-6);
    const pngBuffer = createSyntheticVehiclePngBuffer();

    // 1. Vendedor Particular cadastra com telefone e cidade, confirma OTPs e publica 1º anúncio GRÁTIS
    const ctxSeller = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageSeller = await ctxSeller.newPage();

    await pageSeller.goto("/auth/register", { waitUntil: "networkidle" });
    await pageSeller.getByTestId("register-name-input").fill("Carlos Particular");
    await pageSeller.getByTestId("register-email-input").fill(`m1.seller.${suffix}@example.com`);
    await pageSeller.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageSeller.getByTestId("register-phone-input").fill("+5541999112233");
    await pageSeller.getByTestId("register-city-input").fill("Curitiba");
    await pageSeller.getByTestId("register-terms-checkbox").check();
    await pageSeller.getByTestId("register-submit-btn").click();
    await pageSeller.waitForURL("**/app");

    // Confirmar OTP e-mail e telefone sandbox + selos e veículo de troca sem quota
    await expect(pageSeller.getByTestId("account-verifications-card")).toBeVisible();
    await expect(pageSeller.locator("body")).not.toContainText("Empresa Verificada");
    await pageSeller.getByTestId("req-email-otp-btn").click();
    await expect(pageSeller.getByTestId("email-otp-preview")).toBeVisible();
    await pageSeller.getByTestId("confirm-email-otp-btn").click();
    await expect(pageSeller.getByTestId("badge-email_confirmed")).toBeVisible();

    await pageSeller.getByTestId("req-phone-otp-btn").click();
    await expect(pageSeller.getByTestId("phone-otp-preview")).toBeVisible();
    await pageSeller.getByTestId("confirm-phone-otp-btn").click();
    await expect(pageSeller.getByTestId("badge-phone_confirmed")).toBeVisible();

    await pageSeller.getByTestId("tradein-title-input").fill(`Fit Troca ${suffix}`);
    await pageSeller.getByTestId("tradein-summary-input").fill("Honda Fit EXL 2020");
    await pageSeller.getByTestId("tradein-submit-btn").click();
    await expect(pageSeller.locator('[data-testid^="tradein-item-"]').first()).toBeVisible();

    // Publicar 1º anúncio gratuito via /app/sell (sem comprar pacote)
    await pageSeller.getByTestId("hub-sell-link").click();
    await pageSeller.waitForURL("**/app/sell");
    await pageSeller.getByTestId("sell-activate-private_seller").click();
    await pageSeller
      .getByTestId("sell-veh-config-select")
      .selectOption("cfg-toyota-corolla-br-2023-hybrid");
    await pageSeller.getByTestId("sell-veh-id-type-select").selectOption("chassis_jdm");
    await pageSeller.getByTestId("sell-veh-id-value-input").fill(`ZWE211-1${suffix}`);
    await pageSeller.getByTestId("sell-veh-odometer-input").fill("45000");

    await pageSeller.getByTestId("sell-draft-title-input").fill(`Corolla Gratuito ${suffix}`);
    await pageSeller.getByTestId("sell-draft-price-input").fill("142000");
    await pageSeller.getByTestId("sell-create-draft-btn").click();

    await pageSeller.getByTestId("sell-file-input").setInputFiles({
      name: "corolla-free.png",
      mimeType: "image/png",
      buffer: pngBuffer
    });
    await expect(pageSeller.getByTestId("sell-status-msg")).toContainText("Foto enviada");
    await expect(pageSeller.getByTestId("sell-goto-step-3")).toBeEnabled();
    await pageSeller.getByTestId("sell-goto-step-3").click();

    await expect(pageSeller.getByTestId("sell-free-quota-banner")).toBeVisible();
    await pageSeller.getByTestId("sell-goto-step-4").click();
    await pageSeller.getByTestId("sell-publish-city-input").fill("Curitiba");
    await pageSeller.getByTestId("sell-preview-btn").click();
    await expect(pageSeller.getByTestId("listing-preview-modal")).toBeVisible();
    await pageSeller.getByTestId("sell-publish-btn").click();
    await expect(pageSeller.getByTestId("sell-publish-success")).toBeVisible();

    const listingHref = await pageSeller.getByTestId("sell-view-listing-link").getAttribute("href");
    const listingId = listingHref!.replace("/marketplace/", "");

    // 2. Visitante (GUEST) na página de Marketplace, Comparador e Detalhe do Anúncio
    const ctxGuest = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageGuest = await ctxGuest.newPage();

    await pageGuest.goto("/marketplace", { waitUntil: "networkidle" });
    await pageGuest.getByTestId("marketplace-intent-input").fill("Corolla em Curitiba");
    await pageGuest.getByTestId("marketplace-intent-btn").click();
    await expect(pageGuest.getByTestId("guest-ai-cta")).toBeVisible();

    await pageGuest.goto("/compare", { waitUntil: "networkidle" });
    await expect(pageGuest.getByTestId("compare-guest-limit-notice")).toBeVisible();
    await pageGuest.getByTestId("compare-slot-c").selectOption(`listing:${listingId}`);
    await pageGuest.getByTestId("compare-submit-btn").click();
    await expect(pageGuest.locator("body")).toContainText("Corolla Gratuito");

    await pageGuest.goto(`/marketplace/${listingId}`, { waitUntil: "networkidle" });
    await expect(pageGuest.getByTestId("guest-listing-gate")).toBeVisible();
    await expect(pageGuest.getByTestId("whatsapp-click-btn")).toHaveCount(0);
    await expect(pageGuest.getByTestId("financing-simulator-card")).toHaveCount(0);
    await ctxGuest.close();

    // 3. Comprador cadastrado: simula financiamento e clica WhatsApp; bloqueado de oferta formal até verificação pessoal
    const ctxBuyer = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageBuyer = await ctxBuyer.newPage();
    await pageBuyer.goto("/auth/register", { waitUntil: "networkidle" });
    await pageBuyer.getByTestId("register-name-input").fill("Bruno Comprador");
    await pageBuyer.getByTestId("register-email-input").fill(`m1.buyer.${suffix}@example.com`);
    await pageBuyer.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageBuyer.getByTestId("register-terms-checkbox").check();
    await pageBuyer.getByTestId("register-submit-btn").click();
    await pageBuyer.waitForURL("**/app");

    await pageBuyer.goto(`/marketplace/${listingId}`, { waitUntil: "networkidle" });
    await expect(pageBuyer.getByTestId("offer-identity-required-banner")).toBeVisible();
    await expect(pageBuyer.getByTestId("chat-initial-message-input")).toHaveCount(0);

    await pageBuyer.getByTestId("financing-submit-btn").click();
    await expect(pageBuyer.getByTestId("financing-result-box")).toBeVisible();

    await pageBuyer.getByTestId("whatsapp-click-btn").click();
    await expect(pageBuyer.getByTestId("whatsapp-tracked-link")).toBeVisible();

    // Tentar enviar oferta sem identidade verificada -> erro 403 exibido
    await pageBuyer.getByTestId("offer-submit-btn").click();
    await expect(pageBuyer.getByTestId("commercial-detail-error")).toContainText("identidade");

    // Submeter identidade pessoal e aprovar via Admin dedicado
    await pageBuyer.goto("/app", { waitUntil: "networkidle" });
    await pageBuyer.getByTestId("identity-doc-number-input").fill("***.222.333-**");
    await pageBuyer.getByTestId("identity-submit-btn").click();
    await expect(pageBuyer.locator("body")).toContainText("Identidade pessoal enviada para revisão");

    const ctxAdmin = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageAdmin = await ctxAdmin.newPage();
    const adminEmail = `m1.admin.${suffix}@example.com`;
    await pageAdmin.goto("/auth/register", { waitUntil: "networkidle" });
    await pageAdmin.getByTestId("register-name-input").fill("Admin Marco 1");
    await pageAdmin.getByTestId("register-email-input").fill(adminEmail);
    await pageAdmin.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageAdmin.getByTestId("register-terms-checkbox").check();
    await pageAdmin.getByTestId("register-submit-btn").click();
    await pageAdmin.waitForURL("**/app");

    grantAdminProfileForE2E(adminEmail, suffix);

    await pageAdmin.reload({ waitUntil: "networkidle" });
    await pageAdmin
      .locator("div", { hasText: `m1.buyer.${suffix}@example.com` })
      .last()
      .locator('[data-testid^="admin-approve-id-"]')
      .click();
    await expect(pageAdmin.locator("body")).toContainText("Revisão administrativa registrada (approved)");
    await ctxAdmin.close();

    // Agora oferta formal do comprador passa com sucesso
    await pageBuyer.goto(`/marketplace/${listingId}`, { waitUntil: "networkidle" });
    await pageBuyer.getByTestId("offer-submit-btn").click();
    await expect(pageBuyer.getByTestId("offer-success-banner")).toContainText("Mesa de Negócios");
    await ctxBuyer.close();

    // 4. Vendedor marca 1º anúncio como vendido e libera a quota gratuita
    await pageSeller.goto("/app/sell", { waitUntil: "networkidle" });
    await pageSeller.getByTestId("sell-step-3").click();
    await expect(pageSeller.getByTestId("sell-quota-exhausted-banner")).toBeVisible();
    await pageSeller.getByTestId(`close-listing-sold-${listingId}`).click();
    await expect(pageSeller.getByTestId("sell-free-quota-banner")).toBeVisible();

    await ctxSeller.close();
  });
});
