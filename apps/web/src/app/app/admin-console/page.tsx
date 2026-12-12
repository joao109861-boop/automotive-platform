import { redirect } from "next/navigation";
import {
  AdminConsole,
  type AdminBranchPhysicalVerificationItem,
  type AdminPlanMatrixPayload
} from "@/components/admin/admin-console";
import { AreaRestrictedView } from "@/components/portal/exclusive-area-shell";
import { type IdentityMePayload } from "@/components/portal/account-hub";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function AdminConsolePage() {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login?next=/app/admin-console");
  }

  const identityRes = await callFastApiAuthenticated<IdentityMePayload>("/api/v1/identity/me", {
    method: "GET",
    token: session.token
  });
  if (!identityRes.data) {
    redirect("/auth/login?next=/app/admin-console");
  }

  const isAdmin = identityRes.data.profiles.some(
    (p) => p.profileType === "admin" && p.status === "active"
  );
  if (!isAdmin) {
    return <AreaRestrictedView areaSlug="admin-console" />;
  }

  const [matrixRes, physicalRes] = await Promise.all([
    callFastApiAuthenticated<AdminPlanMatrixPayload>("/api/v1/admin/plans/matrix", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<AdminBranchPhysicalVerificationItem[]>(
      "/api/v1/admin/physical-verifications",
      { method: "GET", token: session.token }
    )
  ]);

  if (!matrixRes.data) {
    return <AreaRestrictedView areaSlug="admin-console" />;
  }

  return (
    <AdminConsole
      initialMatrix={matrixRes.data}
      initialPhysicalVerifications={physicalRes.data ?? []}
    />
  );
}
