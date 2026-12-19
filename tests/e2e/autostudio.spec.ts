import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { expect, test } from "@playwright/test";

const EVIDENCE_DIR = path.resolve(process.cwd(), "docs/evidence/etapa-05");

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
    raw[rowStart] = 0; // filter none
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
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const idat = zlib.deflateSync(raw);

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
}

test.describe("Etapa 05 — AutoStudio E2E", () => {
  test("creates draft, uploads photo, quotes & runs showroom, refunds failure, approves versions, and generates presale report", async ({
    browser
  }) => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
    const suffix = String(Date.now()).slice(-6);
    const pngBuffer = createSyntheticVehiclePngBuffer();

    const contextA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageA = await contextA.newPage();

    const consoleErrors: string[] = [];
    pageA.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // 1. Register Seller A
    await pageA.goto("/auth/register", { waitUntil: "networkidle" });
    await pageA.getByTestId("register-name-input").fill("Lucas Ferreira");
    await pageA.getByTestId("register-email-input").fill(`studio.a.${suffix}@example.com`);
    await pageA.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageA.getByTestId("register-terms-checkbox").check();
    await pageA.getByTestId("register-submit-btn").click();
    await pageA.waitForURL("**/app");

    // 2. Register a physical vehicle first
    await pageA.getByTestId("hub-vehicles-link").click();
    await pageA.waitForURL("**/app/vehicles");
    await pageA.getByTestId("vehicle-id-type-select").selectOption("chassis_jdm");
    await pageA.getByTestId("vehicle-id-value-input").fill(`ZRE182-7${suffix}`);
    await pageA.getByTestId("vehicle-odometer-input").fill("45000");
    await pageA.getByTestId("vehicle-submit-btn").click();
    await expect(pageA.locator('[data-testid^="vehicle-item-"]').first()).toBeVisible();

    // 3. Navigate to /app/autostudio
    await pageA.getByTestId("vehicles-autostudio-link").click();
    await pageA.waitForURL("**/app/autostudio");
    await expect(pageA.getByTestId("credits-wallet-pill")).toContainText("25 disp.");

    // 4. Create AutoStudio draft
    await pageA.getByTestId("draft-title-input").fill(`Corolla AutoStudio ${suffix}`);
    await pageA.getByTestId("draft-create-btn").click();
    await expect(pageA.getByTestId("autostudio-status-msg")).toContainText("Rascunho criado");

    // 5. Upload synthetic PNG photo (plate hidden on public versions)
    await pageA.getByTestId("autostudio-file-input").setInputFiles({
      name: "corolla-front.png",
      mimeType: "image/png",
      buffer: pngBuffer
    });
    await pageA.getByTestId("autostudio-upload-btn").click();
    await expect(pageA.getByTestId("media-version-public_original_anonymized")).toBeVisible();

    // 6. Quote credits before showroom processing & execute virtual showroom
    await pageA.getByTestId("template-card-luxury_showroom").click();
    await pageA.getByTestId("showroom-quote-btn").click();
    await expect(pageA.getByTestId("showroom-quote-panel")).toContainText("2 crédito(s)");

    await pageA.getByTestId("showroom-run-btn").click();
    await expect(pageA.getByTestId("media-version-showroom_virtual")).toBeVisible();
    await expect(pageA.getByTestId("credits-wallet-pill")).toContainText("23 disp.");

    // 7. Test simulated failure refund (must remain 23 disp., 0 res.)
    await pageA.getByTestId("showroom-fail-refund-btn").click();
    await expect(pageA.getByTestId("autostudio-status-msg")).toContainText("refunded");
    await expect(pageA.getByTestId("credits-wallet-pill")).toContainText("23 disp.");

    // 8. Approve all public versions in batch
    await pageA.getByTestId("approve-all-btn").click();
    await expect(pageA.getByTestId("autostudio-status-msg")).toContainText("aprovada");

    // 9. Generate pre-sale report and dismiss optional detailing recommendation
    await pageA.getByTestId("presale-generate-btn").click();
    await expect(pageA.getByTestId("presale-report-panel")).toContainText("Amostra insuficiente");
    await pageA.getByTestId("dismiss-rec-interior_detailing").click();
    await expect(pageA.getByTestId("presale-rec-interior_detailing")).toContainText("dismissed");

    // Capture desktop screenshot (1440x900)
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "autostudio-desktop-1440x900.png"),
      fullPage: true
    });

    // Mobile responsive check & screenshot (390x844)
    await pageA.setViewportSize({ width: 390, height: 844 });
    const overflow = await pageA.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflow).toBe(false);
    await pageA.screenshot({
      path: path.join(EVIDENCE_DIR, "autostudio-mobile-390x844.png"),
      fullPage: true
    });

    // 10. Multi-tenant IDOR protection: User B cannot access User A's AutoStudio drafts
    const contextB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageB = await contextB.newPage();
    await pageB.goto("/auth/register", { waitUntil: "networkidle" });
    await pageB.getByTestId("register-name-input").fill("Camila Ortiz");
    await pageB.getByTestId("register-email-input").fill(`studio.b.${suffix}@example.com`);
    await pageB.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageB.getByTestId("register-terms-checkbox").check();
    await pageB.getByTestId("register-submit-btn").click();
    await pageB.waitForURL("**/app");

    const draftItemId = await pageA
      .locator('[data-testid^="draft-item-"]')
      .first()
      .getAttribute("data-testid");
    const draftId = draftItemId!.replace("draft-item-", "");
    const idorDraftRes = await pageB.request.get(`/api/autostudio/drafts/${draftId}`);
    expect(idorDraftRes.status()).toBe(403);

    expect(consoleErrors).toEqual([]);
    await contextA.close();
    await contextB.close();
  });
});
