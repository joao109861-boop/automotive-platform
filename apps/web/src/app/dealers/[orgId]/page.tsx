import Link from "next/link";
import { notFound } from "next/navigation";
import type { MarketplaceListingSummary } from "@/components/marketplace/marketplace-explorer";
import { DealerBranchesMap } from "@/components/maps/dealer-branches-map";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinorCurrency } from "@/lib/format";
import { getApiBaseUrl } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

interface DealerStorefrontPayload {
  organizationId: string;
  name: string;
  orgType: string;
  countryCode: string;
  verificationStatus: string;
  verifiedBadgeVisible: boolean;
  commercialAddress: string | null;
  branches: Array<{
    id: string;
    name: string;
    countryCode: string;
    city: string;
    isHeadquarters: boolean;
    latitude?: number | null;
    longitude?: number | null;
    formattedAddress?: string | null;
    pinConfirmed?: boolean;
    physicalStoreVerified?: boolean;
  }>;
  listings: MarketplaceListingSummary[];
}

export default async function DealerStorefrontPage({
  params
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  const res = await fetch(`${getApiBaseUrl()}/api/v1/dealers/${encodeURIComponent(orgId)}`, {
    cache: "no-store"
  });
  if (!res.ok) {
    notFound();
  }
  const store = (await res.json()) as DealerStorefrontPayload;
  const mapPins = store.branches
    .filter((b) => b.latitude != null && b.longitude != null)
    .map((b) => ({
      id: b.id,
      label: `${b.name} — ${b.city}`,
      latitude: Number(b.latitude),
      longitude: Number(b.longitude),
      verified: Boolean(b.physicalStoreVerified)
    }));

  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="accent">Loja Própria ({store.countryCode})</Badge>
          <Badge variant={store.verifiedBadgeVisible ? "ok" : "warning"}>
            {store.verifiedBadgeVisible
              ? "Possui Loja Física Verificada"
              : `Status: ${store.verificationStatus}`}
          </Badge>
        </div>
        <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">{store.name}</h1>
        <p className="mt-1 text-sm text-[#969DA6]">
          {store.commercialAddress ?? "Endereço comercial não informado para verificação."}
        </p>
        {store.branches.length > 0 ? (
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            {store.branches.map((b) => (
              <div
                key={b.id}
                data-testid={`dealer-branch-card-${b.id}`}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#282C31] px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#F4F5F7]">
                    {b.name} · {b.city} ({b.countryCode})
                  </p>
                  {b.formattedAddress ? (
                    <p className="truncate text-[11px] text-[#969DA6]">{b.formattedAddress}</p>
                  ) : null}
                </div>
                {b.physicalStoreVerified ? (
                  <Badge variant="ok" data-testid={`dealer-branch-verified-${b.id}`}>
                    Loja Física Verificada
                  </Badge>
                ) : (
                  <Badge variant="default" data-testid={`dealer-branch-unverified-${b.id}`}>
                    Não verificada
                  </Badge>
                )}
              </div>
            ))}
          </div>
        ) : null}
        {mapPins.length > 0 ? (
          <div className="mt-4">
            <DealerBranchesMap pins={mapPins} />
          </div>
        ) : null}
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {store.listings.length === 0 ? (
          <Card>
            <CardContent className="p-6 text-xs text-[#969DA6]">
              Nenhum anúncio publicado no momento nesta loja.
            </CardContent>
          </Card>
        ) : (
          store.listings.map((item) => (
            <Card key={item.id}>
              <CardHeader>
                <CardTitle>{item.title}</CardTitle>
                <CardDescription>
                  {item.city} ({item.regionLabel})
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <p className="text-lg font-bold text-[#FF9140] tabular-nums">
                  {formatMinorCurrency(item.amountMinor, item.currencyCode, "pt-BR")}
                </p>
                <Link
                  href={`/marketplace/${encodeURIComponent(item.id)}`}
                  className="inline-flex rounded-lg bg-[#FF6B00] px-3 py-2 font-semibold text-[#121416] hover:bg-[#FF9140]"
                >
                  Ver anúncio
                </Link>
              </CardContent>
            </Card>
          ))
        )}
      </section>
    </div>
  );
}
