import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

function grantVerifiedProAndRadarForE2E(email: string, suffix: string): void {
  const py = [
    "import libsql, sys, datetime",
    "email, suffix = sys.argv[1], sys.argv[2]",
    "conn = libsql.connect('../../.local/dev.db')",
    "row = conn.execute('SELECT id FROM user WHERE email = ?', (email,)).fetchone()",
    "assert row is not None, 'user missing'",
    "uid = str(row[0])",
    "now = datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')",
    "conn.execute(\"INSERT INTO verification_badges (id, subject_type, subject_id, badge_code, status, reason, granted_at) VALUES (?, 'user', ?, 'identity_verified', 'active', 'e2e-m4', ?)\", (f'vb-m4-{suffix}', uid, now))",
    "conn.execute(\"INSERT INTO entitlements (id, subject_type, subject_id, module_key, status, source, created_at, updated_at) VALUES (?, 'user', ?, 'daily_ai_opportunity_scan', 'active', 'admin_grant', ?, ?) ON CONFLICT(subject_type, subject_id, module_key) DO UPDATE SET status='active', updated_at=excluded.updated_at\", (f'ent-m4-radar-{suffix}', uid, now, now))",
    "conn.commit()",
    "conn.close()"
  ].join("\n");
  execFileSync("uv", ["run", "--directory", "apps/api", "python", "-c", py, email, suffix], {
    cwd: process.cwd()
  });
}

test.describe("Marco 4 — Inteligência IPD, Rede B2B Verificada & Radar Diário IA", () => {
  test("verifies B2B gate, B2B offer creation, Radar IA preferences/run, Intelligence IPD/calc/agents, and mobile layout", async ({
    browser
  }) => {
    const suffix = String(Date.now()).slice(-6);
    const proEmail = `m4.pro.${suffix}@example.com`;

    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    // 1. Register user
    await page.goto("/auth/register", { waitUntil: "networkidle" });
    await page.getByTestId("register-name-input").fill("Carlos Pro M4");
    await page.getByTestId("register-email-input").fill(proEmail);
    await page.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await page.getByTestId("register-terms-checkbox").check();
    await page.getByTestId("register-submit-btn").click();
    await page.waitForURL("**/app");

    // 2. Before verification/dealer profile -> /app/b2b shows blocked gate
    await page.goto("/app/b2b", { waitUntil: "networkidle" });
    await expect(page.getByTestId("b2b-gate-blocked")).toBeVisible();
    await expect(page.getByTestId("b2b-gate-blocked")).toContainText("b2b_verified_pro_required");

    // 3. Activate dealer profile, grant identity_verified + Radar entitlement, create vehicle
    await page.goto("/app", { waitUntil: "networkidle" });
    await page.getByTestId("activate-profile-select").selectOption("dealer");
    await page.getByTestId("activate-profile-submit").click();
    await expect(page.getByTestId("active-profile-dealer")).toBeVisible();

    grantVerifiedProAndRadarForE2E(proEmail, suffix);

    await page.goto("/app/vehicles", { waitUntil: "networkidle" });
    await page.getByTestId("vehicle-id-type-select").selectOption("chassis_non_standard");
    await page.getByTestId("vehicle-id-value-input").fill(`M4-CHASSI-${suffix}`);
    await page.getByTestId("vehicle-odometer-input").fill("45000");
    await page.getByTestId("vehicle-submit-btn").click();
    await expect(page.locator("body")).toContainText(`****${suffix.slice(-3)}`);

    // 4. B2B unlocked -> publish B2B offer
    await page.goto("/app/b2b", { waitUntil: "networkidle" });
    await expect(page.getByTestId("b2b-create-offer-form")).toBeVisible();
    await page.getByTestId("b2b-price-input").fill("88500");
    await page.getByTestId("b2b-notes-input").fill(`Repasse M4 verificado ${suffix}`);
    await page.getByTestId("b2b-submit-offer-btn").click();
    await expect(page.getByTestId("b2b-offers-list")).toContainText(`Repasse M4 verificado ${suffix}`);

    // 5. Radar Diário IA -> save preferences & run
    await page.goto("/app/radar", { waitUntil: "networkidle" });
    await expect(page.getByTestId("radar-entitlement-banner")).toContainText("Ativo");
    await page.getByTestId("radar-pref-makes").fill("Toyota");
    await page.getByTestId("radar-save-prefs-btn").click();
    await expect(page.getByTestId("radar-feedback")).toContainText("atualizados");

    await page.getByTestId("radar-run-now-btn").click();
    await expect(page.getByTestId("radar-feedback")).toBeVisible();

    // 6. Intelligence IPD + Acquisition Calc + Consultative Agent + Mobile viewport check
    await page.goto("/app/intelligence", { waitUntil: "networkidle" });
    await page.getByTestId("intel-filter-submit").click();
    await expect(page.getByTestId("intel-ipd-value")).toBeVisible();

    await page.getByTestId("intel-acq-submit").click();
    await expect(page.getByTestId("intel-acq-result")).toBeVisible();

    await page.getByTestId("intel-agent-run-btn").click();
    await expect(page.getByTestId("intel-agents-section")).toContainText("Aprovação Humana");

    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(overflow).toBe(false);

    await ctx.close();
  });
});
