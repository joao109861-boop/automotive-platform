import { redirect } from "next/navigation";
import { ReportsLibrary } from "@/components/autoreport/reports-library";
import type { AutoReportLibraryItem } from "@/components/autoreport/types";
import { ApiUnavailableState } from "@/components/layout/api-unavailable-state";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login?next=/app/reports");
  }

  const res = await callFastApiAuthenticated<AutoReportLibraryItem[]>(
    "/api/v1/autoreport/my-reports",
    { method: "GET", token: session.token }
  );
  if (res.status === 401) {
    redirect("/auth/login?next=/app/reports");
  }
  if (!res.data) {
    return <ApiUnavailableState status={res.status} area="Meus Relatórios" />;
  }

  return <ReportsLibrary initialItems={res.data} />;
}
