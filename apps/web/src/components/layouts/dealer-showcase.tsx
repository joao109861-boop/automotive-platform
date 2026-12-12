"use client";

import Image from "next/image";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Clock, MapPin, ShieldAlert } from "lucide-react";
import { contrastRatio, pickAccessibleForeground } from "@automotive-platform/design-tokens";
import type { SupportedLocale } from "@automotive-platform/types";
import { SYNTHETIC_DEMO_VEHICLES } from "@/data/demo-showcase";
import { useFavorites } from "@/components/favorites-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import { VehicleCard } from "@/components/ui/vehicle-card";

const DEALER_ACCENT_PRESETS = [
  { hex: "#FF6B00", label: "Laranja Padrão" },
  { hex: "#1D4ED8", label: "Azul Cobalto" },
  { hex: "#059669", label: "Esmeralda" },
  { hex: "#EAB308", label: "Âmbar" }
] as const;

export function DealerShowcase() {
  const tDealer = useTranslations("dealer");
  const tCommon = useTranslations("common");
  const tHome = useTranslations("home");
  const locale = useLocale() as SupportedLocale;
  const { isFavorite, toggleFavorite } = useFavorites();

  const [accentHex, setAccentHex] = useState<string>("#FF6B00");
  const [selectedNotice, setSelectedNotice] = useState<string | null>(null);

  const dealerVehicles = SYNTHETIC_DEMO_VEHICLES.filter((v) => v.sellerType === "dealer");
  const buttonFg = pickAccessibleForeground(accentHex);
  const ratio = contrastRatio(buttonFg, accentHex);

  return (
    <div className="pb-12">
      {/* Hero panorâmico da Loja Própria */}
      <section className="relative border-b border-[#363B42] bg-[#1C1F23]">
        <Image
          src="/demo/hero-panoramic.jpg"
          alt=""
          fill
          priority
          aria-hidden="true"
          className="object-cover opacity-30"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#121416] via-[#121416]/85 to-[#121416]/65" />

        <div className="relative mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="flex items-start gap-4">
              <div
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-[#454C55] text-lg font-extrabold"
                style={{ backgroundColor: accentHex, color: buttonFg }}
                aria-hidden="true"
              >
                HS
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="synthetic">{tDealer("badge")}</Badge>
                  <Badge variant="warning">
                    <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                    {tDealer("pendingVerification")}
                  </Badge>
                </div>
                <h1 className="text-2xl font-bold text-[#F4F5F7] sm:text-3xl">{tDealer("name")}</h1>
                <p className="max-w-2xl text-sm text-[#969DA6]">{tDealer("subtitle")}</p>
              </div>
            </div>

            <div className="rounded-xl border border-[#363B42] bg-[#1C1F23]/95 p-4 text-xs">
              <p className="font-medium text-[#F4F5F7]">{tDealer("accentPickerLabel")}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {DEALER_ACCENT_PRESETS.map((preset) => (
                  <button
                    key={preset.hex}
                    type="button"
                    onClick={() => setAccentHex(preset.hex)}
                    aria-pressed={accentHex === preset.hex}
                    data-testid={`dealer-accent-${preset.hex.slice(1)}`}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] ${
                      accentHex === preset.hex
                        ? "border-[#FF9140] bg-[#282C31] text-[#F4F5F7]"
                        : "border-[#363B42] bg-[#121416] text-[#969DA6]"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-[#969DA6] tabular-nums" data-testid="dealer-contrast-ratio">
                  {tDealer("contrastLabel")}: {ratio.toFixed(2)}:1 ({buttonFg})
                </span>
                <span
                  className="rounded-md px-3 py-1 text-xs font-semibold"
                  style={{ backgroundColor: accentHex, color: buttonFg }}
                >
                  CTA Preview
                </span>
              </div>
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3 text-xs text-[#969DA6] sm:grid-cols-2">
            <div className="flex items-center gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23]/90 px-3 py-2">
              <Clock className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              <span>
                <strong className="text-[#F4F5F7]">{tDealer("hoursLabel")}:</strong>{" "}
                {tDealer("hoursValue")}
              </span>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23]/90 px-3 py-2">
              <MapPin className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              <span>
                <strong className="text-[#F4F5F7]">{tDealer("locationLabel")}:</strong>{" "}
                {tDealer("locationValue")}
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        {selectedNotice ? (
          <div className="mb-4 flex items-center justify-between rounded-lg border border-[#FF6B00]/40 bg-[#1C1F23] px-4 py-2.5 text-xs text-[#F4F5F7]">
            <span>{selectedNotice}</span>
            <Button size="sm" variant="ghost" onClick={() => setSelectedNotice(null)}>
              {tCommon("close")}
            </Button>
          </div>
        ) : null}

        <Tabs
          ariaLabel="Seções da loja"
          items={[
            {
              id: "inventory",
              label: tDealer("tabInventory", { count: dealerVehicles.length }),
              content: (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {dealerVehicles.map((vehicle) => (
                    <VehicleCard
                      key={vehicle.id}
                      vehicle={vehicle}
                      locale={locale}
                      isFavorite={isFavorite(vehicle.id)}
                      onToggleFavorite={toggleFavorite}
                      onQuickView={(v) => setSelectedNotice(`${v.title}: ${tHome("quickViewNotice")}`)}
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
              )
            },
            {
              id: "about",
              label: tDealer("tabAbout"),
              content: (
                <Card>
                  <CardHeader>
                    <CardTitle>{tDealer("tabAbout")}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-[#969DA6]">{tDealer("aboutCopy")}</CardContent>
                </Card>
              )
            },
            {
              id: "negotiation",
              label: tDealer("tabNegotiation"),
              content: (
                <Card>
                  <CardHeader>
                    <CardTitle>{tDealer("tabNegotiation")}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-[#969DA6]">
                    {tDealer("negotiationCopy")}
                  </CardContent>
                </Card>
              )
            },
            {
              id: "exchange",
              label: tDealer("tabExchange"),
              content: (
                <Card>
                  <CardHeader>
                    <CardTitle>{tDealer("tabExchange")}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-[#969DA6]">
                    {tDealer("exchangeCopy")}
                  </CardContent>
                </Card>
              )
            },
            {
              id: "reviews",
              label: tDealer("tabReviews"),
              content: (
                <Card>
                  <CardHeader>
                    <CardTitle>{tDealer("tabReviews")}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-[#969DA6]">
                    {tDealer("reviewsCopy")}
                  </CardContent>
                </Card>
              )
            }
          ]}
        />
      </div>
    </div>
  );
}
