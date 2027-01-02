import { notFound, redirect } from "next/navigation";
import { ReportViewer } from "@/components/autoreport/report-viewer";
import type { AutoReportDetail } from "@/components/autoreport/types";
import { ApiUnavailableState } from "@/components/layout/api-unavailable-state";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function ReportDetailPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect(`/auth/login?next=/app/reports/${encodeURIComponent(id)}`);
  }

  const res = await callFastApiAuthenticated<AutoReportDetail>(
    `/api/v1/autoreport/reports/${encodeURIComponent(id)}`,
    { method: "GET", token: session.token }
  );
  if (res.status === 401) {
    redirect(`/auth/login?next=/app/reports/${encodeURIComponent(id)}`);
  }
  if (res.status === 403 || res.status === 404) {
    notFound();
  }
  if (!res.data) {
    return <ApiUnavailableState status={res.status} area="AutoReport" />;
  }

  return <ReportViewer report={res.data} />;
}
