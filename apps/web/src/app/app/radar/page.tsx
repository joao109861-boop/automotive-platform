import { redirect } from "next/navigation";
import { RadarConsole, type RadarOverviewPayload } from "@/components/radar/radar-console";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function RadarPage() {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login?next=/app/radar");
  }

  const overviewRes = await callFastApiAuthenticated<RadarOverviewPayload>(
    "/api/v1/radar/overview",
    {
      method: "GET",
      token: session.token
    }
  );
  if (overviewRes.status === 401) {
    redirect("/auth/login?next=/app/radar");
  }

  const fallbackOverview: RadarOverviewPayload = overviewRes.data ?? {
    entitlement: {
      hasEntitlement: false,
      reasonCode: "radar_entitlement_required",
      subscriptionStatus: null,
      planCode: null,
      expiresAt: null
    },
    preferences: null,
    scheduledJob: null,
    recentRuns: [],
    results: []
  };

  return <RadarConsole initialOverview={fallbackOverview} />;
}
