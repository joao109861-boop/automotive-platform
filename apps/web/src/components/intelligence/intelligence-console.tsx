"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { Bot, Calculator, Gauge, Search, ShieldCheck, Star } from "lucide-react";
import type { CurrencyCode, SupportedLocale } from "@automotive-platform/types";
import { formatMinorCurrency, parseMajorToMinorCurrency } from "@/lib/format";
import {
  AutoTradePanel,
  type AutoTradeEvaluationPayload
} from "@/components/intelligence/autotrade-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface MarketIntelligencePayload {
  tier: "GUEST" | "INDIVIDUAL" | "PROFESSIONAL";
  countryCode: string | null;
  make: string | null;
  model: string | null;
  currencyCode: CurrencyCode;
  activeSupplyCount: number;
  uniqueInterestedUsers: number | null;
  ipdValue: number | null;
  ipdStatus: "no_supply" | "high_demand" | "balanced" | "high_supply";
  sampleCount: number;
  insufficientData: boolean;
  avgPriceMinor: number | null;
  minPriceMinor: number | null;
  maxPriceMinor: number | null;
  tierNotice: string;
  breakdown: Array<{
    countryCode: string;
    make: string;
    supplyCount: number;
    avgPriceMinor: number | null;
    currencyCode: string;
  }>;
}

export interface AcquisitionEvalPayload {
  vehicleTitle: string;
  currencyCode: CurrencyCode;
  askingPriceMinor: number;
  holdingCostTotalMinor: number;
  totalAcquisitionCostMinor: number;
  estimatedMarketResaleMinor: number;
  estimatedNetProfitMinor: number;
  estimatedMarginPct: number;
  roiPct: number;
  verdict: "recommended" | "caution" | "reject";
  requiresHumanApproval: boolean;
}

export interface AiAgentsCatalogPayload {
  agents: Array<{
    id: string;
    code: string;
    name: string;
    description: string;
    category: string;
    minTier: string;
    isEnabled: boolean;
  }>;
  dailyQuotaLimit: number;
  dailyQuotaUsed: number;
  recentRecommendations: Array<{
    id: string;
    agentId: string;
    subjectType: string;
    subjectId: string;
    recommendationTitle: string;
    recommendationBody: string;
    requiresHumanApproval: boolean;
    status: string;
    createdAt: string;
  }>;
  recentLogs: Array<{
    id: string;
    agentId: string;
    dateKey: string;
    inputSanitized: string;
    outputSummary: string;
    quotaUsedAfter: number;
    quotaLimit: number;
    requiresHumanApproval: boolean;
    status: string;
    createdAt: string;
  }>;
}

interface ReputationPayload {
  trustScore: {
    subjectType: "user" | "organization";
    subjectId: string;
    score: number;
    identityVerifiedComponent: number;
    physicalBranchComponent: number;
    reviewAverageComponent: number;
    reviewCount: number;
    responseHistoryComponent: number;
    paidPlanBonus: number;
    corporateDocumentScore: number;
    independentOfPaidPlans: boolean;
  };
  reviews: Array<{
    id: string;
    rating: number;
    comment: string;
    status: string;
    createdAt: string;
  }>;
}

interface Props {
  initialMarket: MarketIntelligencePayload;
  initialCatalog: AiAgentsCatalogPayload;
  initialEvaluations?: AutoTradeEvaluationPayload[];
  currentUserId: string;
}

function resolveLocaleTag(locale: string): SupportedLocale {
  return locale === "es-PY" ? "es-PY" : "pt-BR";
}

export function IntelligenceConsole({
  initialMarket,
  initialCatalog,
  initialEvaluations = [],
  currentUserId
}: Props) {
  const locale = resolveLocaleTag(useLocale());
  const t = useTranslations("marco4");
  const [market, setMarket] = useState<MarketIntelligencePayload>(initialMarket);
  const [countryFilter, setCountryFilter] = useState("");
  const [makeFilter, setMakeFilter] = useState("");
  const [modelFilter, setModelFilter] = useState("");
  const [currencyFilter, setCurrencyFilter] = useState<CurrencyCode>("BRL");

  const [acqTitle, setAcqTitle] = useState("Toyota Corolla Altis 2022");
  const [acqAsking, setAcqAsking] = useState("105000");
  const [acqRecond, setAcqRecond] = useState("2500");
  const [acqLogistics, setAcqLogistics] = useState("1200");
  const [acqResale, setAcqResale] = useState("128000");
  const [acqDays, setAcqDays] = useState("20");
  const [acqDailyHold, setAcqDailyHold] = useState("50");
  const [acqResult, setAcqResult] = useState<AcquisitionEvalPayload | null>(null);

  const [catalog, setCatalog] = useState<AiAgentsCatalogPayload>(initialCatalog);
  const [selectedAgent, setSelectedAgent] = useState<string>(
    initialCatalog.agents[0]?.code ?? "acquisition_analyst"
  );
  const [agentPrompt, setAgentPrompt] = useState(
    "Analisar margem líquida e giro esperado para Toyota Corolla BR"
  );
  const [agentError, setAgentError] = useState<string | null>(null);

  const [repSubjectType, setRepSubjectType] = useState<"user" | "organization">("user");
  const [repSubjectId, setRepSubjectId] = useState(currentUserId);
  const [reputation, setReputation] = useState<ReputationPayload | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleFilterMarket(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const params = new URLSearchParams();
      if (countryFilter.trim()) params.set("countryCode", countryFilter.trim().toUpperCase());
      if (makeFilter.trim()) params.set("make", makeFilter.trim());
      if (modelFilter.trim()) params.set("model", modelFilter.trim());
      params.set("currencyCode", currencyFilter);
      const res = await fetch(`/api/intelligence/market?${params.toString()}`, {
        cache: "no-store"
      });
      if (res.ok) {
        setMarket((await res.json()) as MarketIntelligencePayload);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleEvaluateAcquisition(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/intelligence/acquisition-evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleTitle: acqTitle.trim() || "Veículo",
          currencyCode: currencyFilter,
          askingPriceMinor: parseMajorToMinorCurrency(acqAsking || "0", currencyFilter),
          reconditioningCostMinor: parseMajorToMinorCurrency(acqRecond || "0", currencyFilter),
          logisticsCostMinor: parseMajorToMinorCurrency(acqLogistics || "0", currencyFilter),
          taxesAndFeesMinor: 0,
          estimatedMarketResaleMinor: parseMajorToMinorCurrency(acqResale || "1", currencyFilter),
          expectedDaysInStock: Math.max(1, Number(acqDays || "30")),
          holdingDailyCostMinor: parseMajorToMinorCurrency(acqDailyHold || "0", currencyFilter)
        })
      });
      if (res.ok) {
        setAcqResult((await res.json()) as AcquisitionEvalPayload);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRunAgent(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setAgentError(null);
    try {
      const res = await fetch("/api/ai-agents/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          agentCode: selectedAgent,
          subjectType: "market",
          subjectId: currencyFilter,
          prompt: agentPrompt
        })
      });
      const json = (await res.json().catch(() => null)) as {
        message?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setAgentError(json?.detail?.message ?? json?.message ?? "Cota diária ou agente indisponível.");
        return;
      }
      const catRes = await fetch("/api/ai-agents/catalog", { cache: "no-store" });
      if (catRes.ok) {
        setCatalog((await catRes.json()) as AiAgentsCatalogPayload);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleLookupReputation(event: FormEvent) {
    event.preventDefault();
    if (!repSubjectId.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(
        `/api/reputation/${encodeURIComponent(repSubjectType)}/${encodeURIComponent(repSubjectId.trim())}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        setReputation((await res.json()) as ReputationPayload);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#363B42] pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#FF9140]">
            <Gauge className="h-4 w-4" aria-hidden="true" />
            IPD · Calculadora de Aquisição · Agentes Consultivos
          </div>
          <h1 className="mt-1 text-2xl font-bold text-[#F4F5F7]">{t("intelligenceTitle")}</h1>
          <p className="mt-1 max-w-3xl text-sm text-[#969DA6]">{t("intelligenceSubtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/app/radar"
            className="inline-flex h-9 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
          >
            Radar Diário IA
          </Link>
          <Link
            href="/app/b2b"
            className="inline-flex h-9 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
          >
            Rede B2B
          </Link>
          <Link
            href="/app"
            className="inline-flex h-9 items-center rounded-lg border border-[#363B42] px-3 text-xs text-[#969DA6] hover:text-[#F4F5F7]"
          >
            ← Central da Conta
          </Link>
        </div>
      </div>

      <AutoTradePanel initialEvaluations={initialEvaluations} />

      <Card className="border-[#363B42] bg-[#1C1F23]" data-testid="intel-ipd-section">
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-2 text-base text-[#F4F5F7]">
            <span className="flex items-center gap-2">
              <Search className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              Termômetro de Mercado & Índice IPD
            </span>
            <Badge variant="default">Tier: {market.tier}</Badge>
          </CardTitle>
          <CardDescription className="text-xs text-[#969DA6]">{market.tierNotice}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={handleFilterMarket}
            className="grid grid-cols-1 gap-3 sm:grid-cols-5"
          >
            <Input
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              placeholder="País (BR / PY)"
              data-testid="intel-country-input"
            />
            <Input
              value={makeFilter}
              onChange={(e) => setMakeFilter(e.target.value)}
              placeholder="Marca (ex: Toyota)"
              data-testid="intel-make-input"
            />
            <Input
              value={modelFilter}
              onChange={(e) => setModelFilter(e.target.value)}
              placeholder="Modelo (ex: Corolla)"
              data-testid="intel-model-input"
            />
            <Select
              value={currencyFilter}
              onChange={(e) => setCurrencyFilter(e.target.value as CurrencyCode)}
              options={[
                { value: "BRL", label: "BRL" },
                { value: "PYG", label: "PYG" },
                { value: "USD", label: "USD" }
              ]}
            />
            <Button
              type="submit"
              variant="primary"
              disabled={busy}
              data-testid="intel-filter-submit"
            >
              Consultar IPD
            </Button>
          </form>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-[#363B42] bg-[#282C31] p-3">
              <div className="text-xs text-[#969DA6]">Oferta Ativa</div>
              <div className="mt-1 text-lg font-bold text-[#F4F5F7]" data-testid="intel-supply">
                {market.activeSupplyCount}
              </div>
            </div>
            <div className="rounded-lg border border-[#363B42] bg-[#282C31] p-3">
              <div className="text-xs text-[#969DA6]">IPD (Procura / Oferta)</div>
              <div className="mt-1 text-lg font-bold text-[#FF9140]" data-testid="intel-ipd-value">
                {market.ipdStatus === "no_supply"
                  ? "Sem oferta (no_supply)"
                  : market.ipdValue !== null
                    ? `${market.ipdValue} (${market.ipdStatus})`
                    : market.ipdStatus}
              </div>
            </div>
            <div className="rounded-lg border border-[#363B42] bg-[#282C31] p-3">
              <div className="text-xs text-[#969DA6]">Preço Médio Real</div>
              <div className="mt-1 text-lg font-bold text-[#F4F5F7]" data-testid="intel-avg-price">
                {market.insufficientData || market.avgPriceMinor === null
                  ? "Dados insuficientes"
                  : formatMinorCurrency(market.avgPriceMinor, market.currencyCode, locale)}
              </div>
            </div>
            <div className="rounded-lg border border-[#363B42] bg-[#282C31] p-3">
              <div className="text-xs text-[#969DA6]">Amostra / Interessados</div>
              <div className="mt-1 text-lg font-bold text-[#F4F5F7]">
                {market.sampleCount} anúncios · {market.uniqueInterestedUsers ?? "—"}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="border-[#363B42] bg-[#1C1F23] lg:col-span-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-[#F4F5F7]">
              <Calculator className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              Calculadora Determinística de Aquisição
            </CardTitle>
            <CardDescription className="text-xs text-[#969DA6]">
              Simule custo total (compra + preparo + logística + estadia) vs revenda estimada.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              onSubmit={handleEvaluateAcquisition}
              className="space-y-3"
              data-testid="intel-acq-form"
            >
              <Input
                value={acqTitle}
                onChange={(e) => setAcqTitle(e.target.value)}
                placeholder="Veículo analisado"
              />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-[#969DA6]">Compra</label>
                  <Input
                    type="number"
                    value={acqAsking}
                    onChange={(e) => setAcqAsking(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#969DA6]">Revenda Alvo</label>
                  <Input
                    type="number"
                    value={acqResale}
                    onChange={(e) => setAcqResale(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#969DA6]">Preparação</label>
                  <Input
                    type="number"
                    value={acqRecond}
                    onChange={(e) => setAcqRecond(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#969DA6]">Logística</label>
                  <Input
                    type="number"
                    value={acqLogistics}
                    onChange={(e) => setAcqLogistics(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#969DA6]">Dias Previstos</label>
                  <Input
                    type="number"
                    value={acqDays}
                    onChange={(e) => setAcqDays(e.target.value)}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#969DA6]">Custo Diário Pátio</label>
                  <Input
                    type="number"
                    value={acqDailyHold}
                    onChange={(e) => setAcqDailyHold(e.target.value)}
                  />
                </div>
              </div>
              <Button
                type="submit"
                variant="primary"
                disabled={busy}
                className="w-full"
                data-testid="intel-acq-submit"
              >
                Calcular Margem Líquida
              </Button>
            </form>

            {acqResult ? (
              <div
                className="rounded-lg border border-[#363B42] bg-[#282C31] p-4 text-xs"
                data-testid="intel-acq-result"
              >
                <div className="flex items-center justify-between">
                  <strong className="text-sm text-[#F4F5F7]">{acqResult.vehicleTitle}</strong>
                  <Badge variant="default">{acqResult.verdict}</Badge>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <span>
                    Custo Total:{" "}
                    <strong>
                      {formatMinorCurrency(
                        acqResult.totalAcquisitionCostMinor,
                        acqResult.currencyCode,
                        locale
                      )}
                    </strong>
                  </span>
                  <span>
                    Lucro Líquido:{" "}
                    <strong className="text-[#4ADE80]">
                      {formatMinorCurrency(
                        acqResult.estimatedNetProfitMinor,
                        acqResult.currencyCode,
                        locale
                      )}
                    </strong>
                  </span>
                  <span>
                    Margem: <strong className="text-[#FF9140]">{acqResult.estimatedMarginPct}%</strong>
                  </span>
                  <span>
                    ROI: <strong>{acqResult.roiPct}%</strong>
                  </span>
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="border-[#363B42] bg-[#1C1F23] lg:col-span-6" data-testid="intel-agents-section">
          <CardHeader>
            <CardTitle className="flex items-center justify-between gap-2 text-base text-[#F4F5F7]">
              <span className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                Agentes Consultivos de IA
              </span>
              <Badge variant="default">
                Cota hoje: {catalog.dailyQuotaUsed}/{catalog.dailyQuotaLimit}
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs text-[#969DA6]">
              Recomendações consultivas com cota controlada server-side e aprovação humana obrigatória.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {agentError ? (
              <div className="rounded-lg border border-[#8E2A2A] bg-[#291717] px-3 py-2 text-xs text-[#FCA5A5]">
                {agentError}
              </div>
            ) : null}
            <form onSubmit={handleRunAgent} className="space-y-3">
              <Select
                value={selectedAgent}
                onChange={(e) => setSelectedAgent(e.target.value)}
                options={catalog.agents.map((a) => ({
                  value: a.code,
                  label: `${a.name} (${a.category})`
                }))}
              />
              <Input
                value={agentPrompt}
                onChange={(e) => setAgentPrompt(e.target.value)}
                placeholder="Descreva sua dúvida consultiva"
              />
              <Button
                type="submit"
                variant="primary"
                disabled={busy}
                className="w-full"
                data-testid="intel-agent-run-btn"
              >
                Executar Agente Consultivo
              </Button>
            </form>

            <div className="space-y-2">
              {catalog.recentRecommendations.slice(0, 3).map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-lg border border-[#363B42] bg-[#282C31] p-3 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <strong className="text-[#F4F5F7]">{rec.recommendationTitle}</strong>
                    <Badge variant="default">
                      {rec.requiresHumanApproval ? "Aprovação Humana" : rec.status}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[#969DA6]">{rec.recommendationBody}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card className="border-[#363B42] bg-[#1C1F23]" data-testid="intel-reputation-section">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-[#F4F5F7]">
            <Star className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
            Reputação & Trust Score Transparente
          </CardTitle>
          <CardDescription className="text-xs text-[#969DA6]">
            Trust Score 100% independente de planos pagos e com zero documentos empresariais.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={handleLookupReputation}
            className="grid grid-cols-1 gap-3 sm:grid-cols-4"
          >
            <Select
              value={repSubjectType}
              onChange={(e) => setRepSubjectType(e.target.value as "user" | "organization")}
              options={[
                { value: "user", label: "Usuário" },
                { value: "organization", label: "Organização / Loja" }
              ]}
            />
            <Input
              value={repSubjectId}
              onChange={(e) => setRepSubjectId(e.target.value)}
              placeholder="ID do usuário ou organização"
              className="sm:col-span-2"
            />
            <Button type="submit" variant="secondary" disabled={busy}>
              Consultar Trust Score
            </Button>
          </form>

          {reputation ? (
            <div className="rounded-lg border border-[#363B42] bg-[#282C31] p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-bold text-[#F4F5F7]">
                  <ShieldCheck className="h-4 w-4 text-[#4ADE80]" aria-hidden="true" />
                  Score Geral: {reputation.trustScore.score} / 100
                </span>
                <Badge variant="default">
                  Bônus Plano Pago: {reputation.trustScore.paidPlanBonus} · Docs Empresariais:{" "}
                  {reputation.trustScore.corporateDocumentScore}
                </Badge>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[#969DA6] sm:grid-cols-4">
                <span>Identidade: {reputation.trustScore.identityVerifiedComponent}</span>
                <span>Filial Física: {reputation.trustScore.physicalBranchComponent}</span>
                <span>Avaliações ({reputation.trustScore.reviewCount}): {reputation.trustScore.reviewAverageComponent}</span>
                <span>Histórico: {reputation.trustScore.responseHistoryComponent}</span>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
