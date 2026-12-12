"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Award, Compass, MessageSquareQuote, ShieldCheck } from "lucide-react";
import type { SupportedLocale } from "@automotive-platform/types";
import { SYNTHETIC_DEMO_VEHICLES } from "@/data/demo-showcase";
import { useFavorites } from "@/components/favorites-context";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiCard } from "@/components/ui/kpi-card";
import { VehicleCard } from "@/components/ui/vehicle-card";

export function ProShowcase() {
  const tPro = useTranslations("pro");
  const tCommon = useTranslations("common");
  const tHome = useTranslations("home");
  const locale = useLocale() as SupportedLocale;
  const { isFavorite, toggleFavorite } = useFavorites();
  const [notice, setNotice] = useState<string | null>(null);

  const proVehicles = SYNTHETIC_DEMO_VEHICLES.filter((v) => v.sellerType === "pro");

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-[#FF6B00] bg-[#282C31] text-lg font-bold text-[#FF9140]"
            aria-hidden="true"
          >
            CM
          </div>
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="synthetic">{tPro("badge")}</Badge>
              <Badge variant="accent">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                {tPro("noPhysicalStore")}
              </Badge>
            </div>
            <h1 className="text-2xl font-bold text-[#F4F5F7]">{tPro("name")}</h1>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-[#969DA6]">
              <span className="inline-flex items-center gap-1.5">
                <Compass className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                <strong className="text-[#F4F5F7]">{tPro("regionLabel")}:</strong>{" "}
                {tPro("regionValue")}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Award className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                <strong className="text-[#F4F5F7]">{tPro("specialtiesLabel")}:</strong>{" "}
                {tPro("specialtiesValue")}
              </span>
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          label={tPro("activeListings")}
          value={proVehicles.length}
          noDataLabel={tCommon("noData")}
          isSynthetic
          syntheticLabel={tCommon("syntheticBadge")}
        />
        <KpiCard
          label={tPro("responseTime")}
          value="14 min"
          noDataLabel={tCommon("noData")}
          isSynthetic
          syntheticLabel={tCommon("syntheticBadge")}
        />
        <KpiCard
          label={tPro("declaredSales")}
          value={12}
          noDataLabel={tCommon("noData")}
          isSynthetic
          syntheticLabel={tCommon("syntheticBadge")}
        />
      </section>

      {notice ? (
        <p className="rounded-lg border border-[#FF6B00]/40 bg-[#1C1F23] px-4 py-2 text-xs text-[#FF9140]">
          {notice}
        </p>
      ) : null}

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {proVehicles.map((vehicle) => (
          <VehicleCard
            key={vehicle.id}
            vehicle={vehicle}
            locale={locale}
            isFavorite={isFavorite(vehicle.id)}
            onToggleFavorite={toggleFavorite}
            onQuickView={(v) => setNotice(`${v.title}: ${tHome("quickViewNotice")}`)}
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
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquareQuote className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
            {tPro("recommendationsTitle")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-[#969DA6]">“{tPro("recommendationSample")}”</p>
        </CardContent>
      </Card>
    </div>
  );
}
