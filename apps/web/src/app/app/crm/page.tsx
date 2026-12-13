import { redirect } from "next/navigation";
import { CrmConsole, type CrmOverviewPayload } from "@/components/crm/crm-console";
import { type IdentityMePayload } from "@/components/portal/account-hub";
import { AreaRestrictedView } from "@/components/portal/exclusive-area-shell";
import { type PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function CrmPage({
  searchParams
}: {
  searchParams: Promise<{ orgId?: string }>;
}) {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login?next=/app/crm");
  }

  const identityRes = await callFastApiAuthenticated<IdentityMePayload>("/api/v1/identity/me", {
    method: "GET",
    token: session.token
  });
  if (!identityRes.data) {
    redirect("/auth/login?next=/app/crm");
  }

  const activeTypes = new Set(
    identityRes.data.profiles.filter((p) => p.status === "active").map((p) => p.profileType)
  );
  if (
    !activeTypes.has("dealer") &&
    !activeTypes.has("independent_pro") &&
    !activeTypes.has("admin")
  ) {
    return <AreaRestrictedView areaSlug="crm" />;
  }

  const { orgId: requestedOrgId } = await searchParams;
  const orgs = identityRes.data.organizations;
  const initialOrg =
    orgs.find((o) => o.id === requestedOrgId) ?? orgs.find((o) => o.orgType === "dealer") ?? orgs[0] ?? null;
  const qs = initialOrg ? `?organizationId=${encodeURIComponent(initialOrg.id)}` : "";

  const [overviewRes, vehiclesRes, ...branchResults] = await Promise.all([
    callFastApiAuthenticated<CrmOverviewPayload>(`/api/v1/crm/overview${qs}`, {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<PhysicalVehicleItem[]>("/api/v1/vehicles", {
      method: "GET",
      token: session.token
    }),
    ...orgs.map((o) =>
      callFastApiAuthenticated<
        Array<{ id: string; organizationId: string; name: string; city: string }>
      >(`/api/v1/organizations/${encodeURIComponent(o.id)}/branches`, {
        method: "GET",
        token: session.token
      })
    )
  ]);
  const allBranches = branchResults.flatMap((r) => r.data ?? []);

  return (
    <CrmConsole
      organizations={orgs.map((o) => ({ id: o.id, name: o.name, orgType: o.orgType }))}
      branches={allBranches}
      vehicles={vehiclesRes.data ?? []}
      initialOrganizationId={initialOrg?.id ?? null}
      initialOverview={
        overviewRes.data ?? {
          contacts: [],
          leads: [],
          funnelCounts: {},
          internalChatEnabled: false
        }
      }
    />
  );
}
