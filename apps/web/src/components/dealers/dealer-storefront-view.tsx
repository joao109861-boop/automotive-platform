"use client";

import Link from "next/link";
import { useState } from "react";
import { Clock, MapPin, Phone, Mail, MessageCircle, Star, ShieldCheck } from "lucide-react";
import type { MarketplaceListingSummary } from "@/components/marketplace/marketplace-explorer";
import { DealerBranchesMap } from "@/components/maps/dealer-branches-map";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatMinorCurrency } from "@/lib/format";

export type OpeningHoursMap = Record<string, string[][]>;

export interface DealerStorefrontPayload {
  organizationId: string;
  slug?: string | null;
  name: string;
  orgType: string;
  countryCode: string;
  stateCode?: string | null;
  city?: string | null;
  verificationStatus: string;
  verifiedBadgeVisible: boolean;
  commercialAddress: string | null;
  tradeDescription?: string | null;
  openingHours?: OpeningHoursMap | null;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  reviewAverage?: number | null;
  reviewCount?: number;
  reviews?: Array<{
    id: string;
    rating: number;
    comment: string;
    reviewerName: string;
    createdAt: string;
  }>;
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
    openingHours?: OpeningHoursMap | null;
    distanceKm?: number | null;
  }>;
  listings: MarketplaceListingSummary[];
}

const WEEKDAY_LABELS: Array<[string, string]> = [
  ["mon", "Seg"],
  ["tue", "Ter"],
  ["wed", "Qua"],
  ["thu", "Qui"],
  ["fri", "Sex"],
  ["sat", "Sáb"],
  ["sun", "Dom"]
];

function resolveMediaUrl(raw?: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith("/api/v1/public/organizations/")) {
    return raw.replace("/api/v1/public/organizations/", "/api/public/organizations/");
  }
  return raw;
}

export function DealerStorefrontView({
  store,
  isAuthenticated
}: {
  store: DealerStorefrontPayload;
  isAuthenticated: boolean;
}) {
  const [searchText, setSearchText] = useState("");
  const [selectedMake, setSelectedMake] = useState("");
  const [minYear, setMinYear] = useState("");
  const [maxPrice, setMaxPrice] = useState("");

  const [contacts, setContacts] = useState<{
    commercialWhatsapp: string | null;
    commercialPhone: string | null;
    commercialEmail: string | null;
  } | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);
  const [loadingContacts, setLoadingContacts] = useState(false);

  const logoSrc = resolveMediaUrl(store.logoUrl);
  const bannerSrc = resolveMediaUrl(store.bannerUrl);

  const makes = Array.from(
    new Set(store.listings.map((l) => l.makeName).filter((m): m is string => Boolean(m)))
  ).sort();

  const filteredListings = store.listings.filter((item) => {
    if (searchText.trim()) {
      const q = searchText.trim().toLowerCase();
      const hay = `${item.title} ${item.makeName ?? ""} ${item.modelName ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (selectedMake && (item.makeName ?? "") !== selectedMake) return false;
    if (minYear.trim()) {
      const y = Number(minYear);
      if (Number.isFinite(y) && (item.modelYear ?? 0) < y) return false;
    }
    if (maxPrice.trim()) {
      const p = Number(maxPrice);
      if (Number.isFinite(p) && p > 0 && item.amountMinor > p * 100) return false;
    }
    return true;
  });

  const mapPins = store.branches
    .filter((b) => b.latitude != null && b.longitude != null)
    .map((b) => ({
      id: b.id,
      label: `${b.name} — ${b.city}`,
      latitude: Number(b.latitude),
      longitude: Number(b.longitude),
      verified: Boolean(b.physicalStoreVerified)
    }));

  async function handleRevealContacts(branchId?: string) {
    setLoadingContacts(true);
    setContactError(null);
    try {
      const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : "";
      const res = await fetch(
        `/api/dealers/${encodeURIComponent(store.slug || store.organizationId)}/contacts${qs}`,
        { cache: "no-store" }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setContactError(data?.detail?.message ?? "Faça login para ver os contatos.");
        return;
      }
      setContacts({
        commercialWhatsapp: data.commercialWhatsapp ?? null,
        commercialPhone: data.commercialPhone ?? null,
        commercialEmail: data.commercialEmail ?? null
      });
    } finally {
      setLoadingContacts(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      <section className="overflow-hidden rounded-xl border border-[#363B42] bg-[#1C1F23]">
        {bannerSrc ? (
          <div className="h-44 w-full overflow-hidden bg-[#121416] sm:h-56">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={bannerSrc}
              alt={`Banner de ${store.name}`}
              className="h-full w-full object-cover"
            />
          </div>
        ) : null}

        <div className="p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              {logoSrc ? (
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#363B42] bg-[#121416]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={logoSrc}
                    alt={`Logo de ${store.name}`}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : null}
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="accent">Loja Física ({store.countryCode})</Badge>
                  {store.verifiedBadgeVisible ? (
                    <Badge variant="ok" data-testid="dealer-physical-verified-badge">
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      Possui Loja Física Verificada
                    </Badge>
                  ) : null}
                  {store.reviewCount && store.reviewCount > 0 ? (
                    <Badge variant="default">
                      <Star className="h-3 w-3 text-[#FF9140]" aria-hidden="true" />
                      {store.reviewAverage?.toFixed(1)} ({store.reviewCount})
                    </Badge>
                  ) : null}
                </div>
                <h1 className="text-2xl font-bold text-[#F4F5F7]">{store.name}</h1>
                <p className="text-sm text-[#969DA6]">
                  {[store.commercialAddress, store.city, store.stateCode].filter(Boolean).join(" · ") ||
                    "Endereço comercial não informado."}
                </p>
                {store.tradeDescription ? (
                  <p className="max-w-3xl pt-1 text-sm text-[#D1D5DB]">{store.tradeDescription}</p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-col items-start gap-2 sm:items-end">
              {isAuthenticated ? (
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  loading={loadingContacts}
                  onClick={() => void handleRevealContacts()}
                  data-testid="dealer-reveal-contacts-btn"
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  Ver contatos da loja
                </Button>
              ) : (
                <Link
                  href={`/auth/login?next=${encodeURIComponent(`/lojas/${store.slug || store.organizationId}`)}`}
                  data-testid="dealer-login-for-contacts-link"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#FF6B00] px-3 py-2 text-xs font-semibold text-[#FF9140] hover:bg-[#FF6B00]/10"
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  Entre para ver contatos
                </Link>
              )}
              {contactError ? <p className="text-xs text-rose-400">{contactError}</p> : null}
              {contacts ? (
                <div
                  className="space-y-1 rounded-lg border border-[#363B42] bg-[#121416] p-3 text-xs text-[#F4F5F7]"
                  data-testid="dealer-contacts-panel"
                >
                  {contacts.commercialWhatsapp ? (
                    <p className="flex items-center gap-1.5">
                      <MessageCircle className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      WhatsApp: {contacts.commercialWhatsapp}
                    </p>
                  ) : null}
                  {contacts.commercialPhone ? (
                    <p className="flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                      Telefone: {contacts.commercialPhone}
                    </p>
                  ) : null}
                  {contacts.commercialEmail ? (
                    <p className="flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 text-[#969DA6]" aria-hidden="true" />
                      E-mail: {contacts.commercialEmail}
                    </p>
                  ) : null}
                  {!contacts.commercialWhatsapp &&
                  !contacts.commercialPhone &&
                  !contacts.commercialEmail ? (
                    <p className="text-[#969DA6]">Nenhum contato comercial cadastrado.</p>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {store.openingHours && Object.keys(store.openingHours).length > 0 ? (
            <div className="rounded-lg border border-[#363B42] bg-[#121416] p-3 text-xs">
              <p className="mb-2 flex items-center gap-1.5 font-semibold text-[#F4F5F7]">
                <Clock className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                Horário de funcionamento
              </p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4 lg:grid-cols-7">
                {WEEKDAY_LABELS.map(([key, label]) => {
                  const slots = store.openingHours?.[key];
                  return (
                    <div key={key} className="text-[#969DA6]">
                      <span className="font-semibold text-[#F4F5F7]">{label}:</span>{" "}
                      {slots && slots.length > 0
                        ? slots.map((pair) => pair.join("–")).join(", ")
                        : "Fechado"}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {store.branches.length > 0 ? (
            <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 lg:grid-cols-3">
              {store.branches.map((b) => (
                <div
                  key={b.id}
                  data-testid={`dealer-branch-card-${b.id}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#282C31] px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-1 font-semibold text-[#F4F5F7]">
                      <MapPin className="h-3 w-3 shrink-0 text-[#FF9140]" aria-hidden="true" />
                      {b.name} · {b.city} ({b.countryCode})
                    </p>
                    {b.formattedAddress ? (
                      <p className="truncate text-[11px] text-[#969DA6]">{b.formattedAddress}</p>
                    ) : null}
                    {b.distanceKm != null ? (
                      <p className="text-[11px] text-[#FF9140]">{b.distanceKm.toFixed(1)} km</p>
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
            <div className="pt-2">
              <DealerBranchesMap pins={mapPins} />
            </div>
          ) : null}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-lg font-bold text-[#F4F5F7]">
            Estoque da loja ({filteredListings.length})
          </h2>
          <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:grid-cols-4">
            <Input
              label="Buscar"
              placeholder="Modelo..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              data-testid="dealer-filter-search"
            />
            <div className="flex flex-col gap-1 text-xs">
              <label className="text-[#969DA6]">Marca</label>
              <select
                value={selectedMake}
                onChange={(e) => setSelectedMake(e.target.value)}
                className="h-9 rounded-lg border border-[#363B42] bg-[#1C1F23] px-2.5 text-xs text-[#F4F5F7]"
              >
                <option value="">Todas</option>
                {makes.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <Input
              label="Ano mín."
              type="number"
              placeholder="2018"
              value={minYear}
              onChange={(e) => setMinYear(e.target.value)}
            />
            <Input
              label="Preço máx."
              type="number"
              placeholder="150000"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredListings.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-xs text-[#969DA6]">
                Nenhum veículo encontrado com os filtros atuais.
              </CardContent>
            </Card>
          ) : (
            filteredListings.map((item) => (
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
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-[#F4F5F7]">
          Avaliações ({store.reviewCount ?? 0})
        </h2>
        {!store.reviews || store.reviews.length === 0 ? (
          <Card>
            <CardContent className="p-5 text-xs text-[#969DA6]">
              Ainda não há avaliações publicadas para esta loja.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {store.reviews.map((rev) => (
              <Card key={rev.id}>
                <CardContent className="space-y-1.5 p-4 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#F4F5F7]">{rev.reviewerName}</span>
                    <span className="inline-flex items-center gap-1 text-[#FF9140]">
                      <Star className="h-3 w-3" aria-hidden="true" />
                      {rev.rating}/5
                    </span>
                  </div>
                  <p className="text-[#D1D5DB]">{rev.comment}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
