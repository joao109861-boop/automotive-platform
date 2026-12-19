import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { expect, test } from "@playwright/test";

const EVIDENCE_DIR = path.resolve(process.cwd(), "docs/evidence/etapa-06");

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

test.describe("Etapa 06 — Marketplace E2E", () => {
  test("publishes sandbox listing from AutoStudio, runs natural-language intent search with Match Score, inspects TCO & privacy on detail, favorites, and compares listing vs catalog", async ({
    browser
  }) => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    const suffix = String(Date.now()).slice(-6);
    const pngBuffer = createSyntheticVehiclePngBuffer();

    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // 1. Register Seller
    await page.goto("/auth/register", { waitUntil: "networkidle" });
    await page.getByTestId("register-name-input").fill("Rafael Mendes");
    await page.getByTestId("register-email-input").fill(`mkt.seller.${suffix}@example.com`);
    await page.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await page.getByTestId("register-terms-checkbox").check();
    await page.getByTestId("register-submit-btn").click();
    await page.waitForURL("**/app");

    // 2. Register Physical Vehicle linked to Vehicle Master configuration
    await page.getByTestId("hub-vehicles-link").click();
    await page.waitForURL("**/app/vehicles");
    await page.getByTestId("vehicle-config-select").selectOption("cfg-toyota-corolla-br-2023-hybrid");
    await page.getByTestId("vehicle-id-type-select").selectOption("chassis_jdm");
    await page.getByTestId("vehicle-id-value-input").fill(`ZWE211-8${suffix}`);
    await page.getByTestId("vehicle-odometer-input").fill("45000");
    await page.getByTestId("vehicle-submit-btn").click();
    await expect(page.locator('[data-testid^="vehicle-item-"]').first()).toBeVisible();

    // 3. AutoStudio draft -> upload PNG -> approve anonymized image -> controlled publish
    await page.getByTestId("vehicles-autostudio-link").click();
    await page.waitForURL("**/app/autostudio");

    await page.getByTestId("draft-title-input").fill(`Toyota Corolla Altis Hybrid ${suffix}`);
    await page.getByTestId("draft-create-btn").click();
    await expect(page.getByTestId("autostudio-status-msg")).toContainText("Rascunho criado");

    await page.getByTestId("autostudio-file-input").setInputFiles({
      name: "corolla-hybrid-front.png",
      mimeType: "image/png",
      buffer: pngBuffer
    });
    await page.getByTestId("autostudio-upload-btn").click();
    await expect(page.getByTestId("media-version-public_original_anonymized")).toBeVisible();

    await page.getByTestId("approve-all-btn").click();
    await expect(page.getByTestId("autostudio-status-msg")).toContainText("aprovada");

    await page.getByTestId("publish-package-select").selectOption("sandbox_private_30d");
    await page.getByTestId("publish-amount-input").fill("14800000");
    await page.getByTestId("publish-city-input").fill("Curitiba");
    await page.getByTestId("publish-description-input").fill(
      "Corolla Altis Hybrid preparado no AutoStudio com anonimização pública."
    );
    await page.getByTestId("publish-submit-btn").click();

    await expect(page.getByTestId("publish-success-banner")).toBeVisible();
    const publishedHref = await page
      .getByTestId("view-published-listing-link")
      .getAttribute("href");
    expect(publishedHref).toMatch(/^\/marketplace\/.+/);
    const listingId = publishedHref!.replace("/marketplace/", "");

    // 4. Explore Marketplace -> run natural-language intent search & Match Score
    await page.goto("/marketplace", { waitUntil: "networkidle" });
    await page
      .getByTestId("marketplace-intent-input")
      .fill("sedan híbrido no Brasil até 150 mil com permuta");
    await page.getByTestId("marketplace-intent-btn").click();

    await expect(page.getByTestId("marketplace-intent-explanation")).toContainText(
      "paidCallBlocked=true"
    );
    await expect(page.getByTestId(`marketplace-listing-card-${listingId}`)).toBeVisible();
    await expect(page.getByTestId(`match-score-${listingId}`)).toContainText("Match");

    // 5. Toggle favorite on the published listing & verify via BFF
    await page.getByTestId(`toggle-favorite-${listingId}`).click();
    await expect(page.getByTestId(`toggle-favorite-${listingId}`)).toHaveClass(/bg-\[#FF6B00\]/);
    const favRes = await page.request.get("/api/marketplace/favorites");
    expect(favRes.status()).toBe(200);
    const favPayload = (await favRes.json()) as Array<{ listingId: string }>;
    expect(favPayload.some((i) => i.listingId === listingId)).toBe(true);

    // 6. Voice-intent BFF endpoint sandbox check (paidCallBlocked=true)
    const voiceRes = await page.request.post("/api/marketplace/voice-intent", {
      data: { query: "SUV PHEV no Brasil", inputMode: "voice" }
    });
    expect(voiceRes.status()).toBe(200);
    const voiceData = (await voiceRes.json()) as {
      intent: { paidCallBlocked: boolean; fuelType: string };
    };
    expect(voiceData.intent.paidCallBlocked).toBe(true);
    expect(voiceData.intent.fuelType).toBe("phev");

    // Desktop screenshot of Marketplace
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, "marketplace-desktop-1440x900.png"),
      fullPage: true
    });

    // Mobile responsive check & screenshot (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileOverflowMkt = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(mobileOverflowMkt).toBe(false);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, "marketplace-mobile-390x844.png"),
      fullPage: true
    });
    await page.setViewportSize({ width: 1440, height: 900 });

    // 7. Listing Detail -> public anonymized media, approximate location notice & TCO recalculation
    await page.getByTestId(`view-listing-${listingId}`).click();
    await page.waitForURL(`**/marketplace/${listingId}`);
    await expect(page.getByTestId("listing-tco-card")).toBeVisible();
    await expect(page.locator("body")).toContainText(
      "Vendedor particular: exibindo cidade/região aproximada"
    );

    const initialTcoText = await page.getByTestId("tco-total-value").innerText();
    await page.getByTestId("tco-monthly-km-input").fill("2200");
    await page.getByTestId("tco-horizon-input").fill("36");
    await page.getByTestId("tco-recalculate-btn").click();
    await expect(page.getByTestId("tco-total-value")).not.toHaveText(initialTcoText);

    await page.screenshot({
      path: path.join(EVIDENCE_DIR, "listing-tco-desktop-1440x900.png"),
      fullPage: true
    });

    // 8. Comparator (real listing vs Technical Catalog Reference)
    await page.getByTestId("detail-compare-btn").click();
    await page.waitForURL("**/compare**");
    await expect(page.getByTestId("compare-results-card")).toBeVisible();
    await expect(page.getByTestId("compare-results-card")).toContainText("Anúncio Publicado");
    await expect(page.getByTestId("compare-results-card")).toContainText(
      "Catálogo Técnico (Referência)"
    );

    await page.screenshot({
      path: path.join(EVIDENCE_DIR, "compare-desktop-1440x900.png"),
      fullPage: true
    });

    expect(consoleErrors).toEqual([]);
    await context.close();
  });
});
