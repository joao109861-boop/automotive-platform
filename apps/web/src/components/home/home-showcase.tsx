"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  Car,
  Cog,
  Filter,
  KeyRound,
  Mic,
  Repeat,
  Search,
  ShieldCheck,
  Tag,
  Truck,
  Wrench
} from "lucide-react";
import type { SupportedLocale } from "@automotive-platform/types";
import { SYNTHETIC_DEMO_VEHICLES, type DemoVehicleCardItem } from "@/data/demo-showcase";
import { formatMileageKm, formatMinorCurrency } from "@/lib/format";
import { useFavorites } from "@/components/favorites-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog } from "@/components/ui/dialog";
import { Drawer } from "@/components/ui/drawer";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/states";
import { VehicleCard } from "@/components/ui/vehicle-card";

type ShortcutKey =
  | "buy"
  | "sell"
  | "exchange"
  | "insurance"
  | "parts"
  | "maintenance"
  | "rental"
  | "towing";

export function HomeShowcase() {
  const tHome = useTranslations("home");
  const tCommon = useTranslations("common");
  const locale = useLocale() as SupportedLocale;
  const { isFavorite, toggleFavorite } = useFavorites();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const [countryFilter, setCountryFilter] = useState<string>("ALL");
  const [currencyFilter, setCurrencyFilter] = useState<string>("ALL");
  const [transmissionFilter, setTransmissionFilter] = useState<string>("ALL");
  const [exchangeOnly, setExchangeOnly] = useState(false);
  const [activeShortcut, setActiveShortcut] = useState<ShortcutKey>("buy");
  const [voiceNoticeVisible, setVoiceNoticeVisible] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState<DemoVehicleCardItem | null>(null);
  const isDiscoveryShortcut = activeShortcut === "buy" || activeShortcut === "exchange";

  const filteredVehicles = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return SYNTHETIC_DEMO_VEHICLES.filter((v) => {
      if (countryFilter !== "ALL" && v.countryCode !== countryFilter) return false;
      if (currencyFilter !== "ALL" && v.currencyCode !== currencyFilter) return false;
      if (transmissionFilter !== "ALL" && v.transmission !== transmissionFilter) return false;
      if (exchangeOnly && !v.acceptsExchange) return false;
      if (normalizedQuery) {
        const haystack = `${v.title} ${v.version} ${v.bodyStyle} ${v.fuel} ${v.locationLabel}`.toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
      }
      return true;
    });
  }, [query, countryFilter, currencyFilter, transmissionFilter, exchangeOnly]);

  function resetFilters() {
    setQuery("");
    setCountryFilter("ALL");
    setCurrencyFilter("ALL");
    setTransmissionFilter("ALL");
    setExchangeOnly(false);
    setActiveShortcut("buy");
  }

  function handleShortcutClick(key: ShortcutKey) {
    setActiveShortcut(key);
    if (key === "buy") {
      setExchangeOnly(false);
    } else if (key === "exchange") {
      setExchangeOnly(true);
    } else {
      setVoiceNoticeVisible(false);
      setMobileFiltersOpen(false);
    }
  }

  const shortcutItems: Array<{ key: ShortcutKey; icon: typeof Car }> = [
    { key: "buy", icon: Car },
    { key: "sell", icon: Tag },
    { key: "exchange", icon: Repeat },
    { key: "insurance", icon: ShieldCheck },
    { key: "parts", icon: Cog },
    { key: "maintenance", icon: Wrench },
    { key: "rental", icon: KeyRound },
    { key: "towing", icon: Truck }
  ];

  const filterPanelContent = (
    <div className="space-y-4">
      <Select
        label={tHome("countryLabel")}
        value={countryFilter}
        onChange={(e) => setCountryFilter(e.target.value)}
        options={[
          { value: "ALL", label: tHome("countryAll") },
          { value: "BR", label: "Brasil (BR)" },
          { value: "PY", label: "Paraguay (PY)" }
        ]}
      />
      <Select
        label={tHome("currencyLabel")}
        value={currencyFilter}
        onChange={(e) => setCurrencyFilter(e.target.value)}
        options={[
          { value: "ALL", label: tHome("currencyAll") },
          { value: "BRL", label: "BRL (R$)" },
          { value: "PYG", label: "PYG (₲)" },
          { value: "USD", label: "USD ($)" }
        ]}
      />
      <Select
        label={tHome("transmissionLabel")}
        value={transmissionFilter}
        onChange={(e) => setTransmissionFilter(e.target.value)}
        options={[
          { value: "ALL", label: tHome("transmissionAll") },
          { value: "automatic", label: tHome("transmissionAuto") },
          { value: "manual", label: tHome("transmissionManual") }
        ]}
      />
      <Checkbox
        label={tHome("exchangeOnly")}
        checked={exchangeOnly}
        onChange={(e) => setExchangeOnly(e.target.checked)}
        data-testid="filter-exchange-only"
      />
      <Button
        variant="outline"
        size="sm"
        className="w-full"
        onClick={resetFilters}
        data-testid="reset-filters-btn"
      >
        {tCommon("clearFilters")}
      </Button>
    </div>
  );

  return (
    <div className="pb-12">
      {/* Banner Panorâmico */}
      <section className="relative overflow-hidden border-b border-[#363B42] bg-[#121416]">
        <Image
          src="/demo/hero-panoramic.jpg"
          alt=""
          fill
          priority
          aria-hidden="true"
          className="object-cover opacity-40"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#121416] via-[#121416]/85 to-[#121416]/70" />

        <div className="relative mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:py-14">
          <div className="max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="accent">{tHome("heroEyebrow")}</Badge>
              <Badge variant="synthetic">{tCommon("syntheticBadge")}</Badge>
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-[#F4F5F7] sm:text-4xl">
              {tHome("heroTitle")}
            </h1>
            <p className="text-sm leading-relaxed text-[#969DA6] sm:text-base">
              {tHome("heroSubtitle")}
            </p>

            {/* Busca por texto + microfone fallback */}
            {isDiscoveryShortcut ? (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                  }}
                  className="flex flex-col gap-2 rounded-xl border border-[#363B42] bg-[#1C1F23]/95 p-2.5 sm:flex-row sm:items-center"
                >
                  <div className="relative flex-1">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#969DA6]"
                      aria-hidden="true"
                    />
                    <input
                      ref={searchInputRef}
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={tHome("searchPlaceholder")}
                      aria-label={tHome("searchPlaceholder")}
                      data-testid="home-search-input"
                      className="h-10 w-full rounded-lg bg-[#121416] pl-9 pr-3 text-sm text-[#F4F5F7] placeholder:text-[#969DA6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => {
                        setVoiceNoticeVisible((prev) => !prev);
                        searchInputRef.current?.focus();
                      }}
                      aria-label={tHome("voiceButton")}
                      data-testid="voice-search-btn"
                      iconLeft={<Mic className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />}
                    >
                      <span className="sm:hidden">{tHome("voiceButton")}</span>
                    </Button>
                    <Button type="submit" variant="primary" size="md" data-testid="home-search-submit">
                      {tHome("searchButton")}
                    </Button>
                  </div>
                </form>

                {voiceNoticeVisible ? (
                  <p
                    role="status"
                    className="rounded-lg border border-[#FF6B00]/40 bg-[#1C1F23] px-3 py-2 text-xs text-[#FF9140]"
                  >
                    {tHome("voiceFallbackNotice")}
                  </p>
                ) : null}
              </>
            ) : null}

            {/* Atalhos principais */}
            <div className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-4">
              {shortcutItems.map(({ key, icon: Icon }) => {
                const isActive = activeShortcut === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleShortcutClick(key)}
                    aria-pressed={isActive}
                    data-testid={`shortcut-${key}`}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] ${
                      isActive
                        ? "border-[#FF6B00] bg-[#FF6B00]/15 text-[#FF9140]"
                        : "border-[#363B42] bg-[#1C1F23]/90 text-[#F4F5F7] hover:border-[#454C55]"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0 text-[#FF9140]" aria-hidden="true" />
                    <span>{tHome(`shortcuts.${key}`)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Conteúdo principal: Sidebar filtros + Vitrine */}
      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#363B42] bg-[#1C1F23] px-4 py-3">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-xs text-[#969DA6]" role="status">
              {tHome(`shortcutNotices.${activeShortcut}`)}
            </p>
            {activeShortcut === "buy" || activeShortcut === "exchange" ? (
              <Link href="/marketplace" className="text-xs font-semibold text-[#FF9140] hover:underline">
                {tHome("shortcutCtas.marketplace")} →
              </Link>
            ) : null}
            {activeShortcut === "parts" ? (
              <Link href="/app/parts" className="text-xs font-semibold text-[#FF9140] hover:underline">
                {tHome("shortcutCtas.parts")} →
              </Link>
            ) : null}
            {activeShortcut === "maintenance" ? (
              <span className="flex items-center gap-2 text-xs font-semibold">
                <Link href="/app/garage" className="text-[#FF9140] hover:underline">
                  {tHome("shortcutCtas.garage")} →
                </Link>
                <span className="text-[#363B42]">|</span>
                <Link href="/app/workshops" className="text-[#FF9140] hover:underline">
                  {tHome("shortcutCtas.workshops")} →
                </Link>
              </span>
            ) : null}
          </div>
          {isDiscoveryShortcut ? (
            <span className="text-xs font-semibold text-[#F4F5F7] tabular-nums" data-testid="results-count">
              {tHome("resultsCount", { count: filteredVehicles.length })}
            </span>
          ) : null}
        </div>

        {activeShortcut === "sell" ? (
          <section
            data-testid="home-sell-panel"
            aria-label={tHome("sellPanel.title")}
            className="mb-6 space-y-4 rounded-xl border border-[#FF6B00]/50 bg-[#1C1F23] p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-2xl space-y-1.5">
                <Badge variant="accent">{tHome("sellPanel.badge")}</Badge>
                <h2 className="text-lg font-bold text-[#F4F5F7]">{tHome("sellPanel.title")}</h2>
                <p className="text-xs leading-relaxed text-[#969DA6]">
                  {tHome("sellPanel.subtitle")}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/app/sell"
                  data-testid="home-sell-start-btn"
                  className="inline-flex h-10 items-center gap-2 rounded-lg bg-[#FF6B00] px-4 text-xs font-semibold text-[#121416] transition-colors hover:bg-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
                >
                  <Tag className="h-4 w-4" aria-hidden="true" />
                  {tHome("sellPanel.startBtn")}
                </Link>
                <Link
                  href="/app/commercial"
                  data-testid="home-sell-plans-btn"
                  className="inline-flex h-10 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-4 text-xs font-semibold text-[#F4F5F7] transition-colors hover:border-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
                >
                  {tHome("sellPanel.plansBtn")}
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="rounded-lg border border-[#363B42] bg-[#282C31] p-3.5">
                <p className="text-xs font-semibold text-[#FF9140]">{tHome("sellPanel.privateTitle")}</p>
                <p className="mt-1 text-xs leading-relaxed text-[#969DA6]">
                  {tHome("sellPanel.privateDesc")}
                </p>
              </div>
              <div className="rounded-lg border border-[#363B42] bg-[#282C31] p-3.5">
                <p className="text-xs font-semibold text-[#FF9140]">{tHome("sellPanel.proTitle")}</p>
                <p className="mt-1 text-xs leading-relaxed text-[#969DA6]">
                  {tHome("sellPanel.proDesc")}
                </p>
              </div>
              <div className="rounded-lg border border-[#363B42] bg-[#282C31] p-3.5">
                <p className="text-xs font-semibold text-[#FF9140]">{tHome("sellPanel.dealerTitle")}</p>
                <p className="mt-1 text-xs leading-relaxed text-[#969DA6]">
                  {tHome("sellPanel.dealerDesc")}
                </p>
              </div>
            </div>

            <p className="text-[11px] font-medium text-[#969DA6]">{tHome("sellPanel.flowSummary")}</p>
          </section>
        ) : null}

        {isDiscoveryShortcut ? (
          <div className="flex flex-col gap-6 lg:flex-row">
            <aside
              aria-label={tHome("filtersTitle")}
              className="hidden w-72 shrink-0 self-start rounded-xl border border-[#363B42] bg-[#282C31] p-5 lg:block"
            >
              <h2 className="mb-4 text-sm font-semibold text-[#F4F5F7]">{tHome("filtersTitle")}</h2>
              {filterPanelContent}
            </aside>

            <div className="min-w-0 flex-1 space-y-4">
              <div className="flex items-center justify-between lg:hidden">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setMobileFiltersOpen(true)}
                  data-testid="mobile-filters-btn"
                  iconLeft={<Filter className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />}
                >
                  {tHome("openFilters")}
                </Button>
                <span className="text-xs text-[#969DA6]">{tCommon("syntheticNotice")}</span>
              </div>

              {filteredVehicles.length === 0 ? (
                <EmptyState
                  title={tHome("emptyTitle")}
                  description={tHome("emptyDescription")}
                  actionLabel={tCommon("clearFilters")}
                  onAction={resetFilters}
                />
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {filteredVehicles.map((vehicle) => (
                    <VehicleCard
                      key={vehicle.id}
                      vehicle={vehicle}
                      locale={locale}
                      isFavorite={isFavorite(vehicle.id)}
                      onToggleFavorite={toggleFavorite}
                      onQuickView={setSelectedVehicle}
                      labels={{
                        syntheticBadge: tCommon("syntheticBadge"),
                        acceptsExchange: tHome("acceptsExchange"),
                        directSale: tHome("directSale"),
                        matchScore: tHome("matchScore"),
                        favoriteAdd: tHome("favoriteAdd"),
                        favoriteRemove: tHome("favoriteRemove"),
                        quickView: tHome("quickView")
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : null}
      </div>

      <Drawer
        open={mobileFiltersOpen}
        onClose={() => setMobileFiltersOpen(false)}
        title={tHome("filtersTitle")}
        closeLabel={tCommon("close")}
      >
        {filterPanelContent}
      </Drawer>

      <Dialog
        open={Boolean(selectedVehicle)}
        onClose={() => setSelectedVehicle(null)}
        title={selectedVehicle?.title ?? ""}
        description={selectedVehicle?.version}
        closeLabel={tCommon("close")}
      >
        {selectedVehicle ? (
          <div className="space-y-4">
            <Image
              src={selectedVehicle.imagePath}
              alt={locale === "es-PY" ? selectedVehicle.imageAltEs : selectedVehicle.imageAltPt}
              width={640}
              height={400}
              className="aspect-[16/10] w-full rounded-lg object-cover"
            />
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#363B42] bg-[#282C31] p-3 text-xs tabular-nums">
              <div>
                <p className="text-[#969DA6]">{tHome("currencyLabel")}</p>
                <p className="font-bold text-[#F4F5F7]">
                  {formatMinorCurrency(
                    selectedVehicle.amountMinor,
                    selectedVehicle.currencyCode,
                    locale
                  )}
                </p>
              </div>
              <div>
                <p className="text-[#969DA6]">{tHome("countryLabel")}</p>
                <p className="font-semibold text-[#F4F5F7]">{selectedVehicle.locationLabel}</p>
              </div>
              <div>
                <p className="text-[#969DA6]">Km</p>
                <p className="font-semibold text-[#F4F5F7]">
                  {formatMileageKm(selectedVehicle.mileageKm, locale)}
                </p>
              </div>
              <div>
                <p className="text-[#969DA6]">{tHome("transmissionLabel")}</p>
                <p className="font-semibold text-[#F4F5F7]">{selectedVehicle.transmission}</p>
              </div>
            </div>
            <p className="text-xs text-[#969DA6]">{tHome("quickViewNotice")}</p>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
