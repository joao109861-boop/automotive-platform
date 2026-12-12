import {
  MarketplaceExplorer,
  type MarketplaceListingSummary
} from "@/components/marketplace/marketplace-explorer";
import {
  callFastApiAuthenticated,
  getApiBaseUrl,
  getServerAuthenticatedSession
} from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function MarketplacePage() {
  const session = await getServerAuthenticatedSession().catch(() => null);
  const listingsRes = await fetch(`${getApiBaseUrl()}/api/v1/marketplace/listings`, {
    cache: "no-store"
  });
  const initialListings = listingsRes.ok
    ? ((await listingsRes.json()) as MarketplaceListingSummary[])
    : [];

  let initialFavoriteIds: string[] = [];
  if (session?.token) {
    const favRes = await callFastApiAuthenticated<Array<{ listingId: string }>>(
      "/api/v1/marketplace/favorites",
      { method: "GET", token: session.token }
    );
    initialFavoriteIds = (favRes.data ?? []).map((f) => f.listingId);
  }

  return (
    <MarketplaceExplorer
      initialListings={initialListings}
      initialFavoriteIds={initialFavoriteIds}
      isAuthenticated={Boolean(session)}
    />
  );
}
