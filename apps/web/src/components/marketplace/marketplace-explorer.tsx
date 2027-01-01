"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeftRight, Heart, MapPin, Mic, Search, ShieldCheck, Sparkles, Tag } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import { formatMinorCurrency } from "@/lib/format";
import { useCompare } from "@/components/compare-context";
import { useFavorites } from "@/components/favorites-context";
import {
  ShareListingButton,
  WhatsAppContactButton
} from "@/components/marketplace/listing-quick-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { EmptyState } from "@/components/ui/states";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface MarketplaceMatchScore {
  eligible: boolean;
  score: number;
  dataCoveragePct: number;
  positivePoints: string[];
  negativePoints: string[];
  unavailablePoints: string[];
  eliminationReasons: string[];
  disclaimer: string;
}

export interface MarketplaceListingSummary {
  id: string;
  draftId: string;
  vehicleId: string;
  configurationId: string | null;
  slug: string;
  title: string;
  status: string;
  sellerProfileType: string;
  countryCode: string;
  regionLabel: string;
  city: string;
  approximateLocationOnly: boolean;
  acceptsExchange: boolean;
  amountMinor: number;
  currencyCode: "BRL" | "PYG" | "USD";
  makeName: string | null;
  modelName: string | null;
  trimName: string | null;
  modelYear: number;
  originMarketCode: string;
  bodyStyle: string | null;
  fuelType: string | null;
  transmissionType: string | null;
  drivetrain: string | null;
  powerHp: number | null;
  urbanConsumptionKmlX10: number | null;
  odometerKm: number | null;
  maskedIdentifier: string;
  coverImageUrl: string | null;
  coverIsVirtualEnvironment: boolean;
  matchScore: MarketplaceMatchScore | null;
  publishedAt: string;
  publicId?: string | null;
  publicPath?: string | null;
  qrTargetPath?: string | null;
  organizationId?: string | null;
  organizationName?: string | null;
  organizationLogoUrl?: string | null;
  branchId?: string | null;
  branchName?: string | null;
  stockCode?: string | null;
  sheetGeneratedAt?: string | null;
  sheetGeneratedCount?: number;
  responsibleSeller?: {
    id: string;
    displayName: string;
    jobTitle: string;
    profilePhotoUrl: string | null;
    availabilityStatus: string;
    status: string;
  } | null;
  backupSeller?: {
    id: string;
    displayName: string;
    jobTitle: string;
    profilePhotoUrl: string | null;
    availabilityStatus: string;
    status: string;
  } | null;
  reportSponsorshipEnabled?: boolean;
  reportSponsorshipMaxReports?: number | null;
}

interface ExtractedIntentInfo {
  explanation: string;
  clarifyingQuestions: string[];
  provider: string;
  paidCallBlocked: boolean;
}

export function MarketplaceExplorer({
  initialListings,
  initialFavoriteIds,
  isAuthenticated
}: {
  initialListings: readonly MarketplaceListingSummary[];
  initialFavoriteIds: readonly string[];
  isAuthenticated: boolean;
}) {
  const tMkt = useTranslations("marketplace");
  const locale = useLocale() as SupportedLocale;
  const router = useRouter();

  const [listings, setListings] = useState<MarketplaceListingSummary[]>([...initialListings]);
  const {
    favoriteIds: ctxFavoriteIds,
    toggleFavorite: ctxToggleFavorite,
    isAuthenticated: favAuth
  } = useFavorites();
  const {
    items: compareItems,
    maxItems: compareMaxItems,
    limitReachedNotice,
    clearLimitNotice,
    isInCompare,
    toggleCompareItem,
    buildCompareHref
  } = useCompare();
  const [localFavFallback, setLocalFavFallback] = useState<Set<string>>(
    new Set(initialFavoriteIds)
  );

  const [naturalQuery, setNaturalQuery] = useState("");
  const [countryCode, setCountryCode] = useState("ALL");
  const [bodyStyle, setBodyStyle] = useState("ALL");
  const [fuelType, setFuelType] = useState("ALL");
  const [acceptsExchangeOnly, setAcceptsExchangeOnly] = useState(false);

  const [intentInfo, setIntentInfo] = useState<ExtractedIntentInfo | null>(null);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [guestAiNotice, setGuestAiNotice] = useState(false);
  const [busy, setBusy] = useState(false);

  function toPublicMediaSrc(apiUrl: string | null): string | null {
    if (!apiUrl) return null;
    const verId = apiUrl.split("/").pop();
    return verId ? `/api/marketplace/media/${encodeURIComponent(verId)}` : null;
  }

  async function handleFilterSearch(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const params = new URLSearchParams();
      if (naturalQuery.trim()) params.set("q", naturalQuery.trim());
      if (countryCode !== "ALL") params.set("countryCode", countryCode);
      if (bodyStyle !== "ALL") params.set("bodyStyle", bodyStyle);
      if (fuelType !== "ALL") params.set("fuelType", fuelType);
      if (acceptsExchangeOnly) params.set("acceptsExchange", "true");
      const res = await fetch(`/api/marketplace/listings?${params.toString()}`, {
        cache: "no-store"
      });
      if (res.ok) {
        const rows = (await res.json()) as MarketplaceListingSummary[];
        setListings(rows);
      }
    } finally {
      setBusy(false);
    }
  }

  async function runIntentEndpoint(mode: "text" | "voice", queryText: string) {
    if (!queryText.trim()) return;
    if (!isAuthenticated) {
      setGuestAiNotice(true);
      return;
    }
    setGuestAiNotice(false);
    setBusy(true);
    setVoiceNotice(null);
    try {
      const endpoint =
        mode === "voice" ? "/api/marketplace/voice-intent" : "/api/marketplace/search/intent";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: queryText.trim(), inputMode: mode })
      });
      if (res.ok) {
        const data = (await res.json()) as {
          intent: ExtractedIntentInfo;
          listings: MarketplaceListingSummary[];
        };
        setIntentInfo(data.intent);
        setListings(data.listings);
      }
    } finally {
      setBusy(false);
    }
  }

  function handleVoiceClick() {
    if (!isAuthenticated) {
      setGuestAiNotice(true);
      return;
    }
    type SpeechRecognitionCtor = new () => {
      lang: string;
      interimResults: boolean;
      onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      start: () => void;
    };
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceNotice(tMkt("voiceUnsupported"));
      if (naturalQuery.trim()) {
        void runIntentEndpoint("voice", naturalQuery);
      }
      return;
    }
    const recognition = new Recognition();
    recognition.lang = locale;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      if (transcript) {
        setNaturalQuery(transcript);
        void runIntentEndpoint("voice", transcript);
      }
    };
    recognition.onerror = () => {
      setVoiceNotice(tMkt("voiceUnsupported"));
    };
    recognition.start();
  }

  async function toggleFavorite(listingId: string) {
    if (!isAuthenticated) {
      router.push("/auth/login?next=/marketplace");
      return;
    }
    const ok = await ctxToggleFavorite(listingId);
    if (ok) {
      setLocalFavFallback((prev) => {
        const next = new Set(prev);
        if (next.has(listingId)) {
          next.delete(listingId);
        } else {
          next.add(listingId);
        }
        return next;
      });
    }
  }

  function handleToggleCompare(item: MarketplaceListingSummary) {
    toggleCompareItem({
      itemType: "listing",
      itemId: item.id,
      title: item.title,
      subtitle: `${item.modelYear}`
    });
  }

  function handleOpenCompare() {
    if (compareItems.length === 0) return;
    router.push(buildCompareHref());
  }

  const effectiveFavoriteIds = favAuth ? new Set(ctxFavoriteIds) : localFavFallback;

  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Badge variant="accent">{tMkt("badge")}</Badge>
            <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">{tMkt("title")}</h1>
            <p className="mt-1 max-w-3xl text-sm text-[#969DA6]">{tMkt("subtitle")}</p>
            <p className="mt-2 text-xs text-[#FF9140]">{tMkt("publishNotice")}</p>
          </div>
          <Link
            href="/app/sell"
            data-testid="marketplace-sell-link"
            className="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg bg-[#FF6B00] px-4 text-xs font-semibold text-[#121416] transition-colors hover:bg-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
          >
            <Tag className="h-4 w-4" aria-hidden="true" />
            {tMkt("sellCta")}
          </Link>
        </div>

        <form onSubmit={handleFilterSearch} className="mt-5 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="flex-1">
              <Input
                value={naturalQuery}
                onChange={(e) => setNaturalQuery(e.target.value)}
                placeholder={tMkt("searchPlaceholder")}
                data-testid="marketplace-intent-input"
                aria-label="Busca por texto ou linguagem natural"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                variant="secondary"
                loading={busy}
                data-testid="marketplace-search-btn"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
                {tMkt("searchBtn")}
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={!naturalQuery.trim()}
                loading={busy}
                onClick={() => void runIntentEndpoint("text", naturalQuery)}
                data-testid="marketplace-intent-btn"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                {tMkt("intentBtn")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={handleVoiceClick}
                data-testid="marketplace-voice-btn"
              >
                <Mic className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                {tMkt("voiceBtn")}
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <Select
              label="País"
              value={countryCode}
              onChange={(e) => setCountryCode(e.target.value)}
              data-testid="marketplace-country-select"
              options={[
                { value: "ALL", label: "Brasil e Paraguai" },
                { value: "BR", label: "Brasil (BR)" },
                { value: "PY", label: "Paraguay (PY)" }
              ]}
            />
            <Select
              label="Carroceria"
              value={bodyStyle}
              onChange={(e) => setBodyStyle(e.target.value)}
              options={[
                { value: "ALL", label: "Todas" },
                { value: "sedan", label: "Sedã" },
                { value: "suv", label: "SUV" },
                { value: "pickup", label: "Picape" },
                { value: "hatchback", label: "Hatch" }
              ]}
            />
            <Select
              label="Combustível"
              value={fuelType}
              onChange={(e) => setFuelType(e.target.value)}
              options={[
                { value: "ALL", label: "Todos" },
                { value: "hybrid", label: "Híbrido" },
                { value: "phev", label: "PHEV" },
                { value: "diesel", label: "Diesel" },
                { value: "flex", label: "Flex" }
              ]}
            />
            <div className="flex items-end pb-2">
              <Checkbox
                id="marketplace-exchange-filter"
                label="Somente aceita permuta"
                checked={acceptsExchangeOnly}
                onChange={(e) => setAcceptsExchangeOnly(e.target.checked)}
              />
            </div>
          </div>
        </form>

        {voiceNotice ? (
          <p className="mt-3 rounded-lg border border-[#363B42] bg-[#282C31] px-3 py-2 text-xs text-[#969DA6]">
            {voiceNotice}
          </p>
        ) : null}

        {guestAiNotice ? (
          <div
            data-testid="guest-ai-cta"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FF6B00]/50 bg-[#282C31] px-3 py-2 text-xs text-[#F4F5F7]"
          >
            <span>
              Assistente IA de busca por texto ou voz é exclusivo para usuários cadastrados.
            </span>
            <Link
              href="/auth/login?next=/marketplace"
              className="font-semibold text-[#FF9140] underline"
            >
              Entrar para usar busca IA →
            </Link>
          </div>
        ) : null}

        {intentInfo ? (
          <div
            data-testid="marketplace-intent-explanation"
            className="mt-4 space-y-1.5 rounded-lg border border-[#FF6B00]/50 bg-[#282C31] p-3 text-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-[#FF9140]">{intentInfo.explanation}</strong>
              <Badge variant="default">
                {intentInfo.provider} · paidCallBlocked={String(intentInfo.paidCallBlocked)}
              </Badge>
            </div>
            {intentInfo.clarifyingQuestions.length > 0 ? (
              <p className="text-[#969DA6]">
                Sugestões: {intentInfo.clarifyingQuestions.join(" ")}
              </p>
            ) : null}
          </div>
        ) : null}
      </section>

      {compareItems.length > 0 ? (
        <div
          data-testid="marketplace-compare-bar"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FF6B00] bg-[#1C1F23] px-4 py-3 text-xs"
        >
          <span className="font-semibold text-[#F4F5F7]">
            {compareItems.length}/{compareMaxItems} veículo(s) selecionado(s) para comparação
          </span>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={handleOpenCompare}
            data-testid="marketplace-open-compare-btn"
          >
            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            Abrir Comparador ({compareItems.length})
          </Button>
        </div>
      ) : null}

      {limitReachedNotice ? (
        <div
          data-testid="marketplace-compare-limit-notice"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FF6B00]/50 bg-[#282C31] px-3 py-2 text-xs"
        >
          <span className="text-[#FF9140]">
            {isAuthenticated
              ? "Limite máximo de 6 veículos atingido na comparação."
              : "Visitantes podem comparar até 2 veículos. Faça login para comparar até 6."}
          </span>
          <div className="flex items-center gap-3">
            {!isAuthenticated ? (
              <Link
                href="/auth/login?next=/compare"
                className="font-semibold text-[#FF9140] underline"
              >
                Entrar para comparar até 6 →
              </Link>
            ) : null}
            <button
              type="button"
              onClick={clearLimitNotice}
              className="text-[#969DA6] hover:text-[#F4F5F7]"
            >
              Fechar
            </button>
          </div>
        </div>
      ) : null}

      {listings.length === 0 ? (
        <EmptyState title={tMkt("emptyTitle")} description={tMkt("emptyDescription")} />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {listings.map((item) => {
            const imgSrc = toPublicMediaSrc(item.coverImageUrl);
            const isFav = effectiveFavoriteIds.has(item.id);
            const isSelectedCompare = isInCompare("listing", item.id);

            return (
              <Card
                key={item.id}
                data-testid={`marketplace-listing-card-${item.id}`}
                className="flex min-w-0 flex-col overflow-hidden"
              >
                <div className="relative aspect-[16/10] w-full bg-[#121416]">
                  {imgSrc ? (
                    <Image
                      src={imgSrc}
                      alt={item.title}
                      fill
                      unoptimized
                      className="object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs text-[#969DA6]">
                      Sem foto pública
                    </div>
                  )}
                  <div className="absolute left-2.5 top-2.5 flex flex-wrap gap-1.5">
                    {item.coverIsVirtualEnvironment ? (
                      <Badge variant="accent">Ambiente virtual</Badge>
                    ) : null}
                    {item.matchScore ? (
                      <Badge
                        variant={item.matchScore.eligible ? "ok" : "warning"}
                        data-testid={`match-score-${item.id}`}
                      >
                        Match {item.matchScore.score}/100
                      </Badge>
                    ) : null}
                  </div>
                </div>

                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{item.title}</CardTitle>
                      <CardDescription>
                        {item.makeName ?? "Unidade"} {item.modelName ?? ""} · {item.modelYear}
                      </CardDescription>
                    </div>
                    <Badge variant="default">{item.countryCode}</Badge>
                  </div>
                </CardHeader>

                <CardContent className="flex flex-1 flex-col justify-between space-y-3 text-xs">
                  <div className="space-y-2">
                    <p className="text-lg font-bold text-[#FF9140] tabular-nums">
                      {formatMinorCurrency(item.amountMinor, item.currencyCode, locale)}
                    </p>
                    <p className="flex items-center gap-1.5 text-[#969DA6]">
                      <MapPin className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                      {item.city} ({item.regionLabel})
                      {item.approximateLocationOnly ? " · aprox." : ""}
                    </p>
                    <p className="flex items-center gap-1.5 text-[#969DA6]">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                      ID mascarado: {item.maskedIdentifier}
                    </p>
                    {item.matchScore && item.matchScore.positivePoints.length > 0 ? (
                      <p className="rounded border border-[#363B42] bg-[#1C1F23] p-2 text-[11px] text-[#969DA6]">
                        {item.matchScore.positivePoints[0]}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 border-t border-[#363B42] pt-3">
                    <Link
                      href={`/marketplace/${item.id}`}
                      data-testid={`view-listing-${item.id}`}
                      className="inline-flex h-8 flex-1 items-center justify-center rounded-lg bg-[#FF6B00] px-3 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
                    >
                      Ver anúncio
                    </Link>
                    <WhatsAppContactButton
                      listingId={item.id}
                      listingTitle={item.title}
                      isAuthenticated={isAuthenticated}
                      compact
                      source="marketplace_card"
                    />
                    <ShareListingButton
                      listingId={item.id}
                      listingTitle={item.title}
                      compact
                    />
                    <Button
                      type="button"
                      variant={isSelectedCompare ? "primary" : "secondary"}
                      size="sm"
                      onClick={() => handleToggleCompare(item)}
                      data-testid={`toggle-compare-${item.id}`}
                      aria-label={isSelectedCompare ? "Remover da comparação" : "Adicionar à comparação"}
                      title={isSelectedCompare ? "Remover da comparação" : "Adicionar à comparação"}
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant={isFav ? "primary" : "outline"}
                      size="sm"
                      onClick={() => void toggleFavorite(item.id)}
                      data-testid={`toggle-favorite-${item.id}`}
                      aria-label="Favoritar anúncio"
                      title={isFav ? "Remover dos favoritos" : "Favoritar anúncio"}
                    >
                      <Heart className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
