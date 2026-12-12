"use client";

import Image from "next/image";
import Link from "next/link";
import { useLocale } from "next-intl";
import { Calculator, MapPin, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import type { MarketplaceListingSummary } from "@/components/marketplace/marketplace-explorer";
import { formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export interface MarketplaceTcoResult {
  currencyCode: "BRL" | "PYG" | "USD";
  horizonMonths: number;
  acquisitionReferenceMinor: number;
  fuelCostMinor: number;
  maintenanceCostMinor: number;
  insuranceCostMinor: number;
  taxCostMinor: number;
  depreciationCostMinor: number;
  totalOwnershipCostMinor: number;
  monthlyAverageMinor: number;
  excludesPurchasePriceFromSum: boolean;
  assumptions: string[];
  missingInputs: string[];
  disclaimer: string;
}

export interface MarketplaceListingDetailPayload {
  summary: MarketplaceListingSummary;
  description: string;
  exchangeNotes: string | null;
  conditionSummary: string;
  hasServiceRecords: boolean;
  declaredAnnualInsuranceMinor: number | null;
  locationNotice: string;
  steeringPosition: string;
  steeringConversionStatus: string;
  media: Array<{
    id: string;
    mediaVersionId: string;
    sortOrder: number;
    isCover: boolean;
    isVirtualEnvironment: boolean;
    plateAnonymized: boolean;
    url: string;
  }>;
  specifications: Array<{
    fieldKey: string;
    category: string;
    valueNormalized: string | null;
    normalizedUnit: string | null;
    availability: "available" | "unavailable";
    sourceName: string;
  }>;
  initialTco: MarketplaceTcoResult;
}

export function ListingDetailView({ detail }: { detail: MarketplaceListingDetailPayload }) {
  const locale = useLocale() as SupportedLocale;
  const s = detail.summary;

  const [tco, setTco] = useState<MarketplaceTcoResult>(detail.initialTco);
  const [monthlyKm, setMonthlyKm] = useState("1500");
  const [horizonMonths, setHorizonMonths] = useState("36");
  const [annualInsurance, setAnnualInsurance] = useState(
    detail.declaredAnnualInsuranceMinor !== null
      ? String(detail.declaredAnnualInsuranceMinor)
      : "420000"
  );
  const [busyTco, setBusyTco] = useState(false);

  async function handleRecalculateTco(event: FormEvent) {
    event.preventDefault();
    setBusyTco(true);
    try {
      const res = await fetch("/api/marketplace/tco", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountMinor: s.amountMinor,
          currencyCode: s.currencyCode,
          monthlyKm: Number(monthlyKm),
          horizonMonths: Number(horizonMonths),
          consumptionKmlX10: s.urbanConsumptionKmlX10,
          annualInsuranceMinor: annualInsurance.trim() ? Number(annualInsurance) : null
        })
      });
      if (res.ok) {
        setTco((await res.json()) as MarketplaceTcoResult);
      }
    } finally {
      setBusyTco(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/marketplace" className="text-xs text-[#FF9140] hover:underline">
          ← Voltar para o Marketplace
        </Link>
        <Link
          href={`/compare?listing=${encodeURIComponent(s.id)}&config=cfg-gwm-haval-h6-br-2024-phev34`}
          data-testid="detail-compare-btn"
          className="rounded-lg border border-[#363B42] bg-[#282C31] px-3 py-1.5 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF6B00]"
        >
          Comparar com Catálogo
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card className="min-w-0 overflow-hidden">
            <CardHeader>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="accent">{s.sellerProfileType}</Badge>
                    <Badge variant="default">Mercado origem: {s.originMarketCode}</Badge>
                    {s.acceptsExchange ? <Badge variant="ok">Aceita permuta</Badge> : null}
                  </div>
                  <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">{s.title}</h1>
                  <p className="text-sm text-[#969DA6]">{detail.description}</p>
                </div>
                <p className="text-2xl font-extrabold text-[#FF9140] tabular-nums">
                  {formatMinorCurrency(s.amountMinor, s.currencyCode, locale)}
                </p>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {detail.media.map((m) => (
                  <div
                    key={m.id}
                    className="space-y-1.5 rounded-lg border border-[#363B42] bg-[#1C1F23] p-2.5"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <Badge variant={m.isVirtualEnvironment ? "accent" : "default"}>
                        {m.isVirtualEnvironment ? "Ambiente virtual" : "Foto anonimizada"}
                      </Badge>
                      <span className="text-[#969DA6]">
                        Placa oculta: {m.plateAnonymized ? "Sim" : "N/A"}
                      </span>
                    </div>
                    <div className="relative aspect-[16/10] w-full overflow-hidden rounded bg-[#121416]">
                      <Image
                        src={`/api/marketplace/media/${encodeURIComponent(m.mediaVersionId)}`}
                        alt={s.title}
                        fill
                        unoptimized
                        className="object-contain"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#363B42] bg-[#1C1F23] p-4 text-xs sm:grid-cols-2">
                <p className="flex items-center gap-1.5 text-[#F4F5F7]">
                  <MapPin className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                  {s.city} ({s.regionLabel})
                </p>
                <p className="flex items-center gap-1.5 text-[#F4F5F7]">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  Identificador mascarado: <strong>{s.maskedIdentifier}</strong>
                </p>
                <p className="text-[#969DA6] sm:col-span-2">{detail.locationNotice}</p>
                <p className="text-[#969DA6] sm:col-span-2">
                  Direção: {detail.steeringPosition} ({detail.steeringConversionStatus}) ·{" "}
                  {detail.conditionSummary}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0 overflow-hidden">
            <CardHeader>
              <CardTitle>Ficha Técnica com Proveniência (Vehicle Master)</CardTitle>
              <CardDescription>
                Campos ausentes exibem Indisponível (não inventado)
              </CardDescription>
            </CardHeader>
            <CardContent>
              {detail.specifications.length === 0 ? (
                <p className="text-xs text-[#969DA6]">
                  Unidade sem configuração técnica do catálogo vinculada (dados não inventados).
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {detail.specifications.map((sp) => (
                    <div
                      key={`${sp.fieldKey}-${sp.sourceName}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] px-3 py-2 text-xs"
                    >
                      <span className="text-[#969DA6]">{sp.fieldKey}</span>
                      <span className="font-semibold text-[#F4F5F7] tabular-nums">
                        {sp.availability === "available" && sp.valueNormalized
                          ? `${sp.valueNormalized} ${sp.normalizedUnit ?? ""}`
                          : "Indisponível (não inventado)"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Coluna TCO */}
        <div className="min-w-0 space-y-6">
          <Card className="min-w-0 overflow-hidden" data-testid="listing-tco-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calculator className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                Calculadora TCO (Sem Duplicidade)
              </CardTitle>
              <CardDescription>{tco.disclaimer}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <form onSubmit={handleRecalculateTco} className="space-y-3">
                <Input
                  label="Quilometragem mensal (km)"
                  type="number"
                  min="100"
                  max="20000"
                  value={monthlyKm}
                  onChange={(e) => setMonthlyKm(e.target.value)}
                  data-testid="tco-monthly-km-input"
                />
                <Input
                  label="Horizonte (meses)"
                  type="number"
                  min="1"
                  max="120"
                  value={horizonMonths}
                  onChange={(e) => setHorizonMonths(e.target.value)}
                  data-testid="tco-horizon-input"
                />
                <Input
                  label="Seguro anual informado (unidade mínima)"
                  type="number"
                  min="0"
                  value={annualInsurance}
                  onChange={(e) => setAnnualInsurance(e.target.value)}
                  data-testid="tco-insurance-input"
                />
                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  loading={busyTco}
                  data-testid="tco-recalculate-btn"
                >
                  Recalcular TCO
                </Button>
              </form>

              <div
                data-testid="tco-breakdown"
                className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3 tabular-nums"
              >
                <div className="flex justify-between">
                  <span className="text-[#969DA6]">Combustível ({tco.horizonMonths}m)</span>
                  <strong className="text-[#F4F5F7]">
                    {formatMinorCurrency(tco.fuelCostMinor, tco.currencyCode, locale)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#969DA6]">Manutenção estimada</span>
                  <strong className="text-[#F4F5F7]">
                    {formatMinorCurrency(tco.maintenanceCostMinor, tco.currencyCode, locale)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#969DA6]">Seguro</span>
                  <strong className="text-[#F4F5F7]">
                    {formatMinorCurrency(tco.insuranceCostMinor, tco.currencyCode, locale)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#969DA6]">Impostos</span>
                  <strong className="text-[#F4F5F7]">
                    {formatMinorCurrency(tco.taxCostMinor, tco.currencyCode, locale)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#969DA6]">Depreciação</span>
                  <strong className="text-[#F4F5F7]">
                    {formatMinorCurrency(tco.depreciationCostMinor, tco.currencyCode, locale)}
                  </strong>
                </div>
                <div className="flex justify-between border-t border-[#363B42] pt-2 text-sm">
                  <span className="font-semibold text-[#F4F5F7]">Total TCO (sem compra)</span>
                  <strong className="text-[#FF9140]" data-testid="tco-total-value">
                    {formatMinorCurrency(tco.totalOwnershipCostMinor, tco.currencyCode, locale)}
                  </strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#969DA6]">Média mensal</span>
                  <strong className="text-[#F4F5F7]">
                    {formatMinorCurrency(tco.monthlyAverageMinor, tco.currencyCode, locale)}
                  </strong>
                </div>
              </div>

              {tco.missingInputs.length > 0 ? (
                <p className="text-[11px] text-[#969DA6]">
                  Campos ausentes no cálculo: {tco.missingInputs.join("; ")}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
