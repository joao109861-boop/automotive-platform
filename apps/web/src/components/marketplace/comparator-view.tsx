"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeftRight, Plus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import type { CatalogConfigurationSummary } from "@/components/catalog/catalog-explorer";
import { useCompare } from "@/components/compare-context";
import {
  ShareListingButton,
  WhatsAppContactButton
} from "@/components/marketplace/listing-quick-actions";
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

function parseSlotKey(value: string) {
  const [kind, ...rest] = value.split(":");
  return {
    itemType: kind === "listing" ? "listing" : "catalog_configuration",
    itemId: rest.join(":")
  } as const;
}

function slotKeyFromItem(item: { itemType: "listing" | "catalog_configuration"; itemId: string }): string {
  return item.itemType === "listing" ? `listing:${item.itemId}` : `catalog:${item.itemId}`;
}

export function ComparatorView({
  listings,
  configurations,
  initialComparison,
  initialTargetKeys = [],
  isAuthenticated = false
}: {
  listings: readonly MarketplaceListingSummary[];
  configurations: readonly CatalogConfigurationSummary[];
  initialComparison: { items: ComparedItemPayload[]; comparisonNotes: string[] } | null;
  initialTargetKeys?: readonly string[];
  isAuthenticated?: boolean;
}) {
  const tCmp = useTranslations("compare");
  const tCad = useTranslations("cadastros");
  const locale = useLocale() as SupportedLocale;
  const maxSlots = isAuthenticated ? 6 : 2;
  const { items: trayItems, hydrated: trayHydrated } = useCompare();
  const syncedFromTrayRef = useRef(false);

  const selectable = useMemo(
    () => [
      ...listings.map((l) => ({
        value: `listing:${l.id}`,
        label: `[Anúncio Real] ${l.title} (${l.countryCode})`
      })),
      ...configurations.map((c) => ({
        value: `catalog:${c.id}`,
        label: `[Catálogo ${c.marketCode}] ${c.makeName} ${c.modelName} ${c.trimName}`
      }))
    ],
    [listings, configurations]
  );

  const defaultSlots = useMemo((): string[] => {
    if (initialTargetKeys.length >= 2) {
      return initialTargetKeys.slice(0, maxSlots);
    }
    const firstTarget = initialTargetKeys[0];
    if (firstTarget) {
      const fallback = selectable.find((s) => s.value !== firstTarget)?.value ?? selectable[0]?.value;
      return fallback ? [firstTarget, fallback] : [firstTarget];
    }
    const first = selectable[0]?.value;
    const second = selectable[1]?.value ?? first;
    return [first, second].filter((v): v is string => Boolean(v));
  }, [initialTargetKeys, maxSlots, selectable]);

  const [slots, setSlots] = useState<string[]>(defaultSlots);
  const [comparison, setComparison] = useState(initialComparison);
  const [guestLimitMsg, setGuestLimitMsg] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Sync slots from persistent CompareContext when user arrives at /compare without URL params
  useEffect(() => {
    if (syncedFromTrayRef.current || !trayHydrated) return;
    if (initialTargetKeys.length > 0 || trayItems.length === 0) {
      syncedFromTrayRef.current = true;
      return;
    }
    syncedFromTrayRef.current = true;
    const validSet = new Set(selectable.map((s) => s.value));
    const fromTray = trayItems
      .map(slotKeyFromItem)
      .filter((key) => validSet.has(key))
      .slice(0, maxSlots);

    const firstTray = fromTray[0];
    if (!firstTray) return;
    const fallbackTray = selectable.find((s) => s.value !== firstTray)?.value ?? firstTray;
    const nextSlots: string[] = fromTray.length >= 2 ? fromTray : [firstTray, fallbackTray];

    const timer = window.setTimeout(() => {
      setSlots(nextSlots);
    }, 0);

    if (fromTray.length >= 2) {
      fetch("/api/marketplace/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: fromTray.map(parseSlotKey) })
      })
        .then(async (res) => {
          if (res.ok) {
            setComparison(
              (await res.json()) as { items: ComparedItemPayload[]; comparisonNotes: string[] }
            );
          }
        })
        .catch(() => {
          // Ignore silent prefetch errors
        });
    }

    return () => window.clearTimeout(timer);
  }, [initialTargetKeys.length, maxSlots, selectable, trayHydrated, trayItems]);

  function handleSlotChange(index: number, value: string) {
    setSlots((prev) => prev.map((entry, idx) => (idx === index ? value : entry)));
  }

  function handleAddSlot() {
    if (slots.length >= maxSlots) {
      if (!isAuthenticated) {
        setGuestLimitMsg(true);
      }
      return;
    }
    const nextOption =
      selectable.find((opt) => !slots.includes(opt.value))?.value ?? selectable[0]?.value ?? "";
    setSlots((prev) => [...prev, nextOption]);
  }

  function handleRemoveSlot(index: number) {
    if (slots.length <= 2) return;
    setSlots((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handleCompare(event: FormEvent) {
    event.preventDefault();
    const chosen = slots.filter(Boolean);
    if (chosen.length < 2) {
      setErrorMsg("Selecione ao menos 2 veículos para comparar.");
      return;
    }
    if (!isAuthenticated && chosen.length > 2) {
      setGuestLimitMsg(true);
      return;
    }
    setGuestLimitMsg(false);
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/marketplace/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: chosen.map(parseSlotKey) })
      });
      if (res.status === 403) {
        setGuestLimitMsg(true);
        return;
      }
      if (!res.ok) {
        setErrorMsg("Não foi possível atualizar o comparativo.");
        return;
      }
      setComparison(
        (await res.json()) as { items: ComparedItemPayload[]; comparisonNotes: string[] }
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Badge variant="accent">{tCmp("badge")}</Badge>
            <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">{tCmp("title")}</h1>
            <p className="mt-1 max-w-3xl text-sm text-[#969DA6]">{tCmp("subtitle")}</p>
          </div>
          <Badge variant="default" data-testid="compare-slots-counter">
            {slots.length}/{maxSlots} veículos
          </Badge>
        </div>

        <form onSubmit={handleCompare} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {slots.map((slotValue, index) => (
              <div key={`slot-${index}`} className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Select
                    label={`Veículo / Configuração ${index + 1}`}
                    value={slotValue}
                    onChange={(e) => handleSlotChange(index, e.target.value)}
                    options={selectable}
                    data-testid={`compare-slot-${index}`}
                  />
                </div>
                {slots.length > 2 ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleRemoveSlot(index)}
                    aria-label={`Remover veículo ${index + 1}`}
                    title="Remover slot"
                    className="h-10 shrink-0"
                    data-testid={`compare-remove-slot-${index}`}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : null}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {slots.length < maxSlots ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleAddSlot}
                data-testid="compare-add-slot-btn"
                iconLeft={<Plus className="h-4 w-4" aria-hidden="true" />}
              >
                Adicionar veículo ({slots.length}/{maxSlots})
              </Button>
            ) : !isAuthenticated ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setGuestLimitMsg(true)}
                data-testid="compare-add-guest-locked-btn"
                iconLeft={<Plus className="h-4 w-4" aria-hidden="true" />}
              >
                Adicionar 3º veículo (requer login)
              </Button>
            ) : null}

            <Button
              type="submit"
              variant="primary"
              loading={busy}
              data-testid="compare-submit-btn"
            >
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
              {tCmp("compareBtn")}
            </Button>
          </div>
        </form>

        {errorMsg ? (
          <p className="mt-3 text-xs text-rose-300" role="alert">
            {errorMsg}
          </p>
        ) : null}

        {!isAuthenticated || guestLimitMsg ? (
          <div
            data-testid="compare-guest-limit-notice"
            className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#282C31] px-3 py-2 text-xs"
          >
            <span className={guestLimitMsg ? "text-[#FF9140]" : "text-[#969DA6]"}>
              {tCad("guestCompareLimit")}
            </span>
            {!isAuthenticated ? (
              <Link
                href="/auth/login?next=/compare"
                className="font-semibold text-[#FF9140] underline"
              >
                Entrar para comparar até 6 →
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
                    <th className="py-3 pr-4 align-top">Critério</th>
                    {comparison.items.map((item, idx) => (
                      <th
                        key={`${item.itemType}-${item.itemId}-${idx}`}
                        className="min-w-[200px] py-3 pr-4 align-top"
                      >
                        <Badge variant={item.itemType === "listing" ? "ok" : "accent"}>
                          {item.originBadge}
                        </Badge>
                        <p className="mt-1.5 text-sm font-bold text-[#F4F5F7]">{item.title}</p>
                        {item.itemType === "listing" ? (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <Link
                              href={`/marketplace/${encodeURIComponent(item.itemId)}`}
                              className="inline-flex h-8 items-center rounded-lg border border-[#363B42] px-2.5 text-[11px] font-medium text-[#F4F5F7] hover:border-[#FF9140]"
                            >
                              Ver anúncio
                            </Link>
                            <WhatsAppContactButton
                              listingId={item.itemId}
                              listingTitle={item.title}
                              isAuthenticated={isAuthenticated}
                              compact
                              source="compare_table"
                            />
                            <ShareListingButton
                              listingId={item.itemId}
                              listingTitle={item.title}
                              compact
                            />
                          </div>
                        ) : null}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#363B42] tabular-nums text-[#F4F5F7]">
                  <tr>
                    <td className="py-2.5 pr-4 text-[#969DA6]">Origem / Local</td>
                    {comparison.items.map((i, idx) => (
                      <td key={`loc-${i.itemId}-${idx}`} className="py-2.5 pr-4">
                        {i.marketOrCountry}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#969DA6]">Preço</td>
                    {comparison.items.map((i, idx) => (
                      <td key={`pr-${i.itemId}-${idx}`} className="py-2.5 pr-4 font-semibold text-[#FF9140]">
                        {i.amountMinor !== null && i.currencyCode
                          ? formatMinorCurrency(i.amountMinor, i.currencyCode, locale)
                          : "Indisponível (catálogo técnico)"}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#969DA6]">Ano / Carroceria</td>
                    {comparison.items.map((i, idx) => (
                      <td key={`yr-${i.itemId}-${idx}`} className="py-2.5 pr-4">
                        {i.modelYear} · {i.bodyStyle ?? "Indisponível"}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#969DA6]">Motor / Potência / Torque</td>
                    {comparison.items.map((i, idx) => (
                      <td key={`pw-${i.itemId}-${idx}`} className="py-2.5 pr-4">
                        {i.fuelType ?? "N/D"} · {i.powerHp ?? "N/D"} hp · {i.torqueNm ?? "N/D"} Nm
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#969DA6]">Consumo Urbano</td>
                    {comparison.items.map((i, idx) => (
                      <td key={`co-${i.itemId}-${idx}`} className="py-2.5 pr-4">
                        {i.urbanConsumptionKmlX10 !== null
                          ? `${(i.urbanConsumptionKmlX10 / 10).toFixed(1)} km/L`
                          : "Indisponível (não inventado)"}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-2.5 pr-4 text-[#969DA6]">TCO Mensal</td>
                    {comparison.items.map((i, idx) => (
                      <td key={`tco-${i.itemId}-${idx}`} className="py-2.5 pr-4">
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
