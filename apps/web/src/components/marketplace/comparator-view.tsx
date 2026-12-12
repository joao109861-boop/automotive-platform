"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeftRight } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import type { CatalogConfigurationSummary } from "@/components/catalog/catalog-explorer";
import type { MarketplaceListingSummary } from "@/components/marketplace/marketplace-explorer";
import { formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";

export interface ComparedItemPayload {
  itemType: "listing" | "catalog_configuration";
  itemId: string;
  originBadge: string;
  title: string;
  marketOrCountry: string;
  amountMinor: number | null;
  currencyCode: "BRL" | "PYG" | "USD" | null;
  modelYear: number;
  bodyStyle: string | null;
  fuelType: string | null;
  transmissionType: string | null;
  drivetrain: string | null;
  powerHp: number | null;
  torqueNm: number | null;
  urbanConsumptionKmlX10: number | null;
  highwayConsumptionKmlX10: number | null;
  odometerKm: number | null;
  tcoMonthlyMinor: number | null;
  tcoNote: string;
}

export function ComparatorView({
  listings,
  configurations,
  initialComparison,
  isAuthenticated = false
}: {
  listings: readonly MarketplaceListingSummary[];
  configurations: readonly CatalogConfigurationSummary[];
  initialComparison: { items: ComparedItemPayload[]; comparisonNotes: string[] } | null;
  isAuthenticated?: boolean;
}) {
  const tCmp = useTranslations("compare");
  const tCad = useTranslations("cadastros");
  const locale = useLocale() as SupportedLocale;

  const selectable = [
    ...listings.map((l) => ({
      value: `listing:${l.id}`,
      label: `[Anúncio Real] ${l.title} (${l.countryCode})`
    })),
    ...configurations.map((c) => ({
      value: `catalog:${c.id}`,
      label: `[Catálogo ${c.marketCode}] ${c.makeName} ${c.modelName} ${c.trimName}`
    }))
  ];

  const [slotA, setSlotA] = useState<string>(selectable[0]?.value ?? "");
  const [slotB, setSlotB] = useState<string>(selectable[1]?.value ?? selectable[0]?.value ?? "");
  const [slotC, setSlotC] = useState<string>("");
  const [slotD, setSlotD] = useState<string>("");
  const [comparison, setComparison] = useState(initialComparison);
  const [guestLimitMsg, setGuestLimitMsg] = useState(false);
  const [busy, setBusy] = useState(false);

  function parseSlot(value: string) {
    const [kind, ...rest] = value.split(":");
    return {
      itemType: kind === "listing" ? "listing" : "catalog_configuration",
      itemId: rest.join(":")
    } as const;
  }

  async function handleCompare(event: FormEvent) {
    event.preventDefault();
    const chosen = [slotA, slotB, slotC, slotD].filter(Boolean);
    if (chosen.length < 2) return;
    if (!isAuthenticated && chosen.length > 3) {
      setGuestLimitMsg(true);
      return;
    }
    setGuestLimitMsg(false);
    setBusy(true);
    try {
      const res = await fetch("/api/marketplace/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: chosen.map(parseSlot) })
      });
      if (res.status === 403) {
        setGuestLimitMsg(true);
        return;
      }
      if (res.ok) {
        setComparison(
          (await res.json()) as { items: ComparedItemPayload[]; comparisonNotes: string[] }
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <Badge variant="accent">{tCmp("badge")}</Badge>
        <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">{tCmp("title")}</h1>
        <p className="mt-1 max-w-3xl text-sm text-[#969DA6]">{tCmp("subtitle")}</p>

        <form onSubmit={handleCompare} className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-5">
          <Select
            label="Veículo / Configuração A"
            value={slotA}
            onChange={(e) => setSlotA(e.target.value)}
            options={selectable}
            data-testid="compare-slot-a"
          />
          <Select
            label="Veículo / Configuração B"
            value={slotB}
            onChange={(e) => setSlotB(e.target.value)}
            options={selectable}
            data-testid="compare-slot-b"
          />
          <Select
            label="3º item (opcional)"
            value={slotC}
            onChange={(e) => setSlotC(e.target.value)}
            options={[{ value: "", label: "Não incluir" }, ...selectable]}
            data-testid="compare-slot-c"
          />
          <Select
            label={isAuthenticated ? "4º item (opcional)" : "4º item (requer login)"}
            value={slotD}
            onChange={(e) => {
              const val = e.target.value;
              setSlotD(val);
              if (!isAuthenticated && val) setGuestLimitMsg(true);
            }}
            options={[{ value: "", label: "Não incluir" }, ...selectable]}
            data-testid="compare-slot-d"
          />
          <div className="flex items-end">
            <Button
              type="submit"
              variant="primary"
              className="w-full"
              loading={busy}
              data-testid="compare-submit-btn"
            >
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
              {tCmp("compareBtn")}
            </Button>
          </div>
        </form>

        {!isAuthenticated || guestLimitMsg ? (
          <div
            data-testid="compare-guest-limit-notice"
            className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#282C31] px-3 py-2 text-xs"
          >
            <span className={guestLimitMsg ? "text-[#FF9140]" : "text-[#969DA6]"}>
              {tCad("guestCompareLimit")}
            </span>
            {!isAuthenticated ? (
              <Link
                href="/auth/login?next=/compare"
                className="font-semibold text-[#FF9140] underline"
              >
                Entrar para comparar mais →
              </Link>
            ) : null}
          </div>
        ) : null}
      </section>

      {comparison ? (
        <Card className="min-w-0 overflow-hidden" data-testid="compare-results-card">
          <CardHeader>
            <CardTitle>Comparativo Lado a Lado</CardTitle>
            <CardDescription>{comparison.comparisonNotes.join(" ")}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#363B42] text-[#969DA6]">
                    <th className="py-2 pr-4">Critério</th>
                    {comparison.items.map((item) => (
                      <th key={`${item.itemType}-${item.itemId}`} className="py-2 pr-4">
                        <Badge variant={item.itemType === "listing" ? "ok" : "accent"}>
                          {item.originBadge}
                        </Badge>
                        <p className="mt-1 text-sm font-bold text-[#F4F5F7]">{item.title}</p>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#363B42] tabular-nums text-[#F4F5F7]">
                  <tr>
                    <td className="py-2.5 pr-4 text-[#969DA6]">Origem / Local</td>
                    {comparison.items.map((i) => (
                      <td key={`loc-${i.itemId}`} className="py-2.5 pr-4">
                        {i.marketOrCountry}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#969DA6]">Preço</td>
                    {comparison.items.map((i) => (
                      <td key={`pr-${i.itemId}`} className="py-2.5 pr-4 font-semibold text-[#FF9140]">
                        {i.amountMinor !== null && i.currencyCode
                          ? formatMinorCurrency(i.amountMinor, i.currencyCode, locale)
                          : "Indisponível (catálogo técnico)"}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#969DA6]">Ano / Carroceria</td>
                    {comparison.items.map((i) => (
                      <td key={`yr-${i.itemId}`} className="py-2.5 pr-4">
                        {i.modelYear} · {i.bodyStyle ?? "Indisponível"}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#969DA6]">Motor / Potência / Torque</td>
                    {comparison.items.map((i) => (
                      <td key={`pw-${i.itemId}`} className="py-2.5 pr-4">
                        {i.fuelType ?? "N/D"} · {i.powerHp ?? "N/D"} hp · {i.torqueNm ?? "N/D"} Nm
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#969DA6]">Consumo Urbano</td>
                    {comparison.items.map((i) => (
                      <td key={`co-${i.itemId}`} className="py-2.5 pr-4">
                        {i.urbanConsumptionKmlX10 !== null
                          ? `${(i.urbanConsumptionKmlX10 / 10).toFixed(1)} km/L`
                          : "Indisponível (não inventado)"}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#969DA6]">TCO Mensal</td>
                    {comparison.items.map((i) => (
                      <td key={`tco-${i.itemId}`} className="py-2.5 pr-4">
                        {i.tcoMonthlyMinor !== null && i.currencyCode
                          ? formatMinorCurrency(i.tcoMonthlyMinor, i.currencyCode, locale)
                          : i.tcoNote}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
