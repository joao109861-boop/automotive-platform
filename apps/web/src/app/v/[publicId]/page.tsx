import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertCircle, Building2, CheckCircle2, MapPin } from "lucide-react";
import { ListingDetailView } from "@/components/marketplace/listing-detail";
import type { TradeInItem, VerificationsSummaryPayload } from "@/components/portal/account-hub";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import type { PublicListingResolvePayload } from "@/components/qr-sellers/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinorCurrency } from "@/lib/format";
import {
  callFastApiAuthenticated,
  getApiBaseUrl,
  getServerAuthenticatedSession
} from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function PermanentPublicListingPage({
  params,
  searchParams
}: {
  params: Promise<{ publicId: string }>;
  searchParams: Promise<{ src?: string; st?: string }>;
}) {
  const { publicId } = await params;
  const query = await searchParams;
  const entrySource = query.src ?? "direct";
  const shareToken = query.st ?? null;

  const [res, session] = await Promise.all([
    fetch(`${getApiBaseUrl()}/api/v1/listings/public/${encodeURIComponent(publicId)}`, {
      cache: "no-store"
    }),
    getServerAuthenticatedSession().catch(() => null)
  ]);

  if (!res.ok) {
    notFound();
  }

  const resolved = (await res.json()) as PublicListingResolvePayload;

  if (resolved.available && resolved.detail) {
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
        detail={resolved.detail}
        isAuthenticated={Boolean(session)}
        userVehicles={userVehicles}
        userTradeIns={userTradeIns}
        canSubmitFormalOffer={canSubmitFormalOffer}
        entrySource={entrySource}
        shareToken={shareToken}
        otherStoreListings={resolved.similarStoreListings}
      />
    );
  }

  return (
    <div
      className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6"
      data-testid="unavailable-public-listing-view"
    >
      <Card className="border-amber-500/40 bg-[#1C1F23]">
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent">{resolved.publicId}</Badge>
            <Badge variant="default">{resolved.availabilityState}</Badge>
          </div>
          <CardTitle className="mt-2 flex items-center gap-2 text-xl text-[#F4F5F7]">
            <AlertCircle className="h-5 w-5 text-[#FF9140]" aria-hidden="true" />
            {resolved.title}
          </CardTitle>
          <CardDescription className="text-sm text-[#F4F5F7]">
            {resolved.unavailableMessage ??
              "Este veículo não está mais disponível para negociação no momento."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-xs text-[#969DA6]">
          {resolved.storeInfo.name ? (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#363B42] bg-[#282C31] p-3">
              <Building2 className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              <span className="font-semibold text-[#F4F5F7]">{resolved.storeInfo.name}</span>
              <span className="flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {resolved.storeInfo.city}
              </span>
              {resolved.storeInfo.physicalStoreVerified ? (
                <Badge variant="ok">
                  <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                  Loja Física Verificada
                </Badge>
              ) : null}
              {resolved.storeInfo.organizationId ? (
                <Link
                  href={`/dealers/${encodeURIComponent(resolved.storeInfo.organizationId)}`}
                  className="ml-auto font-semibold text-[#FF9140] hover:underline"
                >
                  Ver estoque completo da loja →
                </Link>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-3">
            <Link
              href="/marketplace"
              className="inline-flex h-9 items-center rounded-lg bg-[#FF6B00] px-4 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
            >
              Explorar veículos disponíveis
            </Link>
            <Link
              href="/historico-veicular"
              className="inline-flex h-9 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-4 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Consultar histórico veicular
            </Link>
          </div>
        </CardContent>
      </Card>

      {resolved.similarStoreListings.length > 0 ? (
        <section className="space-y-3" data-testid="similar-store-listings">
          <h2 className="text-lg font-bold text-[#F4F5F7]">
            Veículos semelhantes disponíveis nesta loja
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {resolved.similarStoreListings.map((item) => (
              <Link
                key={item.id}
                href={item.publicPath ?? `/marketplace/${encodeURIComponent(item.id)}`}
                className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-4 transition hover:border-[#FF9140]"
              >
                <p className="font-semibold text-[#F4F5F7]">{item.title}</p>
                <p className="mt-1 text-sm font-bold text-[#FF9140] tabular-nums">
                  {formatMinorCurrency(item.amountMinor, item.currencyCode, "pt-BR")}
                </p>
                <p className="mt-1 text-xs text-[#969DA6]">
                  {item.city} • {item.modelYear}
                </p>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
