import type { CatalogConfigurationSummary } from "@/components/catalog/catalog-explorer";
import {
  ComparatorView,
  type ComparedItemPayload
} from "@/components/marketplace/comparator-view";
import type { MarketplaceListingSummary } from "@/components/marketplace/marketplace-explorer";
import { getApiBaseUrl, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function ComparePage({
  searchParams
}: {
  searchParams: Promise<{ listing?: string | string[]; config?: string | string[] }>;
}) {
  const sp = await searchParams;
  const apiBase = getApiBaseUrl();
  const session = await getServerAuthenticatedSession().catch(() => null);
  const isAuthenticated = Boolean(session);

  const [listingsRes, configsRes] = await Promise.all([
    fetch(`${apiBase}/api/v1/marketplace/listings`, { cache: "no-store" }),
    fetch(`${apiBase}/api/v1/catalog/configurations`, { cache: "no-store" })
  ]);

  const listings = listingsRes.ok
    ? ((await listingsRes.json()) as MarketplaceListingSummary[])
    : [];
  const configurations = configsRes.ok
    ? ((await configsRes.json()) as CatalogConfigurationSummary[])
    : [];

  const listingParams = Array.isArray(sp.listing)
    ? sp.listing
    : sp.listing
      ? [sp.listing]
      : [];
  const configParams = Array.isArray(sp.config)
    ? sp.config
    : sp.config
      ? [sp.config]
      : [];

  const maxAllowed = isAuthenticated ? 6 : 2;
  const urlTargets = [
    ...listingParams.map((id) => ({ itemType: "listing" as const, itemId: id })),
    ...configParams.map((id) => ({ itemType: "catalog_configuration" as const, itemId: id }))
  ].slice(0, maxAllowed);

  const initialTargets = [...urlTargets];

  if (initialTargets.length < 2 && configurations.length >= 2) {
    for (const c of configurations) {
      if (initialTargets.length >= 2) break;
      if (!initialTargets.some((t) => t.itemId === c.id)) {
        initialTargets.push({ itemType: "catalog_configuration", itemId: c.id });
      }
    }
  }

  const initialTargetKeys = urlTargets.map((t) =>
    t.itemType === "listing" ? `listing:${t.itemId}` : `catalog:${t.itemId}`
  );

  let initialComparison: { items: ComparedItemPayload[]; comparisonNotes: string[] } | null = null;
  if (initialTargets.length >= 2) {
    const cmpRes = await fetch(`${apiBase}/api/v1/marketplace/compare`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: initialTargets }),
      cache: "no-store"
    });
    if (cmpRes.ok) {
      initialComparison = (await cmpRes.json()) as {
        items: ComparedItemPayload[];
        comparisonNotes: string[];
      };
    }
  }

  return (
    <ComparatorView
      listings={listings}
      configurations={configurations}
      initialComparison={initialComparison}
      initialTargetKeys={initialTargetKeys}
      isAuthenticated={isAuthenticated}
    />
  );
}
