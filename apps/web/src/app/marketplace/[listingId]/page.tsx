import { notFound } from "next/navigation";
import {
  ListingDetailView,
  type MarketplaceListingDetailPayload
} from "@/components/marketplace/listing-detail";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import type { TradeInItem, VerificationsSummaryPayload } from "@/components/portal/account-hub";
import {
  callFastApiAuthenticated,
  getApiBaseUrl,
  getServerAuthenticatedSession
} from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function MarketplaceListingPage({
  params,
  searchParams
}: {
  params: Promise<{ listingId: string }>;
  searchParams: Promise<{ src?: string; st?: string }>;
}) {
  const { listingId } = await params;
  const query = await searchParams;
  const [res, session] = await Promise.all([
    fetch(
      `${getApiBaseUrl()}/api/v1/marketplace/listings/${encodeURIComponent(listingId)}`,
      { cache: "no-store" }
    ),
    getServerAuthenticatedSession().catch(() => null)
  ]);
  if (!res.ok) {
    notFound();
  }
  const detail = (await res.json()) as MarketplaceListingDetailPayload;
  let userVehicles: PhysicalVehicleItem[] = [];
  let userTradeIns: TradeInItem[] = [];
  let canSubmitFormalOffer = false;
  if (session) {
    const [vehRes, verifRes, tradeInRes] = await Promise.all([
      callFastApiAuthenticated<PhysicalVehicleItem[]>("/api/v1/vehicles", {
        method: "GET",
        token: session.token
      }),
      callFastApiAuthenticated<VerificationsSummaryPayload>("/api/v1/verifications/me", {
        method: "GET",
        token: session.token
      }),
      callFastApiAuthenticated<TradeInItem[]>("/api/v1/trade-ins", {
        method: "GET",
        token: session.token
      })
    ]);
    userVehicles = vehRes.data ?? [];
    userTradeIns = tradeInRes.data ?? [];
    canSubmitFormalOffer = Boolean(verifRes.data?.canSubmitFormalOffer);
  }
  return (
    <ListingDetailView
      detail={detail}
      isAuthenticated={Boolean(session)}
      userVehicles={userVehicles}
      userTradeIns={userTradeIns}
      canSubmitFormalOffer={canSubmitFormalOffer}
      entrySource={query.src ?? "direct"}
      shareToken={query.st ?? null}
    />
  );
}
