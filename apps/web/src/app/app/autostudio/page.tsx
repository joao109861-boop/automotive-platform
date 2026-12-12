import { redirect } from "next/navigation";
import {
  AutoStudioWorkspace,
  type AutoStudioCaptureStep,
  type AutoStudioCreditAccount,
  type AutoStudioDraftDetail,
  type AutoStudioDraftSummary,
  type AutoStudioListingPackage,
  type AutoStudioTemplate
} from "@/components/autostudio/autostudio-workspace";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import {
  callFastApiAuthenticated,
  getApiBaseUrl,
  getServerAuthenticatedSession
} from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function AutoStudioPage() {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login");
  }

  const baseApi = getApiBaseUrl();
  const [vehiclesRes, draftsRes, creditsRes, templatesRes, stepsRes, packagesRes] =
    await Promise.all([
      callFastApiAuthenticated<PhysicalVehicleItem[]>("/api/v1/vehicles", {
        method: "GET",
        token: session.token
      }),
      callFastApiAuthenticated<AutoStudioDraftSummary[]>("/api/v1/autostudio/drafts", {
        method: "GET",
        token: session.token
      }),
      callFastApiAuthenticated<AutoStudioCreditAccount>("/api/v1/credits/account", {
        method: "GET",
        token: session.token
      }),
      fetch(`${baseApi}/api/v1/showrooms/templates`, { cache: "no-store" }),
      fetch(`${baseApi}/api/v1/media/capture-steps`, { cache: "no-store" }),
      fetch(`${baseApi}/api/v1/marketplace/packages`, { cache: "no-store" })
    ]);

  if (vehiclesRes.status === 401 || draftsRes.status === 401) {
    redirect("/auth/login");
  }

  const drafts = draftsRes.data ?? [];
  let initialDetail: AutoStudioDraftDetail | null = null;
  if (drafts.length > 0 && drafts[0]) {
    const detailRes = await callFastApiAuthenticated<AutoStudioDraftDetail>(
      `/api/v1/autostudio/drafts/${encodeURIComponent(drafts[0].id)}`,
      { method: "GET", token: session.token }
    );
    initialDetail = detailRes.data;
  }

  const templates = templatesRes.ok
    ? ((await templatesRes.json()) as AutoStudioTemplate[])
    : [];
  const captureSteps = stepsRes.ok
    ? ((await stepsRes.json()) as AutoStudioCaptureStep[])
    : [];
  const packages = packagesRes.ok
    ? ((await packagesRes.json()) as AutoStudioListingPackage[])
    : [];

  return (
    <AutoStudioWorkspace
      vehicles={vehiclesRes.data ?? []}
      initialDrafts={drafts}
      initialDetail={initialDetail}
      initialCredits={creditsRes.data}
      templates={templates}
      captureSteps={captureSteps}
      packages={packages}
    />
  );
}
