import { redirect } from "next/navigation";
import {
  AdminConsole,
  type AdminBranchPhysicalVerificationItem,
  type AdminPlanMatrixPayload,
  type AdminUserSummaryItem,
  type AdminWhatsAppTemplateItem
} from "@/components/admin/admin-console";
import {
  AdminStepupGate,
  type AdminSecurityStatus
} from "@/components/admin/admin-stepup-gate";
import { ApiUnavailableState } from "@/components/layout/api-unavailable-state";
import {
  type IdentityMePayload,
  type PendingIdentityVerificationItem
} from "@/components/portal/account-hub";
import { AreaRestrictedView } from "@/components/portal/exclusive-area-shell";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function AdminConsolePage({
  searchParams
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const resolvedParams = searchParams ? await searchParams : {};
  const tabParam = resolvedParams?.tab;
  const initialTab: "users" | "matrix" | "physical" | "security" | "autopassport" =
    tabParam === "users" ||
    tabParam === "matrix" ||
    tabParam === "physical" ||
    tabParam === "security" ||
    tabParam === "autopassport"
      ? tabParam
      : "matrix";

  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login?next=/app/admin-console");
  }

  const identityRes = await callFastApiAuthenticated<IdentityMePayload>("/api/v1/identity/me", {
    method: "GET",
    token: session.token
  });
  if (identityRes.status === 401) {
    redirect("/auth/login?next=/app/admin-console");
  }
  if (!identityRes.data) {
    return <ApiUnavailableState status={identityRes.status} area="Console Admin" />;
  }

  const isAdmin = identityRes.data.profiles.some(
    (p) => p.profileType === "admin" && p.status === "active"
  );
  if (!isAdmin) {
    return <AreaRestrictedView areaSlug="admin-console" />;
  }

  const securityRes = await callFastApiAuthenticated<AdminSecurityStatus>(
    "/api/v1/admin/security/status",
    { method: "GET", token: session.token }
  );
  if (securityRes.status === 401) {
    redirect("/auth/login?next=/app/admin-console");
  }
  if (!securityRes.data) {
    return <ApiUnavailableState status={securityRes.status} area="Segurança Admin" />;
  }

  if (!securityRes.data.isElevated) {
    return (
      <AdminStepupGate
        initialStatus={securityRes.data}
        adminEmail={session.user.email}
      />
    );
  }

  const [matrixRes, physicalRes, usersRes, identityVerifsRes, waTemplatesRes] =
    await Promise.all([
      callFastApiAuthenticated<AdminPlanMatrixPayload>("/api/v1/admin/plans/matrix", {
        method: "GET",
        token: session.token
      }),
      callFastApiAuthenticated<AdminBranchPhysicalVerificationItem[]>(
        "/api/v1/admin/physical-verifications",
        { method: "GET", token: session.token }
      ),
      callFastApiAuthenticated<AdminUserSummaryItem[]>("/api/v1/admin/users", {
        method: "GET",
        token: session.token
      }),
      callFastApiAuthenticated<PendingIdentityVerificationItem[]>(
        "/api/v1/admin/verifications/pending",
        { method: "GET", token: session.token }
      ),
      callFastApiAuthenticated<AdminWhatsAppTemplateItem[]>(
        "/api/v1/admin/whatsapp-templates",
        { method: "GET", token: session.token }
      )
    ]);

  if (!matrixRes.data) {
    return <ApiUnavailableState status={matrixRes.status} area="Console Admin" />;
  }

  return (
    <AdminConsole
      initialMatrix={matrixRes.data}
      initialPhysicalVerifications={physicalRes.data ?? []}
      initialUsers={usersRes.data ?? []}
      initialIdentityVerifications={identityVerifsRes.data ?? []}
      initialWhatsAppTemplates={waTemplatesRes.data ?? []}
      initialSecurityStatus={securityRes.data}
      currentAdminUserId={session.user.id}
      initialTab={initialTab}
    />
  );
}
