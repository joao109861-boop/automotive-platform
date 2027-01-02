import { VehicleHistoryLanding } from "@/components/autoreport/vehicle-history-landing";
import { getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function VehicleHistoryPage() {
  const session = await getServerAuthenticatedSession().catch(() => null);
  return <VehicleHistoryLanding isAuthenticated={Boolean(session)} />;
}
