import { redirect } from "next/navigation";
import { PartsSupplierWorkspace } from "@/components/parts/parts-supplier-workspace";
import type {
  PartsCategoryItem,
  PartsOrgSummary,
  PartsRequestItem,
  PartsSupplierDashboardItem
} from "@/components/parts/types";
import {
  callFastApiAuthenticated,
  getApiBaseUrl,
  getServerAuthenticatedSession
} from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function PartsSupplierPage() {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login");
  }

  const baseApi = getApiBaseUrl();
  const [catRes, meRes, dashRes, reqRes] = await Promise.all([
    fetch(`${baseApi}/api/v1/parts/categories`, { cache: "no-store" }),
    callFastApiAuthenticated<{ organizations: PartsOrgSummary[] }>("/api/v1/identity/me", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<PartsSupplierDashboardItem>("/api/v1/parts/dashboard", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<PartsRequestItem[]>("/api/v1/parts/requests?scope=supplier", {
      method: "GET",
      token: session.token
    })
  ]);

  if (meRes.status === 401) {
    redirect("/auth/login");
  }

  const categories = catRes.ok ? ((await catRes.json()) as PartsCategoryItem[]) : [];
  const supplierOrgs = (meRes.data?.organizations ?? []).filter(
    (o) => o.orgType === "parts_supplier"
  );

  return (
    <PartsSupplierWorkspace
      categories={categories}
      supplierOrgs={supplierOrgs}
      initialDashboard={dashRes.data ?? null}
      initialRequests={reqRes.data ?? []}
    />
  );
}
