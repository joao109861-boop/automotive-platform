import { redirect } from "next/navigation";
import type { TradeInItem } from "@/components/portal/account-hub";
import type { CatalogConfigurationSummary } from "@/components/catalog/catalog-explorer";
import {
  VehiclesManager,
  type PhysicalVehicleItem
} from "@/components/portal/vehicles-manager";
import {
  callFastApiAuthenticated,
  getApiBaseUrl,
  getServerAuthenticatedSession
} from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function VehiclesPage() {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login");
  }

  const [vehiclesRes, tradeInsRes, cfgRes] = await Promise.all([
    callFastApiAuthenticated<PhysicalVehicleItem[]>("/api/v1/vehicles", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<TradeInItem[]>("/api/v1/trade-ins", {
      method: "GET",
      token: session.token
    }),
    fetch(`${getApiBaseUrl()}/api/v1/catalog/configurations`, { cache: "no-store" })
  ]);

  if (vehiclesRes.status === 401) {
    redirect("/auth/login");
  }

  const configurations = cfgRes.ok
    ? ((await cfgRes.json()) as CatalogConfigurationSummary[])
    : [];

  return (
    <VehiclesManager
      initialVehicles={vehiclesRes.data ?? []}
      configurations={configurations}
      initialTradeIns={tradeInsRes.data ?? []}
    />
  );
}
