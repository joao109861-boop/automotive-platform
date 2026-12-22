"use client";

import Image from "next/image";
import {
  AlertTriangle,
  Calendar,
  Clock,
  Gauge,
  MapPin,
  Maximize2,
  Palette,
  Repeat,
  ShieldCheck,
  Store,
  User
} from "lucide-react";
import { useState } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import { getDamageTypeLabel } from "@/lib/damage-types";
import { formatMileageKm, formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { PhotoLightbox, type LightboxPhotoItem } from "@/components/ui/photo-lightbox";

export interface PreviewMediaVersion {
  id: string;
  versionKind: string;
  isVirtualEnvironment?: boolean;
  captureStepCode?: string | null;
  damageType?: string | null;
  damageNotes?: string | null;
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
  vehicle: PhysicalVehicleItem | null;
  approvedMediaVersions: readonly PreviewMediaVersion[];
  expiresAt?: string;
  interiorColor?: string;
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
  vehicle,
  approvedMediaVersions,
  expiresAt,
  interiorColor
}: ListingPreviewModalProps) {
  const [activeTab, setActiveTab] = useState<"card" | "page">("card");
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const isEs = locale === "es-PY";
  const regularMedia = approvedMediaVersions.filter((m) => m.captureStepCode !== "damages");
  const damageMedia = approvedMediaVersions.filter((m) => m.captureStepCode === "damages");
  const gallerySource = regularMedia.length > 0 ? regularMedia : damageMedia;
  const orderedMedia = [...gallerySource].sort(
    (a, b) => Number(Boolean(b.isVirtualEnvironment)) - Number(Boolean(a.isVirtualEnvironment))
  );
  const coverMedia = orderedMedia[selectedImageIdx] ?? orderedMedia[0] ?? null;
  const activeCoverIdx = coverMedia
    ? Math.max(0, orderedMedia.findIndex((m) => m.id === coverMedia.id))
    : 0;
  const previewLightboxItems: LightboxPhotoItem[] = [
    ...orderedMedia.map((m, idx) => ({
      id: m.id,
      url: `/api/autostudio/media/${encodeURIComponent(m.id)}`,
      alt: title,
      title: `${title} · Foto ${idx + 1}`,
      badgeLabel: m.isVirtualEnvironment ? "Ambiente virtual" : "Original anonimizada",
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
          subtitle: dm.damageNotes ?? null
        }))
      : [])
  ];

  const formattedPrice =
    amountMinor && amountMinor > 0
      ? formatMinorCurrency(amountMinor, currencyCode, locale)
      : "Preço sob consulta";

  const sellerBadgeLabel =
    sellerType === "dealer"
      ? "Loja Física / Concessionária"
      : sellerType === "independent_pro"
        ? "Independente PRO"
        : "Vendedor Particular";

  const expiresLabel = expiresAt
    ? new Date(expiresAt).toLocaleString(locale === "es-PY" ? "es-PY" : "pt-BR", {
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit"
      })
    : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Pré-visualização do Anúncio"
      description="Veja exatamente como os compradores visualizarão seu veículo antes da publicação."
      maxWidthClass="max-w-4xl max-h-[90vh] overflow-y-auto"
    >
      <div className="space-y-5">
        {/* Abas Card / Página completa */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#363B42] pb-3">
          <button
            type="button"
            onClick={() => setActiveTab("card")}
            data-testid="sell-preview-tab-card"
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "card"
                ? "border-[#FF6B00] bg-[#FF6B00]/15 text-[#FF9140]"
                : "border-[#363B42] bg-[#282C31] text-[#969DA6] hover:text-[#F4F5F7]"
            }`}
          >
            Card na Vitrine
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("page")}
            data-testid="sell-preview-tab-page"
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "page"
                ? "border-[#FF6B00] bg-[#FF6B00]/15 text-[#FF9140]"
                : "border-[#363B42] bg-[#282C31] text-[#969DA6] hover:text-[#F4F5F7]"
            }`}
          >
            Página do Anúncio
          </button>
        </div>

        {activeTab === "card" ? (
          <div className="mx-auto max-w-sm" data-testid="sell-preview-card-view">
            <div className="overflow-hidden rounded-xl border border-[#363B42] bg-[#282C31] shadow-lg">
              <div className="relative aspect-[16/10] w-full bg-[#121416]">
                {coverMedia ? (
                  <>
                    <Image
                      src={`/api/autostudio/media/${encodeURIComponent(coverMedia.id)}`}
                      alt={title}
                      fill
                      unoptimized
                      onClick={() => setLightboxIndex(activeCoverIdx)}
                      className="cursor-zoom-in object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setLightboxIndex(activeCoverIdx)}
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
                    Sem foto aprovada ainda
                  </div>
                )}
                <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                  <Badge variant="accent">{sellerBadgeLabel}</Badge>
                  {acceptsExchange ? <Badge variant="ok">Aceita troca</Badge> : null}
                </div>
              </div>
              <div className="space-y-2.5 p-4">
                <div>
                  <h3 className="line-clamp-1 text-base font-bold text-[#F4F5F7]">{title}</h3>
                  <p className="mt-0.5 text-lg font-extrabold text-[#FF9140] tabular-nums">
                    {formattedPrice}
                  </p>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#969DA6] tabular-nums">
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
                <p className="flex items-center gap-1.5 text-xs text-[#969DA6]">
                  <MapPin className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                  {city || "Cidade"} · {regionLabel || "Região aproximada"} ({countryCode})
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-5" data-testid="sell-preview-page-view">
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <div className="space-y-3 lg:col-span-2">
                <div className="relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-[#363B42] bg-[#121416]">
                  {coverMedia ? (
                    <>
                      <Image
                        src={`/api/autostudio/media/${encodeURIComponent(coverMedia.id)}`}
                        alt={title}
                        fill
                        unoptimized
                        onClick={() => setLightboxIndex(activeCoverIdx)}
                        className="cursor-zoom-in object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setLightboxIndex(activeCoverIdx)}
                        aria-label="Ver foto em tamanho real"
                        title="Ver em tamanho real"
                        data-testid="preview-page-expand-photo-btn"
                        className="absolute right-3 top-3 inline-flex min-h-8 min-w-8 items-center justify-center rounded-md border border-white/15 bg-black/70 text-[#F4F5F7] transition hover:border-[#FF9140] hover:text-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
                      >
                        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </>
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-[#969DA6]">
                      Sem foto pública aprovada
                    </div>
                  )}
                </div>

                {orderedMedia.length > 1 ? (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {orderedMedia.map((media, idx) => (
                      <button
                        key={media.id}
                        type="button"
                        onClick={() => setSelectedImageIdx(idx)}
                        className={`relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border transition ${
                          idx === selectedImageIdx
                            ? "border-[#FF6B00] ring-2 ring-[#FF6B00]/40"
                            : "border-[#363B42] opacity-80 hover:opacity-100"
                        }`}
                      >
                        <Image
                          src={`/api/autostudio/media/${encodeURIComponent(media.id)}`}
                          alt={`Foto ${idx + 1}`}
                          fill
                          unoptimized
                          className="object-cover"
                        />
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="space-y-4 rounded-xl border border-[#363B42] bg-[#282C31] p-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="accent">
                      {sellerType === "dealer" ? (
                        <Store className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <User className="h-3 w-3" aria-hidden="true" />
                      )}
                      {sellerBadgeLabel}
                    </Badge>
                    {acceptsExchange ? (
                      <Badge variant="ok">
                        <Repeat className="h-3 w-3" aria-hidden="true" />
                        Aceita troca
                      </Badge>
                    ) : null}
                  </div>
                  <h3 className="text-lg font-bold text-[#F4F5F7]">{title}</h3>
                  <p className="text-2xl font-extrabold text-[#FF9140] tabular-nums">
                    {formattedPrice}
                  </p>
                </div>

                <div className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3 text-xs text-[#969DA6]">
                  <p className="flex items-center gap-1.5 text-[#F4F5F7]">
                    <MapPin className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                    {city || "Cidade"} · {regionLabel || "Região aproximada"} ({countryCode})
                  </p>
                  <p className="flex items-center gap-1.5 text-[11px] text-emerald-300">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Localização aproximada protegida (endereço residencial oculto).
                  </p>
                </div>

                {vehicle ? (
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg border border-[#363B42] bg-[#1C1F23] p-2.5">
                      <span className="flex items-center gap-1 text-[11px] text-[#969DA6]">
                        <Calendar className="h-3 w-3" aria-hidden="true" />
                        Ano
                      </span>
                      <strong className="text-[#F4F5F7]">
                        {vehicle.manufactureYear}/{vehicle.modelYear}
                      </strong>
                    </div>
                    <div className="rounded-lg border border-[#363B42] bg-[#1C1F23] p-2.5">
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
                    <div className="rounded-lg border border-[#363B42] bg-[#1C1F23] p-2.5">
                      <span className="flex items-center gap-1 text-[11px] text-[#969DA6]">
                        <Palette className="h-3 w-3" aria-hidden="true" />
                        Cor
                      </span>
                      <strong className="text-[#F4F5F7]">{vehicle.exteriorColor || "—"}</strong>
                    </div>
                    {interiorColor ? (
                      <div className="rounded-lg border border-[#363B42] bg-[#1C1F23] p-2.5">
                        <span className="flex items-center gap-1 text-[11px] text-[#969DA6]">
                          <Palette className="h-3 w-3" aria-hidden="true" />
                          Interior
                        </span>
                        <strong className="text-[#F4F5F7]">{interiorColor}</strong>
                      </div>
                    ) : null}
                    <div className="rounded-lg border border-[#363B42] bg-[#1C1F23] p-2.5">
                      <span className="text-[11px] text-[#969DA6]">Identificador</span>
                      <div className="mt-0.5">
                        {vehicle.hasIdentifier === false ||
                        vehicle.validationStatus === "pending" ? (
                          <Badge variant="warning">VIN pendente</Badge>
                        ) : (
                          <strong className="font-mono text-[#F4F5F7]">
                            {vehicle.maskedIdentifier}
                          </strong>
                        )}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="rounded-xl border border-[#363B42] bg-[#282C31] p-4">
              <p className="text-xs font-semibold text-[#F4F5F7]">Descrição comercial</p>
              <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-[#969DA6]">
                {description || "Sem descrição preenchida."}
              </p>
            </div>

            {damageMedia.length > 0 ? (
              <div
                className="space-y-3 rounded-xl border border-amber-500/40 bg-[#282C31] p-4"
                data-testid="sell-preview-damages-section"
              >
                <div className="space-y-1">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Transparência: Avarias e Detalhes Reais
                  </p>
                  <p className="text-[11px] text-[#969DA6]">
                    Registros fotográficos informados pelo vendedor para avaliação transparente.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {damageMedia.map((dm, dmgIdx) => {
                    const targetIdx =
                      regularMedia.length > 0 ? orderedMedia.length + dmgIdx : dmgIdx;
                    return (
                    <div
                      key={dm.id}
                      className="space-y-2 rounded-lg border border-amber-500/30 bg-[#1C1F23] p-2.5"
                    >
                      <Badge variant="warning">
                        Avaria: {getDamageTypeLabel(dm.damageType, isEs)}
                      </Badge>
                      <div className="relative aspect-[16/10] w-full overflow-hidden rounded bg-[#121416]">
                        <Image
                          src={`/api/autostudio/media/${encodeURIComponent(dm.id)}`}
                          alt={`Avaria: ${getDamageTypeLabel(dm.damageType, isEs)}`}
                          fill
                          unoptimized
                          onClick={() => setLightboxIndex(targetIdx)}
                          className="cursor-zoom-in object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => setLightboxIndex(targetIdx)}
                          aria-label="Ver foto em tamanho real"
                          title="Ver em tamanho real"
                          className="absolute right-2 top-2 inline-flex min-h-8 min-w-8 items-center justify-center rounded-md border border-white/15 bg-black/70 text-[#F4F5F7] transition hover:border-[#FF9140] hover:text-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
                        >
                          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      {dm.damageNotes ? (
                        <p className="text-[11px] text-amber-200">{dm.damageNotes}</p>
                      ) : null}
                    </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* Rodapé com aviso de 48h e botão fechar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#363B42] pt-3">
          <p className="flex items-center gap-1.5 text-[11px] text-amber-200">
            <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Rascunhos não publicados expiram automaticamente em 48 horas (2 dias) da criação
            {expiresLabel ? ` (expira em ${expiresLabel})` : ""}.
          </p>
          <Button type="button" variant="secondary" size="sm" onClick={onClose}>
            Fechar preview
          </Button>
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
