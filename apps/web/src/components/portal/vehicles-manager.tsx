"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CarFront, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import type { CatalogConfigurationSummary } from "@/components/catalog/catalog-explorer";
import { ExteriorColorSelector } from "@/components/vehicles/exterior-color-selector";
import { formatMileageKm } from "@/lib/format";
import { TradeInsCard } from "@/components/portal/trade-ins-card";
import type { TradeInItem } from "@/components/portal/account-hub";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface PhysicalVehicleItem {
  id: string;
  configurationId: string | null;
  configurationSummary: string | null;
  manufactureYear: number;
  modelYear: number;
  originMarketCode: string;
  saleCountryCode: string;
  steeringPosition: "LHD" | "RHD";
  steeringConversionStatus: string;
  exteriorColor: string | null;
  currentOdometerKm: number | null;
  identifierType: string | null;
  maskedIdentifier: string;
  hasIdentifier?: boolean;
  isIsoStandard: boolean;
  validationStatus: string;
  createdAt: string;
}

export function VehiclesManager({
  initialVehicles,
  configurations,
  initialTradeIns = []
}: {
  initialVehicles: readonly PhysicalVehicleItem[];
  configurations: readonly CatalogConfigurationSummary[];
  initialTradeIns?: readonly TradeInItem[];
}) {
  const tVeh = useTranslations("vehicles");
  const tPortal = useTranslations("portal");
  const locale = useLocale() as SupportedLocale;
  const router = useRouter();

  const [configurationId, setConfigurationId] = useState<string>("");
  const [manufactureYear, setManufactureYear] = useState("2019");
  const [modelYear, setModelYear] = useState("2019");
  const [originMarketCode, setOriginMarketCode] = useState("JP");
  const [saleCountryCode, setSaleCountryCode] = useState("PY");
  const [steeringPosition, setSteeringPosition] = useState("LHD");
  const [conversionStatus, setConversionStatus] = useState("converted_documented");
  const [identifierType, setIdentifierType] = useState("chassis_jdm");
  const [identifierValue, setIdentifierValue] = useState("");
  const [exteriorColor, setExteriorColor] = useState("");
  const [odometerKm, setOdometerKm] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    const trimmedOdo = odometerKm.trim();
    const parsedOdo = Number(trimmedOdo);
    if (!trimmedOdo || !Number.isInteger(parsedOdo) || parsedOdo < 0 || parsedOdo > 2_000_000) {
      setErrorMsg("Informe um hodômetro válido em km (inteiro entre 0 e 2.000.000).");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/vehicles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          configurationId: configurationId || null,
          manufactureYear: Number(manufactureYear),
          modelYear: Number(modelYear),
          originMarketCode,
          saleCountryCode,
          steeringPosition,
          steeringConversionStatus: conversionStatus,
          identifierType,
          identifierValue: identifierValue.trim() || null,
          exteriorColor: exteriorColor.trim() || null,
          currentOdometerKm: parsedOdo
        })
      });

      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          detail?: { message?: string };
        } | null;
        setErrorMsg(body?.detail?.message || "Erro ao registrar unidade física");
        return;
      }

      setIdentifierValue("");
      setExteriorColor("");
      setOdometerKm("");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Badge variant="accent">{tVeh("badge")}</Badge>
            <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">{tVeh("title")}</h1>
            <p className="mt-1 max-w-3xl text-sm text-[#969DA6]">{tVeh("subtitle")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/app/autostudio"
              data-testid="vehicles-autostudio-link"
              className="rounded-lg bg-[#FF6B00] px-3 py-1.5 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
            >
              AutoStudio (Fotos & Showroom)
            </Link>
            <Link href="/app" className="text-xs text-[#FF9140] hover:underline">
              ← {tPortal("backToHub")}
            </Link>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{tVeh("formTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <Select
                label={tVeh("configLabel")}
                value={configurationId}
                onChange={(e) => setConfigurationId(e.target.value)}
                options={[
                  { value: "", label: tVeh("noConfigOption") },
                  ...configurations.map((c) => ({
                    value: c.id,
                    label: `${c.makeName} ${c.modelName} ${c.trimName} (${c.marketCode} · ${c.modelYear})`
                  }))
                ]}
                data-testid="vehicle-config-select"
              />

              <div className="grid grid-cols-2 gap-3">
                <Input
                  label={tVeh("manufactureYearLabel")}
                  type="number"
                  required
                  value={manufactureYear}
                  onChange={(e) => setManufactureYear(e.target.value)}
                  data-testid="vehicle-mfg-year-input"
                />
                <Input
                  label={tVeh("modelYearLabel")}
                  type="number"
                  required
                  value={modelYear}
                  onChange={(e) => setModelYear(e.target.value)}
                  data-testid="vehicle-model-year-input"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Select
                  label={tVeh("originMarketLabel")}
                  value={originMarketCode}
                  onChange={(e) => setOriginMarketCode(e.target.value)}
                  options={[
                    { value: "BR", label: "Brasil (BR)" },
                    { value: "PY", label: "Paraguay (PY)" },
                    { value: "JP", label: "Japan JDM (JP)" }
                  ]}
                  data-testid="vehicle-origin-market-select"
                />
                <Select
                  label={tVeh("saleCountryLabel")}
                  value={saleCountryCode}
                  onChange={(e) => setSaleCountryCode(e.target.value)}
                  options={[
                    { value: "BR", label: "Brasil (BR)" },
                    { value: "PY", label: "Paraguay (PY)" }
                  ]}
                  data-testid="vehicle-sale-country-select"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Select
                  label={tVeh("steeringLabel")}
                  value={steeringPosition}
                  onChange={(e) => setSteeringPosition(e.target.value)}
                  options={[
                    { value: "LHD", label: "LHD (Esquerda)" },
                    { value: "RHD", label: "RHD (Direita)" }
                  ]}
                  data-testid="vehicle-steering-select"
                />
                <Select
                  label={tVeh("conversionLabel")}
                  value={conversionStatus}
                  onChange={(e) => setConversionStatus(e.target.value)}
                  options={[
                    { value: "original", label: tVeh("conversionOriginal") },
                    { value: "converted_documented", label: tVeh("conversionDocumented") },
                    { value: "converted_unverified", label: tVeh("conversionUnverified") }
                  ]}
                  data-testid="vehicle-conversion-select"
                />
              </div>

              <Select
                label={tVeh("identifierTypeLabel")}
                value={identifierType}
                onChange={(e) => setIdentifierType(e.target.value)}
                options={[
                  { value: "vin_iso17", label: "VIN ISO-17 (17 chars)" },
                  { value: "chassis_jdm", label: "Chassi JDM (ex.: NZE161-7012345)" },
                  { value: "chassis_non_standard", label: "Chassi não padronizado" }
                ]}
                data-testid="vehicle-id-type-select"
              />

              <div className="space-y-1">
                <Input
                  label={tVeh("identifierValueLabel")}
                  placeholder="NZE161-7012345"
                  value={identifierValue}
                  onChange={(e) => setIdentifierValue(e.target.value)}
                  data-testid="vehicle-id-value-input"
                />
                <p className="text-[11px] text-[#969DA6]">{tVeh("identifierOptionalHint")}</p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <ExteriorColorSelector
                  label={tVeh("colorLabel")}
                  value={exteriorColor}
                  onChange={setExteriorColor}
                  locale={locale}
                  testId="vehicle-color-select"
                />
                <Input
                  label={tVeh("odometerLabel")}
                  type="number"
                  required
                  min={0}
                  max={2000000}
                  step={1}
                  placeholder="Ex.: 45000"
                  value={odometerKm}
                  onChange={(e) => setOdometerKm(e.target.value)}
                  data-testid="vehicle-odometer-input"
                />
              </div>

              {errorMsg ? (
                <p
                  role="alert"
                  className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-300"
                >
                  {errorMsg}
                </p>
              ) : null}

              <Button
                type="submit"
                variant="primary"
                className="w-full"
                loading={submitting}
                data-testid="vehicle-submit-btn"
              >
                {tVeh("submitBtn")}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{tVeh("listTitle")}</CardTitle>
            <CardDescription>{initialVehicles.length} unidade(s)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {initialVehicles.length === 0 ? (
              <p className="text-xs text-[#969DA6]">{tVeh("emptyList")}</p>
            ) : (
              initialVehicles.map((v) => (
                <div
                  key={v.id}
                  data-testid={`vehicle-item-${v.id}`}
                  className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#F4F5F7]">
                      <CarFront className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                      {v.configurationSummary ?? "Unidade sem vínculo de catálogo"}
                    </span>
                    {v.hasIdentifier === false || v.validationStatus === "pending" ? (
                      <Badge variant="warning">VIN/Chassi pendente</Badge>
                    ) : (
                      <Badge variant="ok">
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                        {v.validationStatus}
                      </Badge>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[#969DA6] tabular-nums">
                    <span>
                      {tVeh("maskedIdLabel")}:{" "}
                      <strong className="font-mono text-[#F4F5F7]">{v.maskedIdentifier}</strong>
                    </span>
                    <span>
                      Fab/Mod: {v.manufactureYear}/{v.modelYear}
                    </span>
                    <span>
                      Origem → Venda: {v.originMarketCode} → {v.saleCountryCode}
                    </span>
                    <span>
                      Direção: {v.steeringPosition} ({v.steeringConversionStatus})
                    </span>
                  </div>
                  {v.currentOdometerKm !== null ? (
                    <p className="text-[#969DA6] tabular-nums">
                      Hodômetro: {formatMileageKm(v.currentOdometerKm, locale)}
                    </p>
                  ) : null}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <TradeInsCard initialTradeIns={initialTradeIns} />
    </div>
  );
}
