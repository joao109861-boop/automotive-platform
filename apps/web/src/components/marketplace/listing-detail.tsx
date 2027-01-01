"use client";

import Image from "next/image";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  ArrowLeftRight,
  Calculator,
  Handshake,
  Heart,
  Lock,
  MapPin,
  Maximize2,
  Repeat,
  Share2,
  ShieldCheck,
  Store,
  UserCheck
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { CurrencyCode, SupportedLocale } from "@automotive-platform/types";
import {
  getDamageRepairBadgeLabel,
  getDamageTypeLabel,
  type DamageMarkerPoint
} from "@/lib/damage-types";
import { useCompare } from "@/components/compare-context";
import { useFavorites } from "@/components/favorites-context";
import { ListingAutoReportCta } from "@/components/autoreport/listing-autoreport-cta";
import { DamagePhotoOverlay } from "@/components/marketplace/damage-photo-overlay";
import { TireConditionDisplay } from "@/components/marketplace/tire-condition-display";
import {
  WhatsAppContactButton,
  WhatsAppIcon
} from "@/components/marketplace/listing-quick-actions";
import type { MarketplaceListingSummary } from "@/components/marketplace/marketplace-explorer";
import { SellerIdentityBadges } from "@/components/marketplace/seller-identity-badges";
import type { TradeInItem } from "@/components/portal/account-hub";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import { formatMinorCurrency, formatMinorToMajorInput, parseMajorToMinorCurrency } from "@/lib/format";
import { PhotoLightbox, type LightboxPhotoItem } from "@/components/ui/photo-lightbox";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface MarketplaceTcoResult {
  currencyCode: "BRL" | "PYG" | "USD";
  horizonMonths: number;
  acquisitionReferenceMinor: number;
  fuelCostMinor: number;
  maintenanceCostMinor: number;
  insuranceCostMinor: number;
  taxCostMinor: number;
  depreciationCostMinor: number;
  totalOwnershipCostMinor: number;
  monthlyAverageMinor: number;
  excludesPurchasePriceFromSum: boolean;
  assumptions: string[];
  missingInputs: string[];
  disclaimer: string;
}

export interface MarketplaceListingDetailPayload {
  summary: MarketplaceListingSummary;
  description: string;
  exchangeNotes: string | null;
  conditionSummary: string;
  hasServiceRecords: boolean;
  declaredAnnualInsuranceMinor: number | null;
  noDamagesDeclared?: boolean;
  frontTiresCondition?: string | null;
  rearTiresCondition?: string | null;
  organizationId?: string | null;
  organizationSlug?: string | null;
  proSellerUserId?: string | null;
  proSellerSlug?: string | null;
  sellerDisplayName?: string | null;
  sellerLogoUrl?: string | null;
  physicalStoreVerified?: boolean;
  identityVerified?: boolean;
  offersEnabled?: boolean;
  locationNotice: string;
  steeringPosition: string;
  steeringConversionStatus: string;
  media: Array<{
    id: string;
    mediaVersionId: string;
    sortOrder: number;
    isCover: boolean;
    isVirtualEnvironment: boolean;
    plateAnonymized: boolean;
    captureStepCode?: string | null;
    damageType?: string | null;
    damageNotes?: string | null;
    damageMarkers?: DamageMarkerPoint[];
    damageRepaired?: boolean;
    damagePhotoStage?: string | null;
    damageGroupId?: string | null;
    url: string;
  }>;
  specifications: Array<{
    fieldKey: string;
    category: string;
    valueNormalized: string | null;
    normalizedUnit: string | null;
    availability: "available" | "unavailable";
    sourceName: string;
  }>;
  initialTco: MarketplaceTcoResult;
}

interface FinancingSimulationResult {
  currencyCode: CurrencyCode;
  vehiclePriceMinor: number;
  downPaymentMinor: number;
  financedAmountMinor: number;
  months: number;
  monthlyInterestRatePct: number;
  monthlyPaymentMinor: number;
  totalPaidMinor: number;
  totalInterestMinor: number;
  isPureMathSimulation: boolean;
  disclaimer: string;
}

export function ListingDetailView({
  detail,
  isAuthenticated = false,
  userVehicles = [],
  userTradeIns = [],
  canSubmitFormalOffer = false,
  entrySource = "direct",
  shareToken = null,
  otherStoreListings = []
}: {
  detail: MarketplaceListingDetailPayload;
  isAuthenticated?: boolean;
  userVehicles?: readonly PhysicalVehicleItem[];
  userTradeIns?: readonly TradeInItem[];
  canSubmitFormalOffer?: boolean;
  entrySource?: string;
  shareToken?: string | null;
  otherStoreListings?: readonly MarketplaceListingSummary[];
}) {
  const tCad = useTranslations("cadastros");
  const locale = useLocale() as SupportedLocale;
  const s = detail.summary;
  const { isInCompare, toggleCompareItem } = useCompare();
  const { isFavorite, toggleFavorite } = useFavorites();
  const isCompared = isInCompare("listing", s.id);
  const isFav = isFavorite(s.id);
  const [anonSessionId] = useState<string>(() => {
    if (typeof window === "undefined") return "ssr-session";
    const key = "autofacil_qr_sess";
    const existing = window.localStorage.getItem(key);
    if (existing) return existing;
    const generated = `sess_${Math.random().toString(36).slice(2, 12)}`;
    window.localStorage.setItem(key, generated);
    return generated;
  });

  useEffect(() => {
    void fetch("/api/qr-events/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        listingId: s.id,
        eventType: "view",
        source: entrySource || "direct",
        shareToken,
        anonymousSessionId: anonSessionId
      })
    }).catch(() => undefined);
  }, [s.id, entrySource, shareToken, anonSessionId]);

  const [tco, setTco] = useState<MarketplaceTcoResult>(detail.initialTco);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [monthlyKm, setMonthlyKm] = useState("1500");
  const [horizonMonths, setHorizonMonths] = useState("36");
  const [annualInsurance, setAnnualInsurance] = useState(
    detail.declaredAnnualInsuranceMinor !== null
      ? String(detail.declaredAnnualInsuranceMinor)
      : "420000"
  );
  const [busyTco, setBusyTco] = useState(false);

  // Etapa 07 + Marco 1 — Ofertas (exige identity_verified), Permuta, WhatsApp (sem chat interno) e Simulador Matemático
  const [offerAmount, setOfferAmount] = useState(String(Math.max(1000, s.amountMinor - 200000)));
  const [offerMessage, setOfferMessage] = useState("");
  const [offerBanner, setOfferBanner] = useState<string | null>(null);
  const [exchangeVehicleId, setExchangeVehicleId] = useState(userVehicles[0]?.id ?? "");
  const [selectedTradeInId, setSelectedTradeInId] = useState(userTradeIns[0]?.id ?? "");
  const [exchangeSummary, setExchangeSummary] = useState("");
  const [exchangeDiff, setExchangeDiff] = useState("");
  const [exchangeBanner, setExchangeBanner] = useState<string | null>(null);
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);
  const [whatsappDraftMessage, setWhatsappDraftMessage] = useState<string>("");
  const [whatsappPhoneDigits, setWhatsappPhoneDigits] = useState<string>("");
  const [whatsappRecipientInfo, setWhatsappRecipientInfo] = useState<string | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const [commError, setCommError] = useState<string | null>(null);
  const [commBusy, setCommBusy] = useState<string | null>(null);

  const [downPaymentMajor, setDownPaymentMajor] = useState(() =>
    formatMinorToMajorInput(Math.round(s.amountMinor * 0.2), s.currencyCode)
  );
  const [simMonths, setSimMonths] = useState("48");
  const [simRatePct, setSimRatePct] = useState("1.49");
  const [financingResult, setFinancingResult] = useState<FinancingSimulationResult | null>(null);
  const [busyFinancing, setBusyFinancing] = useState(false);

  async function handleSubmitOffer(event: FormEvent) {
    event.preventDefault();
    setCommBusy("offer");
    setCommError(null);
    setOfferBanner(null);
    try {
      const res = await fetch("/api/commercial/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId: s.id,
          amountMinor: Number(offerAmount),
          currencyCode: s.currencyCode,
          message: offerMessage.trim() || null
        })
      });
      const body = (await res.json().catch(() => null)) as {
        id?: string;
        negotiationRuleNotice?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !body?.id) {
        setCommError(body?.detail?.message ?? "Faça login como interessado para enviar oferta.");
        return;
      }
      setOfferBanner(
        `Oferta registrada (${body.id.slice(0, 8)}). ${body.negotiationRuleNotice ?? ""}`
      );
      setOfferMessage("");
    } finally {
      setCommBusy(null);
    }
  }

  async function handleSubmitExchange(event: FormEvent) {
    event.preventDefault();
    setCommBusy("exchange");
    setCommError(null);
    setExchangeBanner(null);
    const chosenTradeIn = userTradeIns.find((t) => t.id === selectedTradeInId);
    const finalSummary = exchangeSummary.trim() || chosenTradeIn?.title || "";
    try {
      const res = await fetch("/api/commercial/exchanges/proposals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetListingId: s.id,
          offeredVehicleId: exchangeVehicleId || chosenTradeIn?.vehicleId || null,
          offeredSummary: finalSummary,
          cashDifferenceMinor: exchangeDiff.trim() ? Number(exchangeDiff) : null,
          currencyCode: s.currencyCode
        })
      });
      const body = (await res.json().catch(() => null)) as {
        id?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !body?.id) {
        setCommError(
          body?.detail?.message ?? "Faça login para enviar uma proposta de permuta."
        );
        return;
      }
      setExchangeBanner(`Proposta de permuta registrada (${body.id.slice(0, 8)}).`);
      setExchangeSummary("");
    } finally {
      setCommBusy(null);
    }
  }

  async function handleSimulateFinancing(event: FormEvent) {
    event.preventDefault();
    setBusyFinancing(true);
    setCommError(null);
    try {
      const downMinor = downPaymentMajor.trim()
        ? (parseMajorToMinorCurrency(downPaymentMajor, s.currencyCode) ?? 0)
        : 0;
      const res = await fetch("/api/marketplace/financing/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId: s.id,
          vehiclePriceMinor: s.amountMinor,
          downPaymentMinor: downMinor,
          months: Number(simMonths),
          monthlyInterestRatePct: Number(simRatePct),
          currencyCode: s.currencyCode
        })
      });
      const body = (await res.json().catch(() => null)) as
        | (FinancingSimulationResult & { detail?: { message?: string } })
        | null;
      if (!res.ok || !body) {
        setCommError(body?.detail?.message ?? "Não foi possível simular financiamento.");
        return;
      }
      setFinancingResult(body);
    } finally {
      setBusyFinancing(false);
    }
  }

  async function handleWhatsAppClick() {
    setCommBusy("wa");
    setCommError(null);
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "https://autofacil.local";
      const res = await fetch(
        `/api/listings/${encodeURIComponent(s.id)}/whatsapp-contact`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            source: entrySource || "direct",
            shareToken,
            anonymousSessionId: anonSessionId,
            locale: locale === "es-PY" ? "es-PY" : "pt-BR",
            publicBaseUrl: origin
          })
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          available: boolean;
          whatsappUrl: string | null;
          prefilledMessage: string;
          recipientDisplayName: string | null;
          recipientRoleLabel: string | null;
          unavailableReason: string | null;
        };
        if (!data.available || !data.whatsappUrl) {
          setWhatsappUrl(null);
          setCommError(
            data.unavailableReason ??
              "Atendimento via WhatsApp temporariamente indisponível para este anúncio."
          );
          return;
        }
        const digitsMatch = data.whatsappUrl.match(/wa\.me\/(\d+)/);
        setWhatsappPhoneDigits(digitsMatch?.[1] ?? "");
        setWhatsappDraftMessage(data.prefilledMessage);
        setWhatsappRecipientInfo(
          data.recipientDisplayName
            ? `${data.recipientDisplayName}${data.recipientRoleLabel ? ` (${data.recipientRoleLabel})` : ""}`
            : null
        );
        setWhatsappUrl(data.whatsappUrl);
      } else {
        setCommError("Entre na sua conta para liberar o contato via WhatsApp.");
      }
    } finally {
      setCommBusy(null);
    }
  }

  async function handlePublicShare() {
    const target =
      typeof window !== "undefined"
        ? `${window.location.origin}${s.publicPath ?? `/marketplace/${s.id}`}`
        : (s.publicPath ?? `/marketplace/${s.id}`);
    void fetch("/api/qr-events/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        listingId: s.id,
        eventType: "share",
        source: "dealer_share",
        anonymousSessionId: anonSessionId
      })
    }).catch(() => undefined);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: s.title, url: target });
        return;
      } catch {
        // Fallback para copiar link
      }
    }
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(target);
      setShareFeedback("Link copiado!");
      setTimeout(() => setShareFeedback(null), 2500);
    }
  }

  async function handleRecalculateTco(event: FormEvent) {
    event.preventDefault();
    setBusyTco(true);
    try {
      const res = await fetch("/api/marketplace/tco", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountMinor: s.amountMinor,
          currencyCode: s.currencyCode,
          monthlyKm: Number(monthlyKm),
          horizonMonths: Number(horizonMonths),
          consumptionKmlX10: s.urbanConsumptionKmlX10,
          annualInsuranceMinor: annualInsurance.trim() ? Number(annualInsurance) : null
        })
      });
      if (res.ok) {
        setTco((await res.json()) as MarketplaceTcoResult);
      }
    } finally {
      setBusyTco(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/marketplace" className="text-xs text-[#FF9140] hover:underline">
          ← Voltar para o Marketplace
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {s.publicId ? (
            <Badge variant="default" data-testid="detail-public-id-badge">
              Código: {s.publicId}
            </Badge>
          ) : null}
          <Button
            type="button"
            variant={isFav ? "primary" : "outline"}
            size="sm"
            onClick={() => void toggleFavorite(s.id)}
            data-testid="detail-favorite-btn"
            aria-label={isFav ? "Remover dos favoritos" : "Favoritar anúncio"}
          >
            <Heart className="h-3.5 w-3.5" aria-hidden="true" />
            {isFav ? "Favoritado" : "Favoritar"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handlePublicShare()}
            data-testid="detail-share-btn"
          >
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            {shareFeedback ?? "Compartilhar"}
          </Button>
          <Button
            type="button"
            variant={isCompared ? "primary" : "secondary"}
            size="sm"
            onClick={() =>
              toggleCompareItem({
                itemType: "listing",
                itemId: s.id,
                title: s.title,
                subtitle: String(s.modelYear)
              })
            }
            data-testid="detail-compare-btn"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            {isCompared ? "Na comparação" : "Comparar"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card className="min-w-0 overflow-hidden">
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-2">
                  <SellerIdentityBadges
                    sellerProfileType={s.sellerProfileType}
                    displayName={detail.sellerDisplayName ?? s.organizationName}
                    logoUrl={detail.sellerLogoUrl ?? s.organizationLogoUrl}
                    physicalStoreVerified={detail.physicalStoreVerified}
                    identityVerified={detail.identityVerified}
                    branchName={s.branchName}
                    stockCode={s.stockCode}
                    responsibleSeller={s.responsibleSeller}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="default">Mercado origem: {s.originMarketCode}</Badge>
                    {s.acceptsExchange ? <Badge variant="ok">Aceita permuta</Badge> : null}
                    {s.reportSponsorshipEnabled ? (
                      <Badge variant="ok" data-testid="listing-report-sponsored-badge">
                        <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                        {locale === "es-PY"
                          ? "Informe Liberado por el Vendedor"
                          : "Relatório Liberado pelo Vendedor"}
                      </Badge>
                    ) : null}
                  </div>
                  <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">{s.title}</h1>
                  <p className="text-sm text-[#969DA6]">{detail.description}</p>
                </div>
                <p className="text-2xl font-extrabold text-[#FF9140] tabular-nums">
                  {formatMinorCurrency(s.amountMinor, s.currencyCode, locale)}
                </p>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <ListingAutoReportCta
                listingId={s.id}
                sponsoredBySeller={Boolean(s.reportSponsorshipEnabled)}
                isAuthenticated={isAuthenticated}
              />
              {(() => {
                const isEs = locale === "es-PY";
                const regularMedia = detail.media.filter((m) => m.captureStepCode !== "damages");
                const damageMedia = detail.media.filter((m) => m.captureStepCode === "damages");
                const mainGallery = regularMedia.length > 0 ? regularMedia : damageMedia;
                const lightboxItems: LightboxPhotoItem[] = [
                  ...mainGallery.map((m, idx) => ({
                    id: m.id,
                    url: `/api/marketplace/media/${encodeURIComponent(m.mediaVersionId)}`,
                    alt: s.title,
                    title: `${s.title} · Foto ${idx + 1}`,
                    badgeLabel: m.isVirtualEnvironment ? "Ambiente virtual" : "Foto anonimizada",
                    badgeVariant: (m.isVirtualEnvironment ? "accent" : "default") as
                      | "accent"
                      | "default"
                  })),
                  ...(regularMedia.length > 0
                    ? damageMedia.map((m) => ({
                        id: m.id,
                        url: `/api/marketplace/media/${encodeURIComponent(m.mediaVersionId)}`,
                        alt: `Avaria: ${getDamageTypeLabel(m.damageType, isEs)}`,
                        title: s.title,
                        badgeLabel: `Avaria: ${getDamageTypeLabel(m.damageType, isEs)}`,
                        badgeVariant: "warning" as const,
                        subtitle: m.damageNotes ?? null,
                        damageMarkers: m.damageMarkers ?? []
                      }))
                    : [])
                ];
                return (
                  <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {mainGallery.map((m, idx) => (
                        <div
                          key={m.id}
                          className="space-y-1.5 rounded-lg border border-[#363B42] bg-[#1C1F23] p-2.5"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <Badge variant={m.isVirtualEnvironment ? "accent" : "default"}>
                              {m.isVirtualEnvironment ? "Ambiente virtual" : "Foto anonimizada"}
                            </Badge>
                            <span className="text-[#969DA6]">
                              Placa oculta: {m.plateAnonymized ? "Sim" : "N/A"}
                            </span>
                          </div>
                          <div className="relative aspect-[16/10] w-full overflow-hidden rounded bg-[#121416]">
                            <Image
                              src={`/api/marketplace/media/${encodeURIComponent(m.mediaVersionId)}`}
                              alt={s.title}
                              fill
                              unoptimized
                              onClick={() => setLightboxIndex(idx)}
                              className="cursor-zoom-in object-contain"
                            />
                            <button
                              type="button"
                              onClick={() => setLightboxIndex(idx)}
                              aria-label="Ver foto em tamanho real"
                              title="Ver em tamanho real"
                              data-testid={`listing-expand-photo-${m.id}`}
                              className="absolute right-2 top-2 inline-flex min-h-8 min-w-8 items-center justify-center rounded-md border border-white/15 bg-black/70 text-[#F4F5F7] transition hover:border-[#FF9140] hover:text-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
                            >
                              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {damageMedia.length > 0 ? (
                      <section
                        className="space-y-3 rounded-lg border border-amber-500/40 bg-[#1C1F23] p-4"
                        data-testid="listing-damages-section"
                      >
                        <div className="space-y-1">
                          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-amber-300">
                            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                            Transparência: Avarias e Detalhes Reais
                          </h2>
                          <p className="text-xs text-[#969DA6]">
                            Registros fotográficos informados pelo vendedor para avaliação transparente.
                          </p>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {damageMedia.map((m, dmgIdx) => {
                            const targetIdx =
                              regularMedia.length > 0 ? mainGallery.length + dmgIdx : dmgIdx;
                            return (
                              <div
                                key={m.id}
                                className="space-y-2 rounded-lg border border-amber-500/30 bg-[#121416] p-2.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge variant="warning">
                                      Avaria: {getDamageTypeLabel(m.damageType, isEs)}
                                    </Badge>
                                    <Badge variant={m.damageRepaired ? "ok" : "warning"}>
                                      {getDamageRepairBadgeLabel(
                                        m.damageRepaired,
                                        m.damagePhotoStage,
                                        isEs
                                      )}
                                    </Badge>
                                  </div>
                                  <span className="text-[#969DA6]">
                                    Placa oculta: {m.plateAnonymized ? "Sim" : "N/A"}
                                  </span>
                                </div>
                                <DamagePhotoOverlay
                                  src={`/api/marketplace/media/${encodeURIComponent(m.mediaVersionId)}`}
                                  alt={`Avaria: ${getDamageTypeLabel(m.damageType, isEs)}`}
                                  markers={m.damageMarkers ?? []}
                                  onExpand={() => setLightboxIndex(targetIdx)}
                                  expandTestId={`listing-expand-photo-${m.id}`}
                                />
                                {m.damageNotes ? (
                                  <p className="text-xs text-amber-200">{m.damageNotes}</p>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    ) : detail.noDamagesDeclared ? (
                      <section
                        className="flex items-center gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-950/20 p-3.5 text-xs text-emerald-200"
                        data-testid="listing-no-damages-notice"
                      >
                        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                        <span>
                          <strong>Vendedor informa ausência de problemas a serem mostrados.</strong>
                        </span>
                      </section>
                    ) : null}

                    <TireConditionDisplay
                      frontTiresCondition={detail.frontTiresCondition}
                      rearTiresCondition={detail.rearTiresCondition}
                      isEs={isEs}
                    />
                    <PhotoLightbox
                      items={lightboxItems}
                      activeIndex={lightboxIndex}
                      onClose={() => setLightboxIndex(null)}
                    />
                  </>
                );
              })()}

              <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#363B42] bg-[#1C1F23] p-4 text-xs sm:grid-cols-2">
                <p className="flex items-center gap-1.5 text-[#F4F5F7]">
                  <MapPin className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                  {s.city} ({s.regionLabel})
                </p>
                <p className="flex items-center gap-1.5 text-[#F4F5F7]">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  Identificador mascarado: <strong>{s.maskedIdentifier}</strong>
                </p>
                <p className="text-[#969DA6] sm:col-span-2">{detail.locationNotice}</p>
                <p className="text-[#969DA6] sm:col-span-2">
                  Direção: {detail.steeringPosition} ({detail.steeringConversionStatus}) ·{" "}
                  {detail.conditionSummary}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0 overflow-hidden">
            <CardHeader>
              <CardTitle>Ficha Técnica com Proveniência (Vehicle Master)</CardTitle>
              <CardDescription>
                Campos ausentes exibem Indisponível (não inventado)
              </CardDescription>
            </CardHeader>
            <CardContent>
              {detail.specifications.length === 0 ? (
                <p className="text-xs text-[#969DA6]">
                  Unidade sem configuração técnica do catálogo vinculada (dados não inventados).
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {detail.specifications.map((sp) => (
                    <div
                      key={`${sp.fieldKey}-${sp.sourceName}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] px-3 py-2 text-xs"
                    >
                      <span className="text-[#969DA6]">{sp.fieldKey}</span>
                      <span className="font-semibold text-[#F4F5F7] tabular-nums">
                        {sp.availability === "available" && sp.valueNormalized
                          ? `${sp.valueNormalized} ${sp.normalizedUnit ?? ""}`
                          : "Indisponível (não inventado)"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Coluna TCO */}
        <div className="min-w-0 space-y-6">
          <Card className="min-w-0 overflow-hidden" data-testid="listing-tco-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calculator className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                Calculadora TCO (Sem Duplicidade)
              </CardTitle>
              <CardDescription>{tco.disclaimer}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <form onSubmit={handleRecalculateTco} className="space-y-3">
                <Input
                  label="Quilometragem mensal (km)"
                  type="number"
                  min="100"
                  max="20000"
                  value={monthlyKm}
                  onChange={(e) => setMonthlyKm(e.target.value)}
                  data-testid="tco-monthly-km-input"
                />
                <Input
                  label="Horizonte (meses)"
                  type="number"
                  min="1"
                  max="120"
                  value={horizonMonths}
                  onChange={(e) => setHorizonMonths(e.target.value)}
                  data-testid="tco-horizon-input"
                />
                <Input
                  label="Seguro anual informado (unidade mínima)"
                  type="number"
                  min="0"
                  value={annualInsurance}
                  onChange={(e) => setAnnualInsurance(e.target.value)}
                  data-testid="tco-insurance-input"
                />
                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  loading={busyTco}
                  data-testid="tco-recalculate-btn"
                >
                  Recalcular TCO
                </Button>
              </form>

              <div
                data-testid="tco-breakdown"
                className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3 tabular-nums"
              >
                <div className="flex justify-between">
                  <span className="text-[#969DA6]">Combustível ({tco.horizonMonths}m)</span>
                  <strong className="text-[#F4F5F7]">
                    {formatMinorCurrency(tco.fuelCostMinor, tco.currencyCode, locale)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#969DA6]">Manutenção estimada</span>
                  <strong className="text-[#F4F5F7]">
                    {formatMinorCurrency(tco.maintenanceCostMinor, tco.currencyCode, locale)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#969DA6]">Seguro</span>
                  <strong className="text-[#F4F5F7]">
                    {formatMinorCurrency(tco.insuranceCostMinor, tco.currencyCode, locale)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#969DA6]">Impostos</span>
                  <strong className="text-[#F4F5F7]">
                    {formatMinorCurrency(tco.taxCostMinor, tco.currencyCode, locale)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#969DA6]">Depreciação</span>
                  <strong className="text-[#F4F5F7]">
                    {formatMinorCurrency(tco.depreciationCostMinor, tco.currencyCode, locale)}
                  </strong>
                </div>
                <div className="flex justify-between border-t border-[#363B42] pt-2 text-sm">
                  <span className="font-semibold text-[#F4F5F7]">Total TCO (sem compra)</span>
                  <strong className="text-[#FF9140]" data-testid="tco-total-value">
                    {formatMinorCurrency(tco.totalOwnershipCostMinor, tco.currencyCode, locale)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#969DA6]">Média mensal</span>
                  <strong className="text-[#F4F5F7]">
                    {formatMinorCurrency(tco.monthlyAverageMinor, tco.currencyCode, locale)}
                  </strong>
                </div>
              </div>

              {tco.missingInputs.length > 0 ? (
                <p className="text-[11px] text-[#969DA6]">
                  Campos ausentes no cálculo: {tco.missingInputs.join("; ")}
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card className="min-w-0 overflow-hidden" data-testid="listing-commercial-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Handshake className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                Mesa de Negócios, Permuta & Contato
              </CardTitle>
              <CardDescription>
                Envio simples de ofertas (sem contraproposta, leilão ou aceite automático).
                Limiar do vendedor é estritamente privado.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <SellerIdentityBadges
                sellerProfileType={s.sellerProfileType}
                displayName={detail.sellerDisplayName ?? s.organizationName}
                logoUrl={detail.sellerLogoUrl ?? s.organizationLogoUrl}
                physicalStoreVerified={detail.physicalStoreVerified}
                identityVerified={detail.identityVerified}
                branchName={s.branchName}
                stockCode={s.stockCode}
                responsibleSeller={s.responsibleSeller}
                compact
              />
              {detail.organizationId ? (
                <Link
                  href={`/dealers/${encodeURIComponent(detail.organizationId)}`}
                  data-testid="listing-dealer-storefront-link"
                  className="inline-flex w-full items-center justify-center rounded-lg border border-[#454C55] px-3 py-2 text-xs font-medium text-[#FF9140] hover:border-[#FF9140]"
                >
                  Ver vitrine da loja / concessionária
                </Link>
              ) : detail.proSellerUserId ? (
                <Link
                  href={`/sellers/${encodeURIComponent(detail.proSellerUserId)}`}
                  data-testid="listing-pro-profile-link"
                  className="inline-flex w-full items-center justify-center rounded-lg border border-[#454C55] px-3 py-2 text-xs font-medium text-[#FF9140] hover:border-[#FF9140]"
                >
                  Ver perfil do vendedor PRO
                </Link>
              ) : null}

              {!isAuthenticated ? (
                <div
                  data-testid="guest-listing-gate"
                  className="space-y-3 rounded-lg border border-[#FF6B00]/50 bg-[#1C1F23] p-4"
                >
                  <p className="flex items-center gap-2 font-semibold text-[#F4F5F7]">
                    <Lock className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                    Ações exclusivas para cadastrados
                  </p>
                  <p className="text-[#969DA6]">{tCad("guestListingNotice")}</p>
                  <WhatsAppContactButton
                    listingId={s.id}
                    listingTitle={s.title}
                    isAuthenticated={false}
                    className="w-full"
                    source={entrySource || "listing_detail"}
                    testId="whatsapp-guest-cta"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/auth/login?next=${encodeURIComponent(`/marketplace/${s.id}`)}`}
                      data-testid="guest-login-cta"
                      className="inline-flex h-8 items-center rounded-md bg-[#FF6B00] px-3 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
                    >
                      Entrar na conta
                    </Link>
                    <Link
                      href={`/auth/register?next=${encodeURIComponent(`/marketplace/${s.id}`)}`}
                      className="inline-flex h-8 items-center rounded-md border border-[#454C55] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
                    >
                      Criar conta
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  {commError ? (
                    <p
                      role="alert"
                      data-testid="commercial-detail-error"
                      className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-2.5 text-rose-200"
                    >
                      {commError}
                    </p>
                  ) : null}

                  <div className="space-y-2.5 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3">
                    <p className="flex items-center gap-1.5 font-semibold text-[#F4F5F7]">
                      <WhatsAppIcon className="h-4 w-4 text-[#FF6B00]" />
                      Falar com Vendedor via WhatsApp
                    </p>
                    {s.responsibleSeller ? (
                      <p className="flex items-center gap-1.5 text-[11px] text-[#F4F5F7]">
                        <UserCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                        Responsável: <strong>{s.responsibleSeller.displayName}</strong> (
                        {s.responsibleSeller.jobTitle})
                      </p>
                    ) : null}
                    <p className="text-[11px] text-[#969DA6]">
                      Comunicação externa exclusivamente via WhatsApp (sem chat interno). O clique
                      registra apenas intenção de contato.
                    </p>
                    <button
                      type="button"
                      disabled={commBusy === "wa"}
                      onClick={() => void handleWhatsAppClick()}
                      data-testid="whatsapp-click-btn"
                      className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-[#FF6B00]/50 bg-transparent px-3.5 text-xs font-semibold text-[#FF6B00] transition-colors hover:border-[#FF6B00] hover:bg-[#FF6B00]/10 hover:text-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] disabled:opacity-50"
                    >
                      <WhatsAppIcon className="h-4 w-4" />
                      {commBusy === "wa" ? "Conectando..." : "Falar com vendedor (WhatsApp)"}
                    </button>
                    {whatsappUrl ? (
                      <div className="space-y-2 border-t border-[#363B42] pt-2">
                        {whatsappRecipientInfo ? (
                          <p className="text-[11px] text-emerald-300">
                            Atendimento direcionado para: <strong>{whatsappRecipientInfo}</strong>
                          </p>
                        ) : null}
                        <label className="block text-[11px] text-[#969DA6]">
                          Mensagem editável antes do envio:
                        </label>
                        <textarea
                          rows={4}
                          value={whatsappDraftMessage}
                          onChange={(e) => setWhatsappDraftMessage(e.target.value)}
                          data-testid="whatsapp-editable-message"
                          className="w-full rounded-md border border-[#363B42] bg-[#282C31] p-2 text-[11px] text-[#F4F5F7]"
                        />
                        <a
                          href={`https://wa.me/${whatsappPhoneDigits}?text=${encodeURIComponent(whatsappDraftMessage)}`}
                          target="_blank"
                          rel="noreferrer"
                          data-testid="whatsapp-tracked-link"
                          className="inline-flex w-full items-center justify-center rounded-md bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                        >
                          Abrir WhatsApp Agora
                        </a>
                      </div>
                    ) : null}
                  </div>

                  <form
                    onSubmit={handleSubmitOffer}
                    className="space-y-2.5 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                  >
                    <p className="font-semibold text-[#F4F5F7]">Proposta Formal (Oferta Simples)</p>
                    {!canSubmitFormalOffer ? (
                      <div
                        data-testid="offer-identity-required-banner"
                        className="space-y-1.5 rounded border border-amber-500/40 bg-amber-950/20 p-2.5 text-[11px] text-amber-200"
                      >
                        <p>
                          Proposta financeira formal exige verificação de identidade pessoal
                          aprovada.
                        </p>
                        <Link href="/app" className="font-semibold text-[#FF9140] underline">
                          Verificar identidade pessoal em Minha Conta →
                        </Link>
                      </div>
                    ) : null}
                    <Input
                      label={`Valor da oferta (${s.currencyCode} · unidade mínima)`}
                      type="number"
                      min="1"
                      value={offerAmount}
                      onChange={(e) => setOfferAmount(e.target.value)}
                      data-testid="offer-amount-input"
                      required
                    />
                    <Input
                      label="Observação ao vendedor (opcional)"
                      value={offerMessage}
                      onChange={(e) => setOfferMessage(e.target.value)}
                      placeholder="Ex.: Pagamento externo após vistoria."
                      data-testid="offer-message-input"
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      className="w-full"
                      loading={commBusy === "offer"}
                      data-testid="offer-submit-btn"
                    >
                      Enviar oferta simples
                    </Button>
                    {offerBanner ? (
                      <p data-testid="offer-success-banner" className="text-[11px] text-emerald-300">
                        {offerBanner}
                      </p>
                    ) : null}
                  </form>

                  {s.acceptsExchange ? (
                    <form
                      onSubmit={handleSubmitExchange}
                      className="space-y-2.5 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                    >
                      <p className="flex items-center gap-1.5 font-semibold text-[#F4F5F7]">
                        <Repeat className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                        Propor Permuta
                      </p>
                      {userTradeIns.length > 0 ? (
                        <Select
                          label="Usar veículo de troca salvo"
                          value={selectedTradeInId}
                          onChange={(e) => setSelectedTradeInId(e.target.value)}
                          data-testid="exchange-tradein-select"
                          options={[
                            { value: "", label: "Selecionar manualmente" },
                            ...userTradeIns.map((t) => ({
                              value: t.id,
                              label: `${t.title} (${t.modelYear})`
                            }))
                          ]}
                        />
                      ) : null}
                      {userVehicles.length > 0 ? (
                        <Select
                          label="Vincular unidade da minha garagem (opcional)"
                          value={exchangeVehicleId}
                          onChange={(e) => setExchangeVehicleId(e.target.value)}
                          data-testid="exchange-vehicle-select"
                          options={[
                            { value: "", label: "Informar apenas resumo textual" },
                            ...userVehicles.map((v) => ({
                              value: v.id,
                              label: `${v.modelYear} · ${v.maskedIdentifier} (${v.originMarketCode})`
                            }))
                          ]}
                        />
                      ) : null}
                      <Input
                        label="Veículo proposto na troca"
                        value={exchangeSummary}
                        onChange={(e) => setExchangeSummary(e.target.value)}
                        placeholder="Ex.: Corolla Cross XRE 2022 + volta"
                        data-testid="exchange-summary-input"
                        required={!selectedTradeInId}
                      />
                      <Input
                        label={`Volta estimada (${s.currencyCode}, opcional)`}
                        type="number"
                        value={exchangeDiff}
                        onChange={(e) => setExchangeDiff(e.target.value)}
                        data-testid="exchange-diff-input"
                      />
                      <Button
                        type="submit"
                        variant="secondary"
                        size="sm"
                        className="w-full"
                        loading={commBusy === "exchange"}
                        data-testid="exchange-submit-btn"
                      >
                        Enviar proposta de permuta
                      </Button>
                      {exchangeBanner ? (
                        <p
                          data-testid="exchange-success-banner"
                          className="text-[11px] text-emerald-300"
                        >
                          {exchangeBanner}
                        </p>
                      ) : null}
                    </form>
                  ) : null}

                  <div
                    data-testid="financing-simulator-card"
                    className="space-y-2.5 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                  >
                    <p className="flex items-center gap-1.5 font-semibold text-[#F4F5F7]">
                      <Calculator className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                      {tCad("financingTitle")}
                    </p>
                    <p className="text-[11px] text-[#969DA6]">{tCad("financingDisclaimer")}</p>
                    <form onSubmit={handleSimulateFinancing} className="space-y-2">
                      <Input
                        label={`Entrada (${s.currencyCode})`}
                        value={downPaymentMajor}
                        onChange={(e) => setDownPaymentMajor(e.target.value)}
                        data-testid="financing-downpayment-input"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          label="Parcelas (meses)"
                          type="number"
                          min="6"
                          max="84"
                          value={simMonths}
                          onChange={(e) => setSimMonths(e.target.value)}
                          data-testid="financing-months-input"
                        />
                        <Input
                          label="Juros a.m. (%)"
                          type="number"
                          step="0.01"
                          min="0"
                          max="10"
                          value={simRatePct}
                          onChange={(e) => setSimRatePct(e.target.value)}
                          data-testid="financing-rate-input"
                        />
                      </div>
                      <Button
                        type="submit"
                        variant="secondary"
                        size="sm"
                        className="w-full"
                        loading={busyFinancing}
                        data-testid="financing-submit-btn"
                      >
                        Simular parcelas
                      </Button>
                    </form>
                    {financingResult ? (
                      <div
                        data-testid="financing-result-box"
                        className="space-y-1 rounded border border-[#FF6B00]/40 bg-[#121416] p-2.5 text-[11px] tabular-nums"
                      >
                        <div className="flex justify-between">
                          <span className="text-[#969DA6]">Valor financiado</span>
                          <strong>
                            {formatMinorCurrency(
                              financingResult.financedAmountMinor,
                              financingResult.currencyCode,
                              locale
                            )}
                          </strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#969DA6]">
                            {financingResult.months}x estimadas
                          </span>
                          <strong className="text-[#FF9140]">
                            {formatMinorCurrency(
                              financingResult.monthlyPaymentMinor,
                              financingResult.currencyCode,
                              locale
                            )}
                          </strong>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {otherStoreListings.length > 0 ? (
        <section className="space-y-3 border-t border-[#363B42] pt-6" data-testid="other-store-listings">
          <div className="flex items-center gap-2">
            <Store className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
            <h2 className="text-lg font-bold text-[#F4F5F7]">
              Outros veículos disponíveis nesta loja
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {otherStoreListings.map((item) => (
              <Link
                key={item.id}
                href={item.publicPath ?? `/marketplace/${encodeURIComponent(item.id)}`}
                className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-4 transition hover:border-[#FF9140]"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-[#F4F5F7]">{item.title}</p>
                  {item.publicId ? <Badge variant="default">{item.publicId}</Badge> : null}
                </div>
                <p className="mt-1 text-sm font-bold text-[#FF9140] tabular-nums">
                  {formatMinorCurrency(item.amountMinor, item.currencyCode, locale)}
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
