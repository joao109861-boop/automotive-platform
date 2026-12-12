"use client";

import Image from "next/image";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Calculator, Handshake, Lock, MapPin, PhoneCall, Repeat, ShieldCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { CurrencyCode, SupportedLocale } from "@automotive-platform/types";
import type { MarketplaceListingSummary } from "@/components/marketplace/marketplace-explorer";
import type { TradeInItem } from "@/components/portal/account-hub";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import { formatMinorCurrency, formatMinorToMajorInput, parseMajorToMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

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
  organizationId?: string | null;
  proSellerUserId?: string | null;
  offersEnabled?: boolean;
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

interface FinancingSimulationResult {
  currencyCode: CurrencyCode;
  vehiclePriceMinor: number;
  downPaymentMinor: number;
  financedAmountMinor: number;
  months: number;
  monthlyInterestRatePct: number;
  monthlyPaymentMinor: number;
  totalPaidMinor: number;
  totalInterestMinor: number;
  isPureMathSimulation: boolean;
  disclaimer: string;
}

export function ListingDetailView({
  detail,
  isAuthenticated = false,
  userVehicles = [],
  userTradeIns = [],
  canSubmitFormalOffer = false
}: {
  detail: MarketplaceListingDetailPayload;
  isAuthenticated?: boolean;
  userVehicles?: readonly PhysicalVehicleItem[];
  userTradeIns?: readonly TradeInItem[];
  canSubmitFormalOffer?: boolean;
}) {
  const tCad = useTranslations("cadastros");
  const locale = useLocale() as SupportedLocale;
  const s = detail.summary;

  useEffect(() => {
    void fetch("/api/analytics/listing-events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ listingId: s.id, eventType: "view", sourceChannel: "web" })
    }).catch(() => undefined);
  }, [s.id]);

  const [tco, setTco] = useState<MarketplaceTcoResult>(detail.initialTco);
  const [monthlyKm, setMonthlyKm] = useState("1500");
  const [horizonMonths, setHorizonMonths] = useState("36");
  const [annualInsurance, setAnnualInsurance] = useState(
    detail.declaredAnnualInsuranceMinor !== null
      ? String(detail.declaredAnnualInsuranceMinor)
      : "420000"
  );
  const [busyTco, setBusyTco] = useState(false);

  // Etapa 07 + Marco 1 — Ofertas (exige identity_verified), Permuta, WhatsApp (sem chat interno) e Simulador Matemático
  const [offerAmount, setOfferAmount] = useState(String(Math.max(1000, s.amountMinor - 200000)));
  const [offerMessage, setOfferMessage] = useState("");
  const [offerBanner, setOfferBanner] = useState<string | null>(null);
  const [exchangeVehicleId, setExchangeVehicleId] = useState(userVehicles[0]?.id ?? "");
  const [selectedTradeInId, setSelectedTradeInId] = useState(userTradeIns[0]?.id ?? "");
  const [exchangeSummary, setExchangeSummary] = useState("");
  const [exchangeDiff, setExchangeDiff] = useState("");
  const [exchangeBanner, setExchangeBanner] = useState<string | null>(null);
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);
  const [commError, setCommError] = useState<string | null>(null);
  const [commBusy, setCommBusy] = useState<string | null>(null);

  const [downPaymentMajor, setDownPaymentMajor] = useState(() =>
    formatMinorToMajorInput(Math.round(s.amountMinor * 0.2), s.currencyCode)
  );
  const [simMonths, setSimMonths] = useState("48");
  const [simRatePct, setSimRatePct] = useState("1.49");
  const [financingResult, setFinancingResult] = useState<FinancingSimulationResult | null>(null);
  const [busyFinancing, setBusyFinancing] = useState(false);

  async function handleSubmitOffer(event: FormEvent) {
    event.preventDefault();
    setCommBusy("offer");
    setCommError(null);
    setOfferBanner(null);
    try {
      const res = await fetch("/api/commercial/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId: s.id,
          amountMinor: Number(offerAmount),
          currencyCode: s.currencyCode,
          message: offerMessage.trim() || null
        })
      });
      const body = (await res.json().catch(() => null)) as {
        id?: string;
        negotiationRuleNotice?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !body?.id) {
        setCommError(body?.detail?.message ?? "Faça login como interessado para enviar oferta.");
        return;
      }
      setOfferBanner(
        `Oferta registrada (${body.id.slice(0, 8)}). ${body.negotiationRuleNotice ?? ""}`
      );
      setOfferMessage("");
    } finally {
      setCommBusy(null);
    }
  }

  async function handleSubmitExchange(event: FormEvent) {
    event.preventDefault();
    setCommBusy("exchange");
    setCommError(null);
    setExchangeBanner(null);
    const chosenTradeIn = userTradeIns.find((t) => t.id === selectedTradeInId);
    const finalSummary = exchangeSummary.trim() || chosenTradeIn?.title || "";
    try {
      const res = await fetch("/api/commercial/exchanges/proposals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetListingId: s.id,
          offeredVehicleId: exchangeVehicleId || chosenTradeIn?.vehicleId || null,
          offeredSummary: finalSummary,
          cashDifferenceMinor: exchangeDiff.trim() ? Number(exchangeDiff) : null,
          currencyCode: s.currencyCode
        })
      });
      const body = (await res.json().catch(() => null)) as {
        id?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !body?.id) {
        setCommError(
          body?.detail?.message ?? "Faça login para enviar uma proposta de permuta."
        );
        return;
      }
      setExchangeBanner(`Proposta de permuta registrada (${body.id.slice(0, 8)}).`);
      setExchangeSummary("");
    } finally {
      setCommBusy(null);
    }
  }

  async function handleSimulateFinancing(event: FormEvent) {
    event.preventDefault();
    setBusyFinancing(true);
    setCommError(null);
    try {
      const downMinor = downPaymentMajor.trim()
        ? (parseMajorToMinorCurrency(downPaymentMajor, s.currencyCode) ?? 0)
        : 0;
      const res = await fetch("/api/marketplace/financing/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listingId: s.id,
          vehiclePriceMinor: s.amountMinor,
          downPaymentMinor: downMinor,
          months: Number(simMonths),
          monthlyInterestRatePct: Number(simRatePct),
          currencyCode: s.currencyCode
        })
      });
      const body = (await res.json().catch(() => null)) as
        | (FinancingSimulationResult & { detail?: { message?: string } })
        | null;
      if (!res.ok || !body) {
        setCommError(body?.detail?.message ?? "Não foi possível simular financiamento.");
        return;
      }
      setFinancingResult(body);
    } finally {
      setBusyFinancing(false);
    }
  }

  async function handleWhatsAppClick() {
    setCommBusy("wa");
    setCommError(null);
    try {
      const res = await fetch(
        `/api/commercial/listings/${encodeURIComponent(s.id)}/whatsapp-click`,
        { method: "POST" }
      );
      if (res.ok) {
        const data = (await res.json()) as { whatsappUrl: string };
        setWhatsappUrl(data.whatsappUrl);
      } else {
        setCommError("Entre na sua conta para liberar o contato via WhatsApp.");
      }
    } finally {
      setCommBusy(null);
    }
  }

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

          <Card className="min-w-0 overflow-hidden" data-testid="listing-commercial-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Handshake className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                Mesa de Negócios, Permuta & Contato
              </CardTitle>
              <CardDescription>
                Envio simples de ofertas (sem contraproposta, leilão ou aceite automático).
                Limiar do vendedor é estritamente privado.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              {detail.organizationId ? (
                <Link
                  href={`/dealers/${encodeURIComponent(detail.organizationId)}`}
                  data-testid="listing-dealer-storefront-link"
                  className="inline-flex w-full items-center justify-center rounded-lg border border-[#454C55] px-3 py-2 text-xs font-medium text-[#FF9140] hover:border-[#FF9140]"
                >
                  Ver vitrine da loja / concessionária
                </Link>
              ) : detail.proSellerUserId ? (
                <Link
                  href={`/sellers/${encodeURIComponent(detail.proSellerUserId)}`}
                  data-testid="listing-pro-profile-link"
                  className="inline-flex w-full items-center justify-center rounded-lg border border-[#454C55] px-3 py-2 text-xs font-medium text-[#FF9140] hover:border-[#FF9140]"
                >
                  Ver perfil do vendedor PRO
                </Link>
              ) : null}

              {!isAuthenticated ? (
                <div
                  data-testid="guest-listing-gate"
                  className="space-y-3 rounded-lg border border-[#FF6B00]/50 bg-[#1C1F23] p-4"
                >
                  <p className="flex items-center gap-2 font-semibold text-[#F4F5F7]">
                    <Lock className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                    Ações exclusivas para cadastrados
                  </p>
                  <p className="text-[#969DA6]">{tCad("guestListingNotice")}</p>
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/auth/login?next=${encodeURIComponent(`/marketplace/${s.id}`)}`}
                      data-testid="guest-login-cta"
                      className="inline-flex h-8 items-center rounded-md bg-[#FF6B00] px-3 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
                    >
                      Entrar na conta
                    </Link>
                    <Link
                      href={`/auth/register?next=${encodeURIComponent(`/marketplace/${s.id}`)}`}
                      className="inline-flex h-8 items-center rounded-md border border-[#454C55] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
                    >
                      Criar conta
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  {commError ? (
                    <p
                      role="alert"
                      data-testid="commercial-detail-error"
                      className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-2.5 text-rose-200"
                    >
                      {commError}
                    </p>
                  ) : null}

                  <div className="space-y-2.5 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3">
                    <p className="flex items-center gap-1.5 font-semibold text-[#F4F5F7]">
                      <PhoneCall className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                      Contato Direto via WhatsApp
                    </p>
                    <p className="text-[11px] text-[#969DA6]">
                      Comunicação externa exclusivamente via WhatsApp (sem chat interno). O clique
                      registra intenção de contato.
                    </p>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      className="w-full"
                      loading={commBusy === "wa"}
                      onClick={() => void handleWhatsAppClick()}
                      data-testid="whatsapp-click-btn"
                    >
                      <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                      Gerar link WhatsApp (rastreado)
                    </Button>
                    {whatsappUrl ? (
                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noreferrer"
                        data-testid="whatsapp-tracked-link"
                        className="block truncate text-[11px] text-[#FF9140] underline"
                      >
                        {whatsappUrl}
                      </a>
                    ) : null}
                  </div>

                  <form
                    onSubmit={handleSubmitOffer}
                    className="space-y-2.5 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                  >
                    <p className="font-semibold text-[#F4F5F7]">Proposta Formal (Oferta Simples)</p>
                    {!canSubmitFormalOffer ? (
                      <div
                        data-testid="offer-identity-required-banner"
                        className="space-y-1.5 rounded border border-amber-500/40 bg-amber-950/20 p-2.5 text-[11px] text-amber-200"
                      >
                        <p>
                          Proposta financeira formal exige verificação de identidade pessoal
                          aprovada.
                        </p>
                        <Link href="/app" className="font-semibold text-[#FF9140] underline">
                          Verificar identidade pessoal em Minha Conta →
                        </Link>
                      </div>
                    ) : null}
                    <Input
                      label={`Valor da oferta (${s.currencyCode} · unidade mínima)`}
                      type="number"
                      min="1"
                      value={offerAmount}
                      onChange={(e) => setOfferAmount(e.target.value)}
                      data-testid="offer-amount-input"
                      required
                    />
                    <Input
                      label="Observação ao vendedor (opcional)"
                      value={offerMessage}
                      onChange={(e) => setOfferMessage(e.target.value)}
                      placeholder="Ex.: Pagamento externo após vistoria."
                      data-testid="offer-message-input"
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      className="w-full"
                      loading={commBusy === "offer"}
                      data-testid="offer-submit-btn"
                    >
                      Enviar oferta simples
                    </Button>
                    {offerBanner ? (
                      <p data-testid="offer-success-banner" className="text-[11px] text-emerald-300">
                        {offerBanner}
                      </p>
                    ) : null}
                  </form>

                  {s.acceptsExchange ? (
                    <form
                      onSubmit={handleSubmitExchange}
                      className="space-y-2.5 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                    >
                      <p className="flex items-center gap-1.5 font-semibold text-[#F4F5F7]">
                        <Repeat className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                        Propor Permuta
                      </p>
                      {userTradeIns.length > 0 ? (
                        <Select
                          label="Usar veículo de troca salvo"
                          value={selectedTradeInId}
                          onChange={(e) => setSelectedTradeInId(e.target.value)}
                          data-testid="exchange-tradein-select"
                          options={[
                            { value: "", label: "Selecionar manualmente" },
                            ...userTradeIns.map((t) => ({
                              value: t.id,
                              label: `${t.title} (${t.modelYear})`
                            }))
                          ]}
                        />
                      ) : null}
                      {userVehicles.length > 0 ? (
                        <Select
                          label="Vincular unidade da minha garagem (opcional)"
                          value={exchangeVehicleId}
                          onChange={(e) => setExchangeVehicleId(e.target.value)}
                          data-testid="exchange-vehicle-select"
                          options={[
                            { value: "", label: "Informar apenas resumo textual" },
                            ...userVehicles.map((v) => ({
                              value: v.id,
                              label: `${v.modelYear} · ${v.maskedIdentifier} (${v.originMarketCode})`
                            }))
                          ]}
                        />
                      ) : null}
                      <Input
                        label="Veículo proposto na troca"
                        value={exchangeSummary}
                        onChange={(e) => setExchangeSummary(e.target.value)}
                        placeholder="Ex.: Corolla Cross XRE 2022 + volta"
                        data-testid="exchange-summary-input"
                        required={!selectedTradeInId}
                      />
                      <Input
                        label={`Volta estimada (${s.currencyCode}, opcional)`}
                        type="number"
                        value={exchangeDiff}
                        onChange={(e) => setExchangeDiff(e.target.value)}
                        data-testid="exchange-diff-input"
                      />
                      <Button
                        type="submit"
                        variant="secondary"
                        size="sm"
                        className="w-full"
                        loading={commBusy === "exchange"}
                        data-testid="exchange-submit-btn"
                      >
                        Enviar proposta de permuta
                      </Button>
                      {exchangeBanner ? (
                        <p
                          data-testid="exchange-success-banner"
                          className="text-[11px] text-emerald-300"
                        >
                          {exchangeBanner}
                        </p>
                      ) : null}
                    </form>
                  ) : null}

                  <div
                    data-testid="financing-simulator-card"
                    className="space-y-2.5 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                  >
                    <p className="flex items-center gap-1.5 font-semibold text-[#F4F5F7]">
                      <Calculator className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                      {tCad("financingTitle")}
                    </p>
                    <p className="text-[11px] text-[#969DA6]">{tCad("financingDisclaimer")}</p>
                    <form onSubmit={handleSimulateFinancing} className="space-y-2">
                      <Input
                        label={`Entrada (${s.currencyCode})`}
                        value={downPaymentMajor}
                        onChange={(e) => setDownPaymentMajor(e.target.value)}
                        data-testid="financing-downpayment-input"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          label="Parcelas (meses)"
                          type="number"
                          min="6"
                          max="84"
                          value={simMonths}
                          onChange={(e) => setSimMonths(e.target.value)}
                          data-testid="financing-months-input"
                        />
                        <Input
                          label="Juros a.m. (%)"
                          type="number"
                          step="0.01"
                          min="0"
                          max="10"
                          value={simRatePct}
                          onChange={(e) => setSimRatePct(e.target.value)}
                          data-testid="financing-rate-input"
                        />
                      </div>
                      <Button
                        type="submit"
                        variant="secondary"
                        size="sm"
                        className="w-full"
                        loading={busyFinancing}
                        data-testid="financing-submit-btn"
                      >
                        Simular parcelas
                      </Button>
                    </form>
                    {financingResult ? (
                      <div
                        data-testid="financing-result-box"
                        className="space-y-1 rounded border border-[#FF6B00]/40 bg-[#121416] p-2.5 text-[11px] tabular-nums"
                      >
                        <div className="flex justify-between">
                          <span className="text-[#969DA6]">Valor financiado</span>
                          <strong>
                            {formatMinorCurrency(
                              financingResult.financedAmountMinor,
                              financingResult.currencyCode,
                              locale
                            )}
                          </strong>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#969DA6]">
                            {financingResult.months}x estimadas
                          </span>
                          <strong className="text-[#FF9140]">
                            {formatMinorCurrency(
                              financingResult.monthlyPaymentMinor,
                              financingResult.currencyCode,
                              locale
                            )}
                          </strong>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
