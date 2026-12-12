import { redirect } from "next/navigation";
import type { AppointmentItem, ServiceRequestItem } from "@/components/garage/garage-workspace";
import {
  WorkshopsWorkspace,
  type WorkshopItem,
  type WorkshopOrgSummary
} from "@/components/garage/workshops-workspace";
import {
  callFastApiAuthenticated,
  getApiBaseUrl,
  getServerAuthenticatedSession
} from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function WorkshopsPage() {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login");
  }

  const baseApi = getApiBaseUrl();
  const [wsRes, meRes, reqRes, apptRes] = await Promise.all([
    fetch(`${baseApi}/api/v1/workshops`, { cache: "no-store" }),
    callFastApiAuthenticated<{ organizations: WorkshopOrgSummary[] }>("/api/v1/identity/me", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<ServiceRequestItem[]>("/api/v1/service-requests?scope=workshop", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<AppointmentItem[]>("/api/v1/appointments", {
      method: "GET",
      token: session.token
    })
  ]);

  if (meRes.status === 401) {
    redirect("/auth/login");
  }

  const workshops = wsRes.ok ? ((await wsRes.json()) as WorkshopItem[]) : [];
  const workshopOrgs = (meRes.data?.organizations ?? []).filter((o) => o.orgType === "workshop");

  return (
    <WorkshopsWorkspace
      initialWorkshops={workshops}
      workshopOrgs={workshopOrgs}
      initialWorkshopRequests={reqRes.data ?? []}
      initialAppointments={apptRes.data ?? []}
    />
  );
}
