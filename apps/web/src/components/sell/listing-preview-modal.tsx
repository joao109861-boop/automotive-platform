"use client";

import Image from "next/image";
import {
  AlertTriangle,
  Calculator,
  Calendar,
  Clock,
  Eye,
  Gauge,
  Handshake,
  MapPin,
  Maximize2,
  Palette,
  Repeat,
  ShieldCheck,
  Store,
  UserCheck
} from "lucide-react";
import { useEffect, useState } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import type { CatalogConfigurationDetail } from "@/components/catalog/catalog-explorer";
import { DamagePhotoOverlay } from "@/components/marketplace/damage-photo-overlay";
import type { MarketplaceTcoResult } from "@/components/marketplace/listing-detail";
import { SellerIdentityBadges } from "@/components/marketplace/seller-identity-badges";
import { TireConditionDisplay } from "@/components/marketplace/tire-condition-display";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import {
  getDamageRepairBadgeLabel,
  getDamageTypeLabel,
  type DamageMarkerPoint
} from "@/lib/damage-types";
import { formatMileageKm, formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { PhotoLightbox, type LightboxPhotoItem } from "@/components/ui/photo-lightbox";

export interface PreviewMediaVersion {
  id: string;
  versionKind: string;
  isVirtualEnvironment?: boolean;
  plateAnonymized?: boolean;
  captureStepCode?: string | null;
  damageType?: string | null;
  damageNotes?: string | null;
  damageMarkers?: readonly DamageMarkerPoint[];
  damageRepaired?: boolean;
  damagePhotoStage?: string | null;
  damageGroupId?: string | null;
}

export interface ListingPreviewModalProps {
  open: boolean;
  onClose: () => void;
  locale: SupportedLocale;
  title: string;
  amountMinor: number | null;
  currencyCode: "BRL" | "PYG" | "USD";
  countryCode: "BR" | "PY";
  city: string;
  regionLabel: string;
  description: string;
  acceptsExchange: boolean;
  sellerType: "private_seller" | "independent_pro" | "dealer" | null;
  sellerDisplayName?: string | null;
  sellerLogoUrl?: string | null;
  physicalStoreVerified?: boolean;
  identityVerified?: boolean;
  branchName?: string | null;
  stockCode?: string | null;
  responsibleSeller?: { displayName: string; jobTitle: string } | null;
  vehicle: PhysicalVehicleItem | null;
  configurationId?: string | null;
  conditionSummary?: string;
  noDamagesDeclared?: boolean;
  frontTiresCondition?: string | null;
  rearTiresCondition?: string | null;
  approvedMediaVersions: readonly PreviewMediaVersion[];
  expiresAt?: string;
  interiorColor?: string;
  reportSponsorshipEnabled?: boolean;
  onConfirmPublish?: () => void;
  publishing?: boolean;
  publishDisabled?: boolean;
}

export function ListingPreviewModal({
  open,
  onClose,
  locale,
  title,
  amountMinor,
  currencyCode,
  countryCode,
  city,
  regionLabel,
  description,
  acceptsExchange,
  sellerType,
  sellerDisplayName,
  sellerLogoUrl,
  physicalStoreVerified = false,
  identityVerified = false,
  branchName,
  stockCode,
  responsibleSeller,
  vehicle,
  configurationId,
  conditionSummary,
  noDamagesDeclared = false,
  frontTiresCondition = null,
  rearTiresCondition = null,
  approvedMediaVersions,
  expiresAt,
  interiorColor,
  reportSponsorshipEnabled = false,
  onConfirmPublish,
  publishing = false,
  publishDisabled = false
}: ListingPreviewModalProps) {
  const [activeTab, setActiveTab] = useState<"card" | "page">("page");
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [prevOpen, setPrevOpen] = useState(open);
  const [catalogDetail, setCatalogDetail] = useState<CatalogConfigurationDetail | null>(null);
  const [tco, setTco] = useState<MarketplaceTcoResult | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setActiveTab("page");
      setLightboxIndex(null);
    }
  }

  const isEs = locale === "es-PY";
  const resolvedSellerType = sellerType ?? "private_seller";
  const resolvedConfigId = configurationId ?? vehicle?.configurationId ?? null;

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    async function loadPreviewData() {
      setLoadingDetails(true);
      let consumptionKmlX10: number | null = null;
      try {
        if (resolvedConfigId) {
          const cfgRes = await fetch(
            `/api/catalog/configurations/${encodeURIComponent(resolvedConfigId)}`,
            { cache: "no-store" }
          );
          if (cfgRes.ok) {
            const cfgData = (await cfgRes.json()) as CatalogConfigurationDetail;
            if (!cancelled) {
              setCatalogDetail(cfgData);
            }
            consumptionKmlX10 = cfgData.urbanConsumptionKmlX10 ?? null;
          } else if (!cancelled) {
            setCatalogDetail(null);
          }
        } else if (!cancelled) {
          setCatalogDetail(null);
        }

        if (amountMinor && amountMinor > 0) {
          const tcoRes = await fetch("/api/marketplace/tco", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              amountMinor,
              currencyCode,
              monthlyKm: 1500,
              horizonMonths: 36,
              consumptionKmlX10,
              annualInsuranceMinor: null
            })
          });
          if (tcoRes.ok) {
            const tcoData = (await tcoRes.json()) as MarketplaceTcoResult;
            if (!cancelled) setTco(tcoData);
          } else if (!cancelled) {
            setTco(null);
          }
        } else if (!cancelled) {
          setTco(null);
        }
      } catch {
        if (!cancelled) {
          setTco(null);
        }
      } finally {
        if (!cancelled) setLoadingDetails(false);
      }
    }

    void loadPreviewData();
    return () => {
      cancelled = true;
    };
  }, [open, resolvedConfigId, amountMinor, currencyCode]);

  const regularMedia = approvedMediaVersions.filter((m) => m.captureStepCode !== "damages");
  const damageMedia = approvedMediaVersions.filter((m) => m.captureStepCode === "damages");
  const gallerySource = regularMedia.length > 0 ? regularMedia : damageMedia;
  const orderedMedia = [...gallerySource].sort(
    (a, b) => Number(Boolean(b.isVirtualEnvironment)) - Number(Boolean(a.isVirtualEnvironment))
  );
  const coverMedia = orderedMedia[0] ?? null;

  const previewLightboxItems: LightboxPhotoItem[] = [
    ...orderedMedia.map((m, idx) => ({
      id: m.id,
      url: `/api/autostudio/media/${encodeURIComponent(m.id)}`,
      alt: title,
      title: `${title} · Foto ${idx + 1}`,
      badgeLabel: m.isVirtualEnvironment ? "Ambiente virtual" : "Foto anonimizada",
      badgeVariant: (m.isVirtualEnvironment ? "accent" : "default") as "accent" | "default"
    })),
    ...(regularMedia.length > 0
      ? damageMedia.map((dm) => ({
          id: dm.id,
          url: `/api/autostudio/media/${encodeURIComponent(dm.id)}`,
          alt: `Avaria: ${getDamageTypeLabel(dm.damageType, isEs)}`,
          title: title,
          badgeLabel: `Avaria: ${getDamageTypeLabel(dm.damageType, isEs)}`,
          badgeVariant: "warning" as const,
          subtitle: dm.damageNotes ?? null,
          damageMarkers: dm.damageMarkers ?? []
        }))
      : [])
  ];

  const formattedPrice =
    amountMinor && amountMinor > 0
      ? formatMinorCurrency(amountMinor, currencyCode, locale)
      : "Preço sob consulta";

  const locationNotice =
    resolvedSellerType === "private_seller"
      ? "Vendedor particular: exibindo cidade/região aproximada (endereço privado protegido)."
      : "Perfil comercial: região/cidade informada para atendimento.";

  const expiresLabel = expiresAt
    ? new Date(expiresAt).toLocaleString(isEs ? "es-PY" : "pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      })
    : null;

  const specs = catalogDetail?.specifications ?? [];
  const isVinPending = Boolean(
    vehicle && (vehicle.hasIdentifier === false || vehicle.validationStatus === "pending")
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Pré-visualização do Anúncio"
      description="Revise exatamente como os compradores verão seu anúncio antes de publicá-lo no Marketplace."
      maxWidthClass="max-w-6xl max-h-[92vh] overflow-y-auto"
    >
      <div className="space-y-5" data-testid="listing-preview-modal">
        {/* Faixa de aviso + Abas */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#FF6B00]/40 bg-[#FF6B00]/10 px-3.5 py-2.5 text-xs">
          <span className="flex items-center gap-2 font-medium text-[#FF9140]">
            <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
            Pré-visualização completa — exatamente como os compradores verão na página do anúncio
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("page")}
              data-testid="sell-preview-tab-page"
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "page"
                  ? "border-[#FF6B00] bg-[#FF6B00] text-[#121416]"
                  : "border-[#363B42] bg-[#282C31] text-[#969DA6] hover:text-[#F4F5F7]"
              }`}
            >
              Página do Anúncio
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("card")}
              data-testid="sell-preview-tab-card"
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === "card"
                  ? "border-[#FF6B00] bg-[#FF6B00] text-[#121416]"
                  : "border-[#363B42] bg-[#282C31] text-[#969DA6] hover:text-[#F4F5F7]"
              }`}
            >
              Card na Vitrine
            </button>
          </div>
        </div>

        {activeTab === "card" ? (
          <div className="mx-auto max-w-sm" data-testid="sell-preview-card-view">
            <Card className="flex min-w-0 flex-col overflow-hidden">
              <div className="relative aspect-[16/10] w-full bg-[#121416]">
                {coverMedia ? (
                  <>
                    <Image
                      src={`/api/autostudio/media/${encodeURIComponent(coverMedia.id)}`}
                      alt={title}
                      fill
                      unoptimized
                      onClick={() => setLightboxIndex(0)}
                      className="cursor-zoom-in object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setLightboxIndex(0)}
                      aria-label="Ver foto em tamanho real"
                      title="Ver em tamanho real"
                      data-testid="preview-card-expand-photo-btn"
                      className="absolute right-2.5 top-2.5 inline-flex min-h-8 min-w-8 items-center justify-center rounded-md border border-white/15 bg-black/70 text-[#F4F5F7] transition hover:border-[#FF9140] hover:text-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
                    >
                      <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </>
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-[#969DA6]">
                    Sem foto pública ainda
                  </div>
                )}
                <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
                  {coverMedia?.isVirtualEnvironment ? (
                    <Badge variant="accent">Ambiente virtual</Badge>
                  ) : null}
                  {acceptsExchange ? <Badge variant="ok">Aceita troca</Badge> : null}
                </div>
              </div>

              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <CardTitle className="line-clamp-1 text-base">{title}</CardTitle>
                    <CardDescription>
                      {vehicle?.configurationSummary ?? "Unidade física"} ·{" "}
                      {vehicle?.modelYear ?? ""}
                    </CardDescription>
                  </div>
                  <Badge variant="default">{countryCode}</Badge>
                </div>
              </CardHeader>

              <CardContent className="space-y-3 text-xs">
                <SellerIdentityBadges
                  sellerProfileType={resolvedSellerType}
                  displayName={sellerDisplayName}
                  logoUrl={sellerLogoUrl}
                  physicalStoreVerified={physicalStoreVerified}
                  identityVerified={identityVerified}
                  branchName={branchName}
                  stockCode={stockCode}
                  responsibleSeller={responsibleSeller}
                  compact
                />
                {reportSponsorshipEnabled ? (
                  <Badge variant="ok" data-testid="preview-report-sponsored-badge">
                    <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                    {isEs
                      ? "Informe Liberado por el Vendedor"
                      : "Relatório Liberado pelo Vendedor"}
                  </Badge>
                ) : null}
                <p className="text-lg font-bold text-[#FF9140] tabular-nums">{formattedPrice}</p>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[#969DA6] tabular-nums">
                  {vehicle ? (
                    <>
                      <span>
                        {vehicle.manufactureYear}/{vehicle.modelYear}
                      </span>
                      {vehicle.currentOdometerKm !== null ? (
                        <span>{formatMileageKm(vehicle.currentOdometerKm, locale)}</span>
                      ) : null}
                      {vehicle.exteriorColor ? <span>{vehicle.exteriorColor}</span> : null}
                    </>
                  ) : null}
                </div>
                <p className="flex items-center gap-1.5 text-[#969DA6]">
                  <MapPin className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                  {city || "Cidade"} ({regionLabel || "Região aproximada"})
                  {resolvedSellerType === "private_seller" ? " · aprox." : ""}
                </p>
                <p className="flex items-center gap-1.5 text-[#969DA6]">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  ID mascarado:{" "}
                  {isVinPending ? "VIN pendente" : (vehicle?.maskedIdentifier ?? "—")}
                </p>
              </CardContent>
            </Card>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3" data-testid="sell-preview-page-view">
            {/* Coluna principal (2/3) — espelha ListingDetailView */}
            <div className="min-w-0 space-y-6 lg:col-span-2">
              <Card className="min-w-0 overflow-hidden">
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-2">
                      <SellerIdentityBadges
                        sellerProfileType={resolvedSellerType}
                        displayName={sellerDisplayName}
                        logoUrl={sellerLogoUrl}
                        physicalStoreVerified={physicalStoreVerified}
                        identityVerified={identityVerified}
                        branchName={branchName}
                        stockCode={stockCode}
                        responsibleSeller={responsibleSeller}
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant="default">
                          Mercado origem: {vehicle?.originMarketCode ?? countryCode}
                        </Badge>
                        {reportSponsorshipEnabled ? (
                          <Badge variant="ok" data-testid="preview-report-sponsored-badge">
                            <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                            {isEs
                              ? "Informe Liberado por el Vendedor"
                              : "Relatório Liberado pelo Vendedor"}
                          </Badge>
                        ) : null}
                        {acceptsExchange ? (
                          <Badge variant="ok">
                            <Repeat className="h-3 w-3" aria-hidden="true" />
                            Aceita permuta
                          </Badge>
                        ) : null}
                      </div>
                      <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">{title}</h1>
                      <p className="whitespace-pre-wrap text-sm text-[#969DA6]">
                        {description || "Sem descrição preenchida."}
                      </p>
                    </div>
                    <p className="text-2xl font-extrabold text-[#FF9140] tabular-nums">
                      {formattedPrice}
                    </p>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {orderedMedia.length === 0 ? (
                    <div className="flex h-44 items-center justify-center rounded-lg border border-[#363B42] bg-[#121416] text-xs text-[#969DA6]">
                      Sem foto pública disponível
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {orderedMedia.map((m, idx) => (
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
                              src={`/api/autostudio/media/${encodeURIComponent(m.id)}`}
                              alt={`${title} · Foto ${idx + 1}`}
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
                              data-testid={
                                idx === 0
                                  ? "preview-page-expand-photo-btn"
                                  : `preview-page-expand-photo-${m.id}`
                              }
                              className="absolute right-2 top-2 inline-flex min-h-8 min-w-8 items-center justify-center rounded-md border border-white/15 bg-black/70 text-[#F4F5F7] transition hover:border-[#FF9140] hover:text-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
                            >
                              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {damageMedia.length > 0 ? (
                    <section
                      className="space-y-3 rounded-lg border border-amber-500/40 bg-[#1C1F23] p-4"
                      data-testid="sell-preview-damages-section"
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
                            regularMedia.length > 0 ? orderedMedia.length + dmgIdx : dmgIdx;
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
                                src={`/api/autostudio/media/${encodeURIComponent(m.id)}`}
                                alt={`Avaria: ${getDamageTypeLabel(m.damageType, isEs)}`}
                                markers={m.damageMarkers ?? []}
                                onExpand={() => setLightboxIndex(targetIdx)}
                              />
                              {m.damageNotes ? (
                                <p className="text-xs text-amber-200">{m.damageNotes}</p>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  ) : noDamagesDeclared ? (
                    <section
                      className="flex items-center gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-950/20 p-3.5 text-xs text-emerald-200"
                      data-testid="sell-preview-no-damages-notice"
                    >
                      <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                      <span>
                        <strong>Vendedor informa ausência de problemas a serem mostrados.</strong>
                      </span>
                    </section>
                  ) : null}

                  <TireConditionDisplay
                    frontTiresCondition={frontTiresCondition}
                    rearTiresCondition={rearTiresCondition}
                    isEs={isEs}
                  />

                  <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#363B42] bg-[#1C1F23] p-4 text-xs sm:grid-cols-2">
                    <p className="flex items-center gap-1.5 text-[#F4F5F7]">
                      <MapPin className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                      {city || "Cidade"} ({regionLabel || "Região aproximada"})
                    </p>
                    <p className="flex items-center gap-1.5 text-[#F4F5F7]">
                      <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                      Identificador mascarado:{" "}
                      {isVinPending ? (
                        <Badge variant="warning">VIN pendente</Badge>
                      ) : (
                        <strong>{vehicle?.maskedIdentifier ?? "—"}</strong>
                      )}
                    </p>
                    <p className="text-[#969DA6] sm:col-span-2">{locationNotice}</p>
                    {vehicle ? (
                      <div className="grid grid-cols-2 gap-2 sm:col-span-2 sm:grid-cols-4">
                        <div className="rounded border border-[#363B42] bg-[#121416] p-2">
                          <span className="flex items-center gap-1 text-[11px] text-[#969DA6]">
                            <Calendar className="h-3 w-3" aria-hidden="true" />
                            Ano
                          </span>
                          <strong className="text-[#F4F5F7]">
                            {vehicle.manufactureYear}/{vehicle.modelYear}
                          </strong>
                        </div>
                        <div className="rounded border border-[#363B42] bg-[#121416] p-2">
                          <span className="flex items-center gap-1 text-[11px] text-[#969DA6]">
                            <Gauge className="h-3 w-3" aria-hidden="true" />
                            Hodômetro
                          </span>
                          <strong className="text-[#F4F5F7] tabular-nums">
                            {vehicle.currentOdometerKm !== null
                              ? formatMileageKm(vehicle.currentOdometerKm, locale)
                              : "—"}
                          </strong>
                        </div>
                        <div className="rounded border border-[#363B42] bg-[#121416] p-2">
                          <span className="flex items-center gap-1 text-[11px] text-[#969DA6]">
                            <Palette className="h-3 w-3" aria-hidden="true" />
                            Cor
                          </span>
                          <strong className="text-[#F4F5F7]">{vehicle.exteriorColor || "—"}</strong>
                        </div>
                        {interiorColor ? (
                          <div className="rounded border border-[#363B42] bg-[#121416] p-2">
                            <span className="flex items-center gap-1 text-[11px] text-[#969DA6]">
                              <Palette className="h-3 w-3" aria-hidden="true" />
                              Interior
                            </span>
                            <strong className="text-[#F4F5F7]">{interiorColor}</strong>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                    <p className="text-[#969DA6] sm:col-span-2">
                      Direção: {vehicle?.steeringPosition ?? "LHD"} (
                      {vehicle?.steeringConversionStatus ?? "original"}) ·{" "}
                      {conditionSummary ?? "Condição geral informada pelo anunciante no AutoStudio."}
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
                  {loadingDetails && specs.length === 0 ? (
                    <p className="text-xs text-[#969DA6]">Carregando ficha técnica...</p>
                  ) : specs.length === 0 ? (
                    <p className="text-xs text-[#969DA6]">
                      Unidade sem configuração técnica do catálogo vinculada (dados não inventados).
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {specs.map((sp) => (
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

            {/* Coluna lateral (1/3) — TCO + Mesa de Negócios (prévia) */}
            <div className="min-w-0 space-y-6">
              <Card className="min-w-0 overflow-hidden" data-testid="preview-tco-card">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Calculator className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                    Calculadora TCO (Sem Duplicidade)
                  </CardTitle>
                  <CardDescription>
                    {tco?.disclaimer ??
                      "Estimativa de custo total de propriedade (36 meses, 1.500 km/mês)."}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  {loadingDetails && !tco ? (
                    <p className="text-[#969DA6]">Calculando estimativa TCO...</p>
                  ) : tco ? (
                    <div className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3 tabular-nums">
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
                        <strong className="text-[#FF9140]">
                          {formatMinorCurrency(
                            tco.totalOwnershipCostMinor,
                            tco.currencyCode,
                            locale
                          )}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#969DA6]">Média mensal</span>
                        <strong className="text-[#F4F5F7]">
                          {formatMinorCurrency(tco.monthlyAverageMinor, tco.currencyCode, locale)}
                        </strong>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[#969DA6]">
                      Informe um preço válido para exibir a estimativa de TCO.
                    </p>
                  )}
                </CardContent>
              </Card>

              <Card className="min-w-0 overflow-hidden">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Handshake className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                    Mesa de Negócios, Permuta & Contato
                  </CardTitle>
                  <CardDescription>
                    Prévia das ações que ficarão disponíveis aos compradores após a publicação.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <SellerIdentityBadges
                    sellerProfileType={resolvedSellerType}
                    displayName={sellerDisplayName}
                    logoUrl={sellerLogoUrl}
                    physicalStoreVerified={physicalStoreVerified}
                    identityVerified={identityVerified}
                    branchName={branchName}
                    stockCode={stockCode}
                    responsibleSeller={responsibleSeller}
                    compact
                  />

                  {resolvedSellerType === "dealer" ? (
                    <div className="flex items-center justify-center rounded-lg border border-[#454C55] px-3 py-2 text-xs font-medium text-[#FF9140]">
                      <Store className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Ver vitrine da loja / concessionária (pós-publicação)
                    </div>
                  ) : resolvedSellerType === "independent_pro" ? (
                    <div className="flex items-center justify-center rounded-lg border border-[#454C55] px-3 py-2 text-xs font-medium text-[#FF9140]">
                      Ver perfil do vendedor PRO (pós-publicação)
                    </div>
                  ) : null}

                  <div className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3 text-[#969DA6]">
                    <p className="font-semibold text-[#F4F5F7]">Ações ativas no anúncio:</p>
                    <ul className="list-disc space-y-1 pl-4 text-[11px]">
                      <li>
                        Contato externo via WhatsApp
                        {responsibleSeller ? (
                          <>
                            {" "}
                            (direcionado para{" "}
                            <strong className="text-[#F4F5F7]">
                              {responsibleSeller.displayName}
                            </strong>
                            )
                          </>
                        ) : null}
                      </li>
                      <li>Proposta Formal (Oferta Simples — limiar privado protegido)</li>
                      {acceptsExchange ? <li>Proposta de Permuta / Troca</li> : null}
                      <li>Simulador Matemático de Financiamento</li>
                    </ul>
                    {responsibleSeller ? (
                      <p className="flex items-center gap-1.5 pt-1 text-[11px] text-emerald-300">
                        <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        Responsável: <strong>{responsibleSeller.displayName}</strong> (
                        {responsibleSeller.jobTitle})
                      </p>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        )}

        {/* Rodapé com aviso de 48h, Voltar e editar e Confirmar e publicar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#363B42] pt-3">
          <p className="flex items-center gap-1.5 text-[11px] text-amber-200">
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Rascunhos não publicados expiram automaticamente em 48 horas (2 dias) da criação
            {expiresLabel ? ` (expira em ${expiresLabel})` : ""}.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={publishing}
              onClick={onClose}
              data-testid="sell-preview-close-btn"
            >
              Voltar e editar
            </Button>
            {onConfirmPublish ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={publishDisabled}
                loading={publishing}
                onClick={onConfirmPublish}
                data-testid="sell-publish-btn"
              >
                Confirmar e publicar anúncio
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      <PhotoLightbox
        items={previewLightboxItems}
        activeIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
      />
    </Dialog>
  );
}
