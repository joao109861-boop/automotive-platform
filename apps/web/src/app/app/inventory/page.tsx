import { redirect } from "next/navigation";
import {
  InventoryConsole,
  type InventoryDashboardPayload,
  type InventoryPeriodItem
} from "@/components/inventory/inventory-console";
import { type IdentityMePayload } from "@/components/portal/account-hub";
import { AreaRestrictedView } from "@/components/portal/exclusive-area-shell";
import { type PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function InventoryPage({
  searchParams
}: {
  searchParams: Promise<{ orgId?: string }>;
}) {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login?next=/app/inventory");
  }

  const identityRes = await callFastApiAuthenticated<IdentityMePayload>("/api/v1/identity/me", {
    method: "GET",
    token: session.token
  });
  if (!identityRes.data) {
    redirect("/auth/login?next=/app/inventory");
  }

  const activeTypes = new Set(
    identityRes.data.profiles.filter((p) => p.status === "active").map((p) => p.profileType)
  );
  if (
    !activeTypes.has("dealer") &&
    !activeTypes.has("independent_pro") &&
    !activeTypes.has("admin")
  ) {
    return <AreaRestrictedView areaSlug="inventory" />;
  }

  const { orgId: requestedOrgId } = await searchParams;
  const orgs = identityRes.data.organizations;
  const initialOrg =
    orgs.find((o) => o.id === requestedOrgId) ?? orgs.find((o) => o.orgType === "dealer") ?? orgs[0] ?? null;
  const qs = initialOrg ? `?organizationId=${encodeURIComponent(initialOrg.id)}` : "";

  const [vehiclesRes, periodsRes, dashRes, ...branchResults] = await Promise.all([
    callFastApiAuthenticated<PhysicalVehicleItem[]>("/api/v1/vehicles", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<InventoryPeriodItem[]>(`/api/v1/inventory/periods${qs}`, {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<InventoryDashboardPayload>(`/api/v1/inventory/dashboard${qs}`, {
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

  const emptyDashboard: InventoryDashboardPayload = {
    referenceAt: new Date().toISOString(),
    activeCount: 0,
    activeAverageDays: null,
    activeMedianDays: null,
    insufficientActiveData: true,
    soldCount: 0,
    soldAverageDays: null,
    soldMedianDays: null,
    insufficientSoldData: true,
    otherExitsCount: 0,
    agingBuckets: [],
    oldestActiveAssets: [],
    lowRotationAlerts: [],
    financialSummary: {
      accessRestricted: false,
      salesCount: 0,
      declaredRevenueMinor: 0,
      grossProfitMinor: 0,
      averageMarginPct: null,
      averageTicketMinor: null,
      totalDiscountsMinor: 0,
      ownedImmobilizedCapitalMinor: 0,
      consignedImmobilizedCapitalMinor: 0,
      byBranch: [],
      bySeller: []
    },
    analyticsSummary: {
      listingViews: 0,
      listingWhatsappClicks: 0,
      storeViews: 0,
      storeWhatsappClicks: 0,
      ctrPct: null,
      zeroResultSearches: 0,
      topSearchQueries: []
    }
  };

  return (
    <InventoryConsole
      organizations={orgs.map((o) => ({ id: o.id, name: o.name, orgType: o.orgType }))}
      branches={allBranches}
      vehicles={vehiclesRes.data ?? []}
      initialOrganizationId={initialOrg?.id ?? null}
      initialPeriods={periodsRes.data ?? []}
      initialDashboard={dashRes.data ?? emptyDashboard}
    />
  );
}
