import { redirect } from "next/navigation";
import { B2bConsole, type B2bOfferItem } from "@/components/b2b/b2b-console";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function B2bPage() {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login?next=/app/b2b");
  }

  const [offersRes, vehiclesRes] = await Promise.all([
    callFastApiAuthenticated<B2bOfferItem[] | { detail?: { code?: string }; code?: string }>(
      "/api/v1/b2b/offers",
      {
        method: "GET",
        token: session.token
      }
    ),
    callFastApiAuthenticated<PhysicalVehicleItem[]>("/api/v1/vehicles", {
      method: "GET",
      token: session.token
    })
  ]);

  if (offersRes.status === 401) {
    redirect("/auth/login?next=/app/b2b");
  }

  const authorized = offersRes.status >= 200 && offersRes.status < 300 && Array.isArray(offersRes.data);
  const blockPayload =
    !authorized && offersRes.data && !Array.isArray(offersRes.data) ? offersRes.data : null;
  const blockCode =
    blockPayload?.detail?.code ?? blockPayload?.code ?? (authorized ? null : "b2b_verified_pro_required");

  return (
    <B2bConsole
      initialAuthorized={authorized}
      initialBlockCode={blockCode}
      initialOffers={Array.isArray(offersRes.data) ? offersRes.data : []}
      vehicles={Array.isArray(vehiclesRes.data) ? vehiclesRes.data : []}
    />
  );
}
