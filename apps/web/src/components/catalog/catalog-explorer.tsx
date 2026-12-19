"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowLeftRight, Cpu, FileCheck2, Gauge, Search } from "lucide-react";
import { useCompare } from "@/components/compare-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/states";

export interface CatalogConfigurationSummary {
  id: string;
  makeName: string;
  makeSlug: string;
  modelName: string;
  generationName: string;
  modelYear: number;
  marketCode: string;
  trimName: string;
  bodyStyle: string;
  steeringDefault: "LHD" | "RHD";
  engineCode: string;
  fuelType: string;
  powerHp: number | null;
  torqueNm: number | null;
  transmissionType: string;
  drivetrain: string;
}

export interface CatalogSpecificationItem {
  fieldKey: string;
  valueRaw: string | null;
  rawUnit: string | null;
  valueNormalized: string | null;
  normalizedUnit: string | null;
  availability: "available" | "unavailable";
  sourceName: string;
  sourceType: string;
  licenseStatus: string;
  confidence: string;
  evidenceRef: string;
  observedAt: string;
  isEditorialOverride: boolean;
}

export interface CatalogConfigurationDetail extends CatalogConfigurationSummary {
  displacementCc: number | null;
  powerKwX10: number | null;
  urbanConsumptionKmlX10: number | null;
  highwayConsumptionKmlX10: number | null;
  rangeKm: number | null;
  lengthMm: number | null;
  widthMm: number | null;
  heightMm: number | null;
  wheelbaseMm: number | null;
  curbWeightKg: number | null;
  payloadKg: number | null;
  towingCapacityKg: number | null;
  equipment: string[];
  safety: string[];
  options: string[];
  specifications: CatalogSpecificationItem[];
}

export function CatalogExplorer({
  initialConfigurations,
  markets
}: {
  initialConfigurations: readonly CatalogConfigurationSummary[];
  markets: ReadonlyArray<{ code: string; name: string }>;
}) {
  const tCat = useTranslations("catalog");
  const tCommon = useTranslations("common");
  const { isInCompare, toggleCompareItem } = useCompare();

  const [marketFilter, setMarketFilter] = useState("ALL");
  const [fuelFilter, setFuelFilter] = useState("ALL");
  const [query, setQuery] = useState("");
  const [selectedDetail, setSelectedDetail] = useState<CatalogConfigurationDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const uniqueFuels = useMemo(
    () => Array.from(new Set(initialConfigurations.map((c) => c.fuelType))).sort(),
    [initialConfigurations]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialConfigurations.filter((c) => {
      if (marketFilter !== "ALL" && c.marketCode !== marketFilter) return false;
      if (fuelFilter !== "ALL" && c.fuelType !== fuelFilter) return false;
      if (q) {
        const hay = `${c.makeName} ${c.modelName} ${c.trimName} ${c.generationName} ${c.engineCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [initialConfigurations, marketFilter, fuelFilter, query]);

  async function openDetail(configId: string) {
    setLoadingDetail(true);
    try {
      const res = await fetch(`/api/catalog/configurations/${encodeURIComponent(configId)}`);
      if (res.ok) {
        const detail = (await res.json()) as CatalogConfigurationDetail;
        setSelectedDetail(detail);
      }
    } finally {
      setLoadingDetail(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <Badge variant="accent">{tCat("badge")}</Badge>
        <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7] sm:text-3xl">{tCat("title")}</h1>
        <p className="mt-1 max-w-3xl text-sm text-[#969DA6]">{tCat("subtitle")}</p>

        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-[#363B42] pt-4 sm:grid-cols-3">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={tCat("searchPlaceholder")}
            aria-label={tCat("searchPlaceholder")}
            iconLeft={<Search className="h-4 w-4" />}
            data-testid="catalog-search-input"
          />
          <Select
            label={tCat("marketLabel")}
            value={marketFilter}
            onChange={(e) => setMarketFilter(e.target.value)}
            options={[
              { value: "ALL", label: tCat("marketAll") },
              ...markets.map((m) => ({ value: m.code, label: `${m.name} (${m.code})` }))
            ]}
            data-testid="catalog-market-select"
          />
          <Select
            label={tCat("fuelLabel")}
            value={fuelFilter}
            onChange={(e) => setFuelFilter(e.target.value)}
            options={[
              { value: "ALL", label: tCat("fuelAll") },
              ...uniqueFuels.map((f) => ({ value: f, label: f }))
            ]}
          />
        </div>
      </section>

      {filtered.length === 0 ? (
        <EmptyState
          title={tCat("emptyTitle")}
          description={tCat("emptyDescription")}
          actionLabel={tCommon("clearFilters")}
          onAction={() => {
            setMarketFilter("ALL");
            setFuelFilter("ALL");
            setQuery("");
          }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((cfg) => (
            <Card key={cfg.id} data-testid={`catalog-card-${cfg.id}`}>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="accent">
                    {cfg.marketCode} · {cfg.steeringDefault}
                  </Badge>
                  <Badge>{cfg.modelYear}</Badge>
                </div>
                <CardTitle className="mt-2">
                  {cfg.makeName} {cfg.modelName}
                </CardTitle>
                <CardDescription>
                  {cfg.trimName} · {cfg.generationName}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs text-[#969DA6]">
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3 tabular-nums">
                  <div>
                    <p>{tCat("powerLabel")}</p>
                    <p className="font-semibold text-[#F4F5F7]">
                      {cfg.powerHp !== null ? `${cfg.powerHp} hp` : tCommon("noData")}
                    </p>
                  </div>
                  <div>
                    <p>{tCat("torqueLabel")}</p>
                    <p className="font-semibold text-[#F4F5F7]">
                      {cfg.torqueNm !== null ? `${cfg.torqueNm} Nm` : tCommon("noData")}
                    </p>
                  </div>
                  <div>
                    <p>Motor</p>
                    <p className="font-mono text-[#F4F5F7]">{cfg.engineCode}</p>
                  </div>
                  <div>
                    <p>Transmissão</p>
                    <p className="font-semibold text-[#F4F5F7]">
                      {cfg.transmissionType} · {cfg.drivetrain}
                    </p>
                  </div>
                </div>

                <div className="flex gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    className="flex-1"
                    loading={loadingDetail}
                    onClick={() => openDetail(cfg.id)}
                    data-testid={`view-specs-${cfg.id}`}
                    iconLeft={<FileCheck2 className="h-4 w-4" aria-hidden="true" />}
                  >
                    {tCat("viewSpecsBtn")}
                  </Button>
                  <Button
                    type="button"
                    variant={isInCompare("catalog_configuration", cfg.id) ? "primary" : "secondary"}
                    size="sm"
                    onClick={() =>
                      toggleCompareItem({
                        itemType: "catalog_configuration",
                        itemId: cfg.id,
                        title: `${cfg.makeName} ${cfg.modelName} ${cfg.trimName}`,
                        subtitle: `${cfg.marketCode} · ${cfg.modelYear}`
                      })
                    }
                    data-testid={`catalog-compare-${cfg.id}`}
                    aria-label={
                      isInCompare("catalog_configuration", cfg.id)
                        ? "Remover da comparação"
                        : "Adicionar à comparação"
                    }
                    title={
                      isInCompare("catalog_configuration", cfg.id)
                        ? "Na comparação (clique para remover)"
                        : "Adicionar à comparação"
                    }
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={Boolean(selectedDetail)}
        onClose={() => setSelectedDetail(null)}
        title={
          selectedDetail
            ? `${selectedDetail.makeName} ${selectedDetail.modelName} ${selectedDetail.trimName}`
            : ""
        }
        description={
          selectedDetail
            ? `${selectedDetail.marketCode} (${selectedDetail.steeringDefault}) · ${selectedDetail.modelYear} · ${selectedDetail.generationName}`
            : undefined
        }
        closeLabel={tCommon("close")}
      >
        {selectedDetail ? (
          <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1 text-xs">
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#363B42] bg-[#282C31] p-3 tabular-nums sm:grid-cols-3">
              <div>
                <p className="text-[#969DA6]">{tCat("powerLabel")}</p>
                <p className="font-semibold text-[#F4F5F7]">
                  <Cpu className="mr-1 inline h-3 w-3 text-[#FF9140]" aria-hidden="true" />
                  {selectedDetail.powerHp !== null ? `${selectedDetail.powerHp} hp` : tCommon("noData")}
                </p>
              </div>
              <div>
                <p className="text-[#969DA6]">Consumo urbano</p>
                <p className="font-semibold text-[#F4F5F7]">
                  <Gauge className="mr-1 inline h-3 w-3 text-[#FF9140]" aria-hidden="true" />
                  {selectedDetail.urbanConsumptionKmlX10 !== null
                    ? `${(selectedDetail.urbanConsumptionKmlX10 / 10).toFixed(1)} km/L`
                    : tCat("unavailableBadge")}
                </p>
              </div>
              <div>
                <p className="text-[#969DA6]">Reboque</p>
                <p className="font-semibold text-[#F4F5F7]">
                  {selectedDetail.towingCapacityKg !== null
                    ? `${selectedDetail.towingCapacityKg} kg`
                    : tCat("unavailableBadge")}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-[#363B42]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#363B42] bg-[#282C31] text-[#969DA6]">
                    <th className="px-3 py-2">{tCat("specTableField")}</th>
                    <th className="px-3 py-2">{tCat("specTableValue")}</th>
                    <th className="px-3 py-2">{tCat("specTableSource")}</th>
                    <th className="px-3 py-2">{tCat("specTableStatus")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#363B42] tabular-nums">
                  {selectedDetail.specifications.map((spec) => (
                    <tr key={`${spec.fieldKey}-${spec.evidenceRef}`}>
                      <td className="px-3 py-2 font-mono text-[#F4F5F7]">{spec.fieldKey}</td>
                      <td className="px-3 py-2 text-[#F4F5F7]">
                        {spec.availability === "available" && spec.valueNormalized !== null
                          ? `${spec.valueNormalized} ${spec.normalizedUnit ?? ""}`
                          : "—"}
                      </td>
                      <td className="px-3 py-2 text-[#969DA6]">
                        <div>{spec.sourceName}</div>
                        <div className="font-mono text-[10px]">{spec.evidenceRef}</div>
                      </td>
                      <td className="px-3 py-2">
                        {spec.availability === "unavailable" ? (
                          <Badge variant="warning">{tCat("unavailableBadge")}</Badge>
                        ) : spec.isEditorialOverride ? (
                          <Badge variant="accent">{tCat("editorialBadge")}</Badge>
                        ) : (
                          <Badge variant="ok">{tCat("availableBadge")}</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end border-t border-[#363B42] pt-3">
              <Button
                type="button"
                variant={
                  isInCompare("catalog_configuration", selectedDetail.id) ? "secondary" : "primary"
                }
                size="sm"
                onClick={() =>
                  toggleCompareItem({
                    itemType: "catalog_configuration",
                    itemId: selectedDetail.id,
                    title: `${selectedDetail.makeName} ${selectedDetail.modelName} ${selectedDetail.trimName}`,
                    subtitle: `${selectedDetail.marketCode} · ${selectedDetail.modelYear}`
                  })
                }
                iconLeft={<ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />}
              >
                {isInCompare("catalog_configuration", selectedDetail.id)
                  ? "Remover da comparação"
                  : "Adicionar à comparação"}
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
