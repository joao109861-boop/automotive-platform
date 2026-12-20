"use client";

import Link from "next/link";
import { useState } from "react";
import { Mail, MapPin, MessageCircle, Phone, ShieldCheck, Star, Store } from "lucide-react";
import type { MarketplaceListingSummary } from "@/components/marketplace/marketplace-explorer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatMinorCurrency } from "@/lib/format";

export interface ProSellerPayload {
  userId: string;
  slug?: string | null;
  displayName: string;
  countryCode: string;
  regionLabel: string | null;
  specialties: string[];
  tradeDescription?: string | null;
  logoUrl?: string | null;
  bannerUrl?: string | null;
  facadeUrl?: string | null;
  identityVerified?: boolean;
  hasPhysicalStore: boolean;
  reviewAverage?: number | null;
  reviewCount?: number;
  reviews?: Array<{
    id: string;
    rating: number;
    comment: string;
    reviewerName: string;
    createdAt: string;
  }>;
  listings: MarketplaceListingSummary[];
}

function resolveProMediaUrl(raw?: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith("/api/v1/public/profiles/")) {
    return raw.replace("/api/v1/public/profiles/", "/api/public/profiles/");
  }
  return raw;
}

export function ProSellerStorefrontView({
  pro,
  isAuthenticated
}: {
  pro: ProSellerPayload;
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

  const logoSrc = resolveProMediaUrl(pro.logoUrl);
  const bannerSrc = resolveProMediaUrl(pro.bannerUrl);
  const facadeSrc = resolveProMediaUrl(pro.facadeUrl);

  const makes = Array.from(
    new Set(pro.listings.map((l) => l.makeName).filter((m): m is string => Boolean(m)))
  ).sort();

  const filteredListings = pro.listings.filter((item) => {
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

  async function handleRevealContacts() {
    setLoadingContacts(true);
    setContactError(null);
    try {
      const res = await fetch(
        `/api/sellers/${encodeURIComponent(pro.slug || pro.userId)}/contacts`,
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
              alt={`Banner de ${pro.displayName}`}
              className="h-full w-full object-cover"
            />
          </div>
        ) : null}

        <div className="space-y-4 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              {logoSrc ? (
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#363B42] bg-[#121416]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={logoSrc}
                    alt={`Logo de ${pro.displayName}`}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : null}
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="accent" data-testid="pro-virtual-store-badge">
                    <Store className="h-3 w-3" aria-hidden="true" />
                    Loja Virtual ({pro.countryCode})
                  </Badge>
                  {pro.identityVerified ? (
                    <Badge variant="ok" data-testid="pro-identity-verified-badge">
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      Identidade Verificada
                    </Badge>
                  ) : null}
                  {pro.reviewCount && pro.reviewCount > 0 ? (
                    <Badge variant="default">
                      <Star className="h-3 w-3 text-[#FF9140]" aria-hidden="true" />
                      {pro.reviewAverage?.toFixed(1)} ({pro.reviewCount})
                    </Badge>
                  ) : null}
                </div>
                <h1 className="text-2xl font-bold text-[#F4F5F7]">{pro.displayName}</h1>
                <p className="flex items-center gap-1 text-sm text-[#969DA6]">
                  <MapPin className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                  Região de atuação: {pro.regionLabel ?? "Regional (não detalhada)"}
                </p>
                {pro.tradeDescription ? (
                  <p className="max-w-3xl pt-1 text-sm text-[#D1D5DB]">{pro.tradeDescription}</p>
                ) : null}
                {pro.specialties.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {pro.specialties.map((spec) => (
                      <span
                        key={spec}
                        className="rounded border border-[#363B42] bg-[#121416] px-2 py-0.5 text-[11px] text-[#969DA6]"
                      >
                        {spec}
                      </span>
                    ))}
                  </div>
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
                  data-testid="pro-reveal-contacts-btn"
                >
                  <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                  Ver contatos
                </Button>
              ) : (
                <Link
                  href={`/auth/login?next=${encodeURIComponent(`/loja-virtual/${pro.slug || pro.userId}`)}`}
                  data-testid="pro-login-for-contacts-link"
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
                  data-testid="pro-contacts-panel"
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

          {facadeSrc ? (
            <div className="rounded-lg border border-[#363B42] bg-[#121416] p-3">
              <p className="mb-2 text-xs font-semibold text-[#969DA6]">
                Foto de referência / ponto de atendimento (informativa — não substitui o selo Loja Física Verificada)
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={facadeSrc}
                alt={`Fachada de ${pro.displayName}`}
                className="max-h-60 w-auto rounded-lg border border-[#363B42] object-cover"
              />
            </div>
          ) : null}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-lg font-bold text-[#F4F5F7]">
            Estoque da Loja Virtual ({filteredListings.length})
          </h2>
          <div className="grid w-full grid-cols-2 gap-2 sm:w-auto sm:grid-cols-4">
            <Input
              label="Buscar"
              placeholder="Modelo..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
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
                Nenhum anúncio publicado no momento para este profissional.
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
          Avaliações ({pro.reviewCount ?? 0})
        </h2>
        {!pro.reviews || pro.reviews.length === 0 ? (
          <Card>
            <CardContent className="p-5 text-xs text-[#969DA6]">
              Ainda não há avaliações publicadas para este vendedor.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {pro.reviews.map((rev) => (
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
