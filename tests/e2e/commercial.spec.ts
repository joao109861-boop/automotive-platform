import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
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
    "conn.execute(\"INSERT INTO profiles (id, user_id, profile_type, status, display_name, country_code, preferred_locale, created_at, updated_at) VALUES (?, ?, 'admin', 'active', 'Admin Revisor', 'BR', 'pt-BR', ?, ?)\", (f'prof-adm-{suffix}', str(row[0]), now, now))",
    "conn.commit()",
    "conn.close()"
  ].join("\n");
  execFileSync("uv", ["run", "--directory", "apps/api", "python", "-c", py, email, suffix], {
    cwd: process.cwd()
  });
}

const EVIDENCE_DIR = path.resolve(process.cwd(), "docs/evidence/etapa-07");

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

test.describe("Etapa 07 — Comercialização, Ofertas, Permutas e Chat E2E", () => {
  test("buys sandbox package, consumes on publish, receives threshold-protected simple offer, exchange proposal, chat polling, PRO subscription & expiration, and IDOR checks", async ({
    browser
  }) => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    const suffix = String(Date.now()).slice(-6);
    const pngBuffer = createSyntheticVehiclePngBuffer();

    const contextA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageA = await contextA.newPage();
    const consoleErrorsA: string[] = [];
    pageA.on("console", (msg) => {
      if (msg.type() === "error") consoleErrorsA.push(msg.text());
    });

    // 1. Register Seller A
    await pageA.goto("/auth/register", { waitUntil: "networkidle" });
    await pageA.getByTestId("register-name-input").fill("Diego Carvalho");
    await pageA.getByTestId("register-email-input").fill(`comm.seller.${suffix}@example.com`);
    await pageA.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageA.getByTestId("register-terms-checkbox").check();
    await pageA.getByTestId("register-submit-btn").click();
    await pageA.waitForURL("**/app");

    // 2. Navigate to /app/commercial -> acquire sandbox_private_30d order (clock NOT started)
    await pageA.getByTestId("hub-commercial-link").click();
    await pageA.waitForURL("**/app/commercial");
    await pageA.getByTestId("buy-package-sandbox_private_30d").click();
    await expect(pageA.getByTestId("commercial-feedback")).toContainText("webhook HMAC");
    await expect(pageA.locator('[data-testid^="order-item-"]').first()).toContainText(
      "paid_sandbox"
    );

    // 3. Register physical vehicle + AutoStudio draft -> upload/approve -> publish consuming paid order
    await pageA.goto("/app/vehicles", { waitUntil: "networkidle" });
    await pageA
      .getByTestId("vehicle-config-select")
      .selectOption("cfg-toyota-corolla-br-2023-hybrid");
    await pageA.getByTestId("vehicle-id-type-select").selectOption("chassis_jdm");
    await pageA.getByTestId("vehicle-id-value-input").fill(`ZWE211-9${suffix}`);
    await pageA.getByTestId("vehicle-odometer-input").fill("45000");
    await pageA.getByTestId("vehicle-submit-btn").click();
    await expect(pageA.locator('[data-testid^="vehicle-item-"]').first()).toBeVisible();

    await pageA.getByTestId("vehicles-autostudio-link").click();
    await pageA.waitForURL("**/app/autostudio");
    await pageA.getByTestId("draft-title-input").fill(`Corolla Comercial ${suffix}`);
    await pageA.getByTestId("draft-create-btn").click();
    await expect(pageA.getByTestId("autostudio-status-msg")).toContainText("Rascunho criado");

    await pageA.getByTestId("autostudio-file-input").setInputFiles({
      name: "corolla-comm.png",
      mimeType: "image/png",
      buffer: pngBuffer
    });
    await pageA.getByTestId("autostudio-upload-btn").click();
    await expect(pageA.getByTestId("media-version-public_original_anonymized")).toBeVisible();
    await pageA.getByTestId("approve-all-btn").click();
    await expect(pageA.getByTestId("autostudio-status-msg")).toContainText("aprovada");

    await expect(pageA.getByTestId("publish-order-select")).toBeVisible();
    await pageA.getByTestId("publish-amount-input").fill("14800000");
    await pageA.getByTestId("publish-city-input").fill("Curitiba");
    await pageA
      .getByTestId("publish-description-input")
      .fill("Unidade comercializada com ordem sandbox consumida na publicação.");
    await pageA.getByTestId("publish-submit-btn").click();
    await expect(pageA.getByTestId("publish-success-banner")).toBeVisible();

    const publishedHref = await pageA
      .getByTestId("view-published-listing-link")
      .getAttribute("href");
    const listingId = publishedHref!.replace("/marketplace/", "");

    // 4. Seller A sets private offer threshold (R$ 145.000) on /app/commercial
    await pageA.goto("/app/commercial", { waitUntil: "networkidle" });
    await pageA.getByTestId("tab-offers").click();
    await pageA.getByTestId("threshold-listing-select").selectOption(listingId);
    await pageA.getByTestId("threshold-amount-input").fill("14500000");
    await pageA.getByTestId("threshold-save-btn").click();
    await expect(pageA.getByTestId("commercial-feedback")).toContainText("oculto aos compradores");

    // 5. Buyer B registers in separate context -> verifies private threshold is NEVER leaked & interacts
    const contextB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageB = await contextB.newPage();
    const consoleErrorsB: string[] = [];
    pageB.on("console", (msg) => {
      if (msg.type() === "error") consoleErrorsB.push(msg.text());
    });

    await pageB.goto("/auth/register", { waitUntil: "networkidle" });
    await pageB.getByTestId("register-name-input").fill("Helena Duarte");
    await pageB.getByTestId("register-email-input").fill(`comm.buyer.${suffix}@example.com`);
    await pageB.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageB.getByTestId("register-terms-checkbox").check();
    await pageB.getByTestId("register-submit-btn").click();
    await pageB.waitForURL("**/app");

    // Buyer B blocked from reading Seller A's threshold (403) and B2B dealer network (403)
    const thresholdIdor = await pageB.request.get(
      `/api/commercial/listings/${listingId}/threshold`
    );
    expect(thresholdIdor.status()).toBe(403);
    const b2bIdor = await pageB.request.get("/api/commercial/exchanges/b2b");
    expect(b2bIdor.status()).toBe(403);

    // Buyer B submits personal identity and gets approved by dedicated Admin before formal offer
    await pageB.getByTestId("identity-doc-number-input").fill("***.999.888-**");
    await pageB.getByTestId("identity-submit-btn").click();
    await expect(pageB.locator("body")).toContainText("Identidade pessoal enviada para revisão");

    const contextAdmin = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageAdmin = await contextAdmin.newPage();
    const adminEmail = `comm.admin.${suffix}@example.com`;
    await pageAdmin.goto("/auth/register", { waitUntil: "networkidle" });
    await pageAdmin.getByTestId("register-name-input").fill("Admin Revisor");
    await pageAdmin.getByTestId("register-email-input").fill(adminEmail);
    await pageAdmin.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageAdmin.getByTestId("register-terms-checkbox").check();
    await pageAdmin.getByTestId("register-submit-btn").click();
    await pageAdmin.waitForURL("**/app");

    grantAdminProfileForE2E(adminEmail, suffix);

    await pageAdmin.reload({ waitUntil: "networkidle" });
    const buyerRow = pageAdmin
      .locator("div", { hasText: `comm.buyer.${suffix}@example.com` })
      .last()
      .locator('[data-testid^="admin-approve-id-"]');
    await buyerRow.click();
    await expect(pageAdmin.locator("body")).toContainText("Revisão administrativa registrada (approved)");
    await contextAdmin.close();

    await pageB.goto(`/marketplace/${listingId}`, { waitUntil: "networkidle" });
    await expect(pageB.getByTestId("chat-initial-message-input")).toHaveCount(0);
    await pageB.getByTestId("offer-amount-input").fill("14600000");
    await pageB.getByTestId("offer-message-input").fill("Proposta à vista sem financiamento.");
    await pageB.getByTestId("offer-submit-btn").click();
    await expect(pageB.getByTestId("offer-success-banner")).toContainText("Mesa de Negócios");

    await pageB.getByTestId("exchange-summary-input").fill("Honda Civic Touring 2021 + volta");
    await pageB.getByTestId("exchange-diff-input").fill("1800000");
    await pageB.getByTestId("exchange-submit-btn").click();
    await expect(pageB.getByTestId("exchange-success-banner")).toContainText(
      "Proposta de permuta registrada"
    );

    await pageB.getByTestId("whatsapp-click-btn").click();
    await expect(pageB.getByTestId("whatsapp-tracked-link")).toBeVisible();

    await pageB.screenshot({
      path: path.join(EVIDENCE_DIR, "listing-offers-chat-desktop-1440x900.png"),
      fullPage: true
    });

    // 6. Seller A checks Offers & Notifications (without internal chat)
    await pageA.reload({ waitUntil: "networkidle" });
    await pageA.getByTestId("tab-offers").click();
    await expect(pageA.locator('[data-testid^="offer-threshold-met-badge-"]').first()).toBeVisible();
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "commercial-offers-desktop-1440x900.png"),
      fullPage: true
    });
    await pageA.locator('[data-testid^="archive-offer-"]').first().click();

    await pageA.getByTestId("tab-chat").click();
    await expect(pageA.locator('[data-testid^="notification-item-"]').first()).toBeVisible();
    await expect(pageA.getByTestId("chat-reply-input")).toHaveCount(0);

    // 7. Seller A activates PRO sandbox subscription (unlimited listings + bounded credits) & tests expiration
    await pageA.getByTestId("tab-plans").click();
    await pageA.getByTestId("buy-plan-pro_independent_monthly").click();
    await expect(pageA.locator('[data-testid^="sub-item-"]').first()).toContainText("active");
    await expect(pageA.getByTestId("commercial-credits-badge")).toContainText("55 disp.");

    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "commercial-hub-desktop-1440x900.png"),
      fullPage: true
    });

    // Mobile responsive check (390x844)
    await pageA.setViewportSize({ width: 390, height: 844 });
    const overflow = await pageA.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "commercial-hub-mobile-390x844.png"),
      fullPage: true
    });
    await pageA.setViewportSize({ width: 1440, height: 900 });

    // Simulate expiration and verify status transitions to expired
    await pageA.locator('[data-testid^="expire-sub-"]').first().click();
    await expect(pageA.locator('[data-testid^="sub-item-"]').first()).toContainText("expired");

    expect(consoleErrorsA).toEqual([]);
    expect(consoleErrorsB).toEqual([]);
    await contextA.close();
    await contextB.close();
  });
});
