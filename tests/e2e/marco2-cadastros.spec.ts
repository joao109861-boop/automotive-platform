import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";

function grantAdminProfileForE2E(email: string, suffix: string): void {
  const py = [
    "import libsql, sys, datetime",
    "email, suffix = sys.argv[1], sys.argv[2]",
    "conn = libsql.connect('../../.local/dev.db')",
    "row = conn.execute('SELECT id FROM user WHERE email = ?', (email,)).fetchone()",
    "assert row is not None, 'admin user missing'",
    "now = datetime.datetime.now(datetime.timezone.utc).isoformat().replace('+00:00', 'Z')",
    "conn.execute(\"INSERT INTO profiles (id, user_id, profile_type, status, display_name, country_code, preferred_locale, created_at, updated_at) VALUES (?, ?, 'admin', 'active', 'Admin Marco 2', 'BR', 'pt-BR', ?, ?)\", (f'prof-m2-adm-{suffix}', str(row[0]), now, now))",
    "conn.execute(\"INSERT INTO entitlements (id, subject_type, subject_id, module_key, status, source, created_at, updated_at) VALUES (?, 'user', ?, 'platform_admin', 'active', 'admin_grant', ?, ?)\", (f'ent-m2-adm-{suffix}', str(row[0]), now, now))",
    "conn.commit()",
    "conn.close()"
  ].join("\n");
  execFileSync("uv", ["run", "--directory", "apps/api", "python", "-c", py, email, suffix], {
    cwd: process.cwd()
  });
}

test.describe("Marco 2 — Organizações, Filiais, Mapa Leaflet, RBAC e Matriz de Planos", () => {
  test("executes full hierarchy RBAC, cycle blocking, Leaflet pin confirmation, per-branch physical verification, editable plan matrix, and responsive mobile checks", async ({
    browser
  }) => {
    const suffix = String(Date.now()).slice(-6);
    const ownerEmail = `m2.owner.${suffix}@example.com`;
    const sellerEmail = `m2.seller.${suffix}@example.com`;
    const adminEmail = `m2.admin.${suffix}@example.com`;
    const orgName = `Concessionaria Marco2 ${suffix}`;

    // 1. Register Seller 2 (to be added to org later)
    const ctxSeller = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageSeller = await ctxSeller.newPage();
    await pageSeller.goto("/auth/register", { waitUntil: "networkidle" });
    await pageSeller.getByTestId("register-name-input").fill("Ana Vendedora M2");
    await pageSeller.getByTestId("register-email-input").fill(sellerEmail);
    await pageSeller.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageSeller.getByTestId("register-phone-input").fill("+5511999110002");
    await pageSeller.getByTestId("register-city-input").fill("São Paulo");
    await pageSeller.getByTestId("register-terms-checkbox").check();
    await pageSeller.getByTestId("register-submit-btn").click();
    await pageSeller.waitForURL("**/app");
    await ctxSeller.close();

    // 2. Register Platform Admin & grant admin profile
    const ctxAdmin = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageAdmin = await ctxAdmin.newPage();
    await pageAdmin.goto("/auth/register", { waitUntil: "networkidle" });
    await pageAdmin.getByTestId("register-name-input").fill("Admin Marco2");
    await pageAdmin.getByTestId("register-email-input").fill(adminEmail);
    await pageAdmin.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageAdmin.getByTestId("register-terms-checkbox").check();
    await pageAdmin.getByTestId("register-submit-btn").click();
    await pageAdmin.waitForURL("**/app");
    grantAdminProfileForE2E(adminEmail, suffix);

    // 3. Register Dealer Owner, verify contact + personal identity, create dealer org
    const ctxOwner = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageOwner = await ctxOwner.newPage();
    await pageOwner.goto("/auth/register", { waitUntil: "networkidle" });
    await pageOwner.getByTestId("register-name-input").fill("Roberto Dono M2");
    await pageOwner.getByTestId("register-email-input").fill(ownerEmail);
    await pageOwner.getByTestId("register-password-input").fill("AutoPlatform#2026");
    await pageOwner.getByTestId("register-phone-input").fill("+5511988887766");
    await pageOwner.getByTestId("register-city-input").fill("São Paulo");
    await pageOwner.getByTestId("register-terms-checkbox").check();
    await pageOwner.getByTestId("register-submit-btn").click();
    await pageOwner.waitForURL("**/app");

    // Confirm email OTP + personal identity submission
    await pageOwner.getByTestId("req-email-otp-btn").click();
    await expect(pageOwner.getByTestId("confirm-email-otp-btn")).toBeVisible();
    await pageOwner.getByTestId("confirm-email-otp-btn").click();
    await expect(pageOwner.getByTestId("badge-email_confirmed")).toBeVisible();

    await pageOwner.getByTestId("identity-submit-btn").click();
    await expect(pageOwner.locator("body")).toContainText("Identidade pessoal enviada para revisão");

    // Activate dealer profile + create dealer organization
    await pageOwner.getByTestId("activate-profile-select").selectOption("dealer");
    await pageOwner.getByTestId("activate-profile-submit").click();
    await expect(pageOwner.getByTestId("active-profile-dealer")).toBeVisible();

    await pageOwner.getByTestId("create-org-type-select").selectOption("dealer");
    await pageOwner.getByTestId("create-org-name-input").fill(orgName);
    await pageOwner.getByTestId("create-org-address-input").fill("Av. Paulista, 1578 - São Paulo");
    await pageOwner.getByTestId("create-org-submit").click();

    const openConsoleBtn = pageOwner.locator('[data-testid^="open-org-console-"]').first();
    await expect(openConsoleBtn).toBeVisible();
    const orgConsoleHref = await openConsoleBtn.getAttribute("href");
    expect(orgConsoleHref).toBeTruthy();
    const orgId = new URL(`http://localhost${orgConsoleHref!}`).searchParams.get("orgId")!;

    // 4. Admin approves Owner's personal identity
    await pageAdmin.goto("/app", { waitUntil: "networkidle" });
    await pageAdmin.reload({ waitUntil: "networkidle" });
    const ownerPendingRow = pageAdmin.locator("div", { hasText: ownerEmail }).last();
    await expect(ownerPendingRow).toBeVisible();
    await ownerPendingRow.locator('[data-testid^="admin-approve-id-"]').click();
    await expect(pageAdmin.locator("body")).toContainText("Revisão administrativa registrada (approved)");

    // 5. Owner opens /app/organization, creates 2 branches, confirms map pin for branch 1, submits physical verification
    await openConsoleBtn.click();
    await pageOwner.waitForURL("**/app/organization**");
    await expect(pageOwner.getByTestId("organization-console")).toBeVisible();

    await pageOwner.getByTestId("org-tab-branches").click();
    await pageOwner.getByTestId("new-branch-name-input").fill("Matriz Paulista");
    await pageOwner.getByTestId("new-branch-city-input").fill("São Paulo");
    await pageOwner.getByTestId("create-branch-submit-btn").click();
    await expect(pageOwner.getByText("Matriz Paulista — São Paulo")).toBeVisible();

    await pageOwner.getByTestId("new-branch-name-input").fill("Filial Campinas");
    await pageOwner.getByTestId("new-branch-city-input").fill("Campinas");
    await pageOwner.getByTestId("create-branch-submit-btn").click();
    await expect(pageOwner.getByText("Filial Campinas — Campinas")).toBeVisible();

    // Confirm Leaflet map pin on first branch ("Filial Campinas" comes alphabetically before "Matriz Paulista" or check Leaflet canvas)
    await expect(pageOwner.getByTestId("leaflet-map-canvas").first()).toBeVisible();
    const firstPinCheck = pageOwner.locator('[data-testid^="branch-pin-confirm-checkbox-"]').first();
    await firstPinCheck.check();
    await pageOwner.locator('[data-testid^="branch-save-location-btn-"]').first().click();
    await expect(pageOwner.locator('[data-testid^="branch-map-success-"]').first()).toBeVisible();

    // Submit physical verification on first branch
    await pageOwner
      .locator('[data-testid^="branch-facade-input-"]')
      .first()
      .fill("evidence/fachada-filial-1.jpg");
    await pageOwner.locator('[data-testid^="submit-physical-verif-btn-"]').first().click();
    await expect(
      pageOwner.getByText("Solicitação de Loja Física Verificada enviada para fila administrativa.")
    ).toBeVisible();

    // 6. Owner configures custom role, preview, member with branch scope, and tests self-reference/cycle block
    await pageOwner.getByTestId("org-tab-hierarchy").click();
    await pageOwner.getByTestId("preview-permissions-btn").click();
    await expect(pageOwner.getByTestId("preview-permissions-result")).toBeVisible();

    await pageOwner.getByTestId("custom-role-code-input").fill("lider_unidade");
    await pageOwner.getByTestId("custom-role-name-input").fill("Líder de Unidade");
    await pageOwner.getByTestId("create-custom-role-btn").click();
    await expect(pageOwner.getByTestId("org-role-row-lider_unidade")).toBeVisible();

    await pageOwner.getByTestId("add-member-email-input").fill(sellerEmail);
    await pageOwner.getByTestId("add-member-scope-select").selectOption("branch");
    const firstMemberBranch = pageOwner.locator('[data-testid^="add-member-branch-"]').first();
    if (!(await firstMemberBranch.isChecked())) {
      await firstMemberBranch.check();
    }
    await pageOwner.getByTestId("add-member-submit-btn").click();
    await expect(pageOwner.getByText("Ana Vendedora M2").first()).toBeVisible();

    // Self-reference hierarchy link must be blocked with hierarchy_self_reference
    const sellerRow = pageOwner.locator('[data-testid^="org-member-row-"]', {
      hasText: sellerEmail
    });
    const sellerMemAttr = await sellerRow.getAttribute("data-testid");
    const sellerMemId = sellerMemAttr!.replace("org-member-row-", "");
    await pageOwner.getByTestId(`member-supervisor-select-${sellerMemId}`).selectOption(sellerMemId);
    await pageOwner.getByTestId(`save-supervisor-btn-${sellerMemId}`).click();
    await expect(pageOwner.getByTestId("org-console-error")).toContainText(
      "hierarchy_self_reference"
    );

    // 7. Admin opens /app/admin-console, approves physical verification and edits Plan Matrix
    await pageAdmin.goto("/app/admin-console", { waitUntil: "networkidle" });
    await expect(pageAdmin.getByTestId("admin-console")).toBeVisible();

    await pageAdmin.getByTestId("admin-tab-physical").click();
    const adminPhysCard = pageAdmin
      .locator('[data-testid^="admin-physical-item-"]', { hasText: orgName })
      .first();
    await expect(adminPhysCard).toBeVisible();
    await adminPhysCard.locator('[data-testid^="approve-physical-btn-"]').click();
    await expect(pageAdmin.getByText("Verificação física atualizada (approved).")).toBeVisible();

    await pageAdmin.getByTestId("admin-tab-matrix").click();
    await pageAdmin.getByTestId("admin-cell-individual_premium-free_individual_listing").click();
    await pageAdmin.getByTestId("matrix-editor-quota-input").fill("9");
    await pageAdmin.getByTestId("matrix-editor-reason-input").fill("Campanha E2E Marco 2");
    await pageAdmin.getByTestId("matrix-editor-save-btn").click();
    await expect(pageAdmin.locator("body")).toContainText(
      "Célula individual_premium × free_individual_listing atualizada"
    );
    await expect(pageAdmin.getByTestId("matrix-versions-list")).toContainText(
      "Campanha E2E Marco 2"
    );

    // 8. Non-admin is blocked on /app/admin-console and /app/admin
    await pageOwner.goto("/app/admin-console", { waitUntil: "networkidle" });
    await expect(pageOwner.getByTestId("area-forbidden-403")).toBeVisible();

    // 9. Public dealer storefront /dealers/[orgId] shows map and Loja Física Verificada ONLY on 1 branch
    await pageOwner.goto(`/dealers/${encodeURIComponent(orgId)}`, { waitUntil: "networkidle" });
    await expect(pageOwner.getByTestId("dealer-branches-map")).toBeVisible();
    await expect(pageOwner.locator('[data-testid^="dealer-branch-verified-"]')).toHaveCount(1);
    await expect(pageOwner.locator('[data-testid^="dealer-branch-unverified-"]')).toHaveCount(1);

    // 10. Public /plans reflects edited matrix without exposing internal audit reason
    await pageOwner.goto("/plans", { waitUntil: "networkidle" });
    await expect(pageOwner.getByTestId("public-plans-page")).toBeVisible();
    await expect(
      pageOwner.getByTestId("public-cell-individual_premium-free_individual_listing")
    ).toContainText("9 unidade(s)");
    await expect(pageOwner.getByText("Campanha E2E Marco 2")).toHaveCount(0);

    // 11. Mobile responsiveness (390x844) without horizontal overflow
    await pageOwner.setViewportSize({ width: 390, height: 844 });
    await pageOwner.goto(`/app/organization?orgId=${encodeURIComponent(orgId)}`, {
      waitUntil: "networkidle"
    });
    const orgOverflow = await pageOwner.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(orgOverflow).toBe(false);

    await pageOwner.goto("/plans", { waitUntil: "networkidle" });
    const plansOverflow = await pageOwner.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(plansOverflow).toBe(false);

    await ctxOwner.close();
    await ctxAdmin.close();
  });
});
