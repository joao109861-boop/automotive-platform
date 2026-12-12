import Link from "next/link";
import { notFound } from "next/navigation";
import type { MarketplaceListingSummary } from "@/components/marketplace/marketplace-explorer";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinorCurrency } from "@/lib/format";
import { getApiBaseUrl } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

interface ProSellerPayload {
  userId: string;
  displayName: string;
  countryCode: string;
  regionLabel: string | null;
  specialties: string[];
  hasPhysicalStore: boolean;
  listings: MarketplaceListingSummary[];
}

export default async function ProSellerProfilePage({
  params
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  const res = await fetch(`${getApiBaseUrl()}/api/v1/sellers/${encodeURIComponent(userId)}`, {
    cache: "no-store"
  });
  if (!res.ok) {
    notFound();
  }
  const pro = (await res.json()) as ProSellerPayload;

  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="accent">Vendedor Independente PRO ({pro.countryCode})</Badge>
          <Badge variant="default">
            {pro.hasPhysicalStore ? "Com estabelecimento" : "Atuação sem loja física simulada"}
          </Badge>
        </div>
        <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">{pro.displayName}</h1>
        <p className="mt-1 text-sm text-[#969DA6]">
          Região de atuação: {pro.regionLabel ?? "Regional (não detalhada)"}
        </p>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {pro.listings.length === 0 ? (
          <Card>
            <CardContent className="p-6 text-xs text-[#969DA6]">
              Nenhum anúncio publicado no momento para este profissional.
            </CardContent>
          </Card>
        ) : (
          pro.listings.map((item) => (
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
