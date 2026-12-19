import { notFound, redirect } from "next/navigation";
import {
  AreaRestrictedView,
  ExclusiveAreaShell,
  type AreaSummaryPayload
} from "@/components/portal/exclusive-area-shell";
import { AREA_DEFINITIONS, type AreaSlug } from "@/lib/areas";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function ExclusiveAreaPage({
  params
}: {
  params: Promise<{ area: string }>;
}) {
  const { area } = await params;
  if (area === "admin") {
    redirect("/app/admin-console");
  }
  if (!(area in AREA_DEFINITIONS)) {
    notFound();
  }

  const areaDef = AREA_DEFINITIONS[area as AreaSlug];
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login");
  }

  const res = await callFastApiAuthenticated<AreaSummaryPayload>(
    `/api/v1/areas/${areaDef.profileType}/summary`,
    { method: "GET", token: session.token }
  );

  if (res.status === 401) {
    redirect("/auth/login");
  }

  if (res.status === 403 || !res.data) {
    return <AreaRestrictedView areaSlug={area} />;
  }

  return <ExclusiveAreaShell areaDef={areaDef} summary={res.data} />;
}
