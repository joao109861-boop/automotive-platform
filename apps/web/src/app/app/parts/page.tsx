import { redirect } from "next/navigation";
import { PartsBuyerWorkspace } from "@/components/parts/parts-buyer-workspace";
import type { PartsCategoryItem, PartsRequestItem } from "@/components/parts/types";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import {
  callFastApiAuthenticated,
  getApiBaseUrl,
  getServerAuthenticatedSession
} from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function PartsPage() {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login");
  }

  const baseApi = getApiBaseUrl();
  const [catRes, reqRes, vehRes] = await Promise.all([
    fetch(`${baseApi}/api/v1/parts/categories`, { cache: "no-store" }),
    callFastApiAuthenticated<PartsRequestItem[]>("/api/v1/parts/requests?scope=mine", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<PhysicalVehicleItem[]>("/api/v1/vehicles", {
      method: "GET",
      token: session.token
    })
  ]);

  if (reqRes.status === 401 || vehRes.status === 401) {
    redirect("/auth/login");
  }

  const categories = catRes.ok ? ((await catRes.json()) as PartsCategoryItem[]) : [];

  return (
    <PartsBuyerWorkspace
      categories={categories}
      initialRequests={reqRes.data ?? []}
      vehicles={vehRes.data ?? []}
    />
  );
}
