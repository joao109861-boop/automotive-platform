"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  PauseCircle,
  Play,
  Radar,
  ShieldCheck,
  Sparkles,
  XCircle
} from "lucide-react";
import type { CurrencyCode, SupportedLocale } from "@automotive-platform/types";
import { formatMinorCurrency, parseMajorToMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface RadarEntitlement {
  hasEntitlement: boolean;
  reasonCode: string;
  subscriptionStatus: string | null;
  planCode: string | null;
  expiresAt: string | null;
}

export interface OpportunityPreferences {
  id: string;
  userId: string;
  organizationId: string | null;
  isEnabled: boolean;
  targetCountries: string[];
  targetMakes: string[];
  targetModels: string[];
  maxPriceMinor: number | null;
  currencyCode: CurrencyCode;
  minEstimatedMarginPct: number;
  preferredFuelTypes: string[];
  preferredTransmissions: string[];
  minYear: number | null;
  maxYear: number | null;
  timezone: string;
  updatedAt: string;
}

export interface ScheduledJobItem {
  id: string;
  jobType: string;
  beneficiaryUserId: string;
  status: string;
  cronExpression: string;
  timezone: string;
  nextRunAt: string | null;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  pauseReason: string | null;
}

export interface JobRunItem {
  id: string;
  scheduledJobId: string | null;
  jobType: string;
  beneficiaryUserId: string;
  localDateKey: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  errorMessage: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface OpportunityResultItem {
  id: string;
  jobRunId: string | null;
  beneficiaryUserId: string;
  localDateKey: string;
  vehicleId: string | null;
  listingId: string | null;
  b2bOfferId: string | null;
  title: string;
  sanitizedSummary: string;
  marketAvgPriceMinor: number | null;
  offerPriceMinor: number;
  estimatedProfitMinor: number;
  estimatedMarginPct: number;
  currencyCode: CurrencyCode;
  ipdScore: number | null;
  confidenceScore: number;
  status: "new" | "reviewed" | "dismissed" | "archived";
  requiresHumanApproval: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RadarOverviewPayload {
  entitlement: RadarEntitlement;
  preferences: OpportunityPreferences | null;
  scheduledJob: ScheduledJobItem | null;
  recentRuns: JobRunItem[];
  results: OpportunityResultItem[];
}

interface Props {
  initialOverview: RadarOverviewPayload;
}

function resolveLocaleTag(locale: string): SupportedLocale {
  return locale === "es-PY" ? "es-PY" : "pt-BR";
}

export function RadarConsole({ initialOverview }: Props) {
  const locale = resolveLocaleTag(useLocale());
  const t = useTranslations("marco4");
  const [overview, setOverview] = useState<RadarOverviewPayload>(initialOverview);
  const [isEnabled, setIsEnabled] = useState<boolean>(
    initialOverview.preferences?.isEnabled ?? true
  );
  const [targetCountries, setTargetCountries] = useState<string>(
    (initialOverview.preferences?.targetCountries ?? ["BR", "PY"]).join(", ")
  );
  const [targetMakes, setTargetMakes] = useState<string>(
    (initialOverview.preferences?.targetMakes ?? []).join(", ")
  );
  const [targetModels, setTargetModels] = useState<string>(
    (initialOverview.preferences?.targetModels ?? []).join(", ")
  );
  const [currencyCode, setCurrencyCode] = useState<CurrencyCode>(
    initialOverview.preferences?.currencyCode ?? "BRL"
  );
  const [maxPriceMajor, setMaxPriceMajor] = useState<string>(
    initialOverview.preferences?.maxPriceMinor
      ? String(Math.round(initialOverview.preferences.maxPriceMinor / 100))
      : ""
  );
  const [minMargin, setMinMargin] = useState<string>(
    String(initialOverview.preferences?.minEstimatedMarginPct ?? 10)
  );
  const [timezone, setTimezone] = useState<string>(
    initialOverview.preferences?.timezone ?? "America/Sao_Paulo"
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function refreshOverview() {
    const res = await fetch("/api/radar/overview", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as RadarOverviewPayload;
      setOverview(data);
    }
  }

  async function handleSavePreferences(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const maxPriceMinor = maxPriceMajor.trim()
        ? parseMajorToMinorCurrency(maxPriceMajor, currencyCode)
        : null;
      const res = await fetch("/api/radar/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isEnabled,
          targetCountries: targetCountries
            .split(",")
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean),
          targetMakes: targetMakes
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          targetModels: targetModels
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          maxPriceMinor,
          currencyCode,
          minEstimatedMarginPct: Number(minMargin || "10"),
          timezone: timezone.trim() || "America/Sao_Paulo"
        })
      });
      const json = (await res.json().catch(() => null)) as {
        message?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMsg(json?.detail?.message ?? json?.message ?? "Falha ao salvar preferências.");
        return;
      }
      setFeedback("Preferências e agendamento diário atualizados com sucesso.");
      await refreshOverview();
    } finally {
      setBusy(false);
    }
  }

  async function handleRunNow() {
    setBusy(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/radar/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({})
      });
      const json = (await res.json().catch(() => null)) as {
        idempotentReplay?: boolean;
        jobRun?: JobRunItem;
        results?: OpportunityResultItem[];
        message?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMsg(json?.detail?.message ?? json?.message ?? "Falha ao executar Radar IA.");
        return;
      }
      setFeedback(
        json?.idempotentReplay
          ? "Execução diária já realizada hoje (replay idempotente sem duplicar oportunidades)."
          : `Varredura concluída (${json?.results?.length ?? 0} oportunidades encontradas).`
      );
      await refreshOverview();
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateResultStatus(
    resultId: string,
    status: "reviewed" | "dismissed" | "archived"
  ) {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/radar/results/${encodeURIComponent(resultId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status })
      });
      if (res.ok) {
        await refreshOverview();
      } else {
        setErrorMsg("Não foi possível atualizar o status da oportunidade.");
      }
    } finally {
      setBusy(false);
    }
  }

  const entitled = overview.entitlement.hasEntitlement;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#363B42] pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#FF9140]">
            <Radar className="h-4 w-4" aria-hidden="true" />
            DAILY_AI_OPPORTUNITY_SCAN · IA Consultiva
          </div>
          <h1 className="mt-1 text-2xl font-bold text-[#F4F5F7]">{t("radarTitle")}</h1>
          <p className="mt-1 max-w-3xl text-sm text-[#969DA6]">{t("radarSubtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/app/intelligence"
            className="inline-flex h-9 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
          >
            Inteligência & IPD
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

      <Card
        className={
          entitled
            ? "border-[#2D7A4D] bg-[#16231C]"
            : "border-[#7F3A1D] bg-[#241A15]"
        }
        data-testid="radar-entitlement-banner"
      >
        <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
          <div className="flex items-start gap-3">
            {entitled ? (
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#4ADE80]" aria-hidden="true" />
            ) : (
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#FF9140]" aria-hidden="true" />
            )}
            <div className="text-sm">
              <div className="font-semibold text-[#F4F5F7]">
                {entitled
                  ? "Radar Diário IA Ativo e Elegível"
                  : "Recurso Exclusivo de Assinatura Ativa com Radar Diário IA"}
              </div>
              <div className="text-xs text-[#969DA6]">
                Motivo: <code>{overview.entitlement.reasonCode}</code> · Plano:{" "}
                {overview.entitlement.planCode ?? "sem assinatura"} · Status:{" "}
                {overview.entitlement.subscriptionStatus ?? "inativo"}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!entitled ? (
              <Link
                href="/plans"
                className="inline-flex h-9 items-center rounded-lg bg-[#FF9140] px-4 text-xs font-bold text-[#14171A] hover:bg-[#FFA45C]"
              >
                Ver Planos & Entitlements
              </Link>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={handleRunNow}
                disabled={busy || !isEnabled}
                iconLeft={<Play className="h-3.5 w-3.5" aria-hidden="true" />}
                data-testid="radar-run-now-btn"
              >
                Executar Varredura Diária
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {feedback ? (
        <div
          className="rounded-lg border border-[#2D7A4D] bg-[#16231C] px-4 py-3 text-sm text-[#A7F3D0]"
          data-testid="radar-feedback"
        >
          {feedback}
        </div>
      ) : null}
      {errorMsg ? (
        <div
          className="rounded-lg border border-[#8E2A2A] bg-[#291717] px-4 py-3 text-sm text-[#FCA5A5]"
          data-testid="radar-error"
        >
          {errorMsg}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="border-[#363B42] bg-[#1C1F23] lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-[#F4F5F7]">
              <Cpu className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              Preferências & Agendamento Diário
            </CardTitle>
            <CardDescription className="text-xs text-[#969DA6]">
              O worker persistente respeita pausa manual, timezone e idempotência diária. Nunca
              compra nem envia mensagens sozinho.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form
              onSubmit={handleSavePreferences}
              className="space-y-4"
              data-testid="radar-prefs-form"
            >
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#363B42] bg-[#282C31] px-3 py-2 text-sm text-[#F4F5F7]">
                <span className="flex items-center gap-2">
                  {isEnabled ? (
                    <CheckCircle2 className="h-4 w-4 text-[#4ADE80]" aria-hidden="true" />
                  ) : (
                    <PauseCircle className="h-4 w-4 text-[#969DA6]" aria-hidden="true" />
                  )}
                  Radar Automático Diário Ativado
                </span>
                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={(e) => setIsEnabled(e.target.checked)}
                  className="h-4 w-4 accent-[#FF9140]"
                  data-testid="radar-pref-enabled"
                />
              </label>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#969DA6]">
                  Países Alvo (vírgula)
                </label>
                <Input
                  value={targetCountries}
                  onChange={(e) => setTargetCountries(e.target.value)}
                  placeholder="BR, PY"
                  data-testid="radar-pref-countries"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#969DA6]">
                    Marcas Alvo (opcional)
                  </label>
                  <Input
                    value={targetMakes}
                    onChange={(e) => setTargetMakes(e.target.value)}
                    placeholder="Toyota, Honda"
                    data-testid="radar-pref-makes"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#969DA6]">
                    Modelos Alvo (opcional)
                  </label>
                  <Input
                    value={targetModels}
                    onChange={(e) => setTargetModels(e.target.value)}
                    placeholder="Corolla, Civic"
                    data-testid="radar-pref-models"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#969DA6]">Moeda</label>
                  <Select
                    value={currencyCode}
                    onChange={(e) => setCurrencyCode(e.target.value as CurrencyCode)}
                    options={[
                      { value: "BRL", label: "BRL (R$)" },
                      { value: "PYG", label: "PYG (₲)" },
                      { value: "USD", label: "USD ($)" }
                    ]}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#969DA6]">
                    Teto Preço (maior)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    value={maxPriceMajor}
                    onChange={(e) => setMaxPriceMajor(e.target.value)}
                    placeholder="120000"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#969DA6]">
                    Margem Mín. (%)
                  </label>
                  <Input
                    type="number"
                    min="0"
                    max="95"
                    step="0.5"
                    value={minMargin}
                    onChange={(e) => setMinMargin(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#969DA6]">
                  Timezone Local
                </label>
                <Input
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  placeholder="America/Sao_Paulo"
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                disabled={busy || !entitled}
                className="w-full"
                data-testid="radar-save-prefs-btn"
              >
                Salvar Preferências do Radar
              </Button>
            </form>

            {overview.scheduledJob ? (
              <div className="mt-4 rounded-lg border border-[#363B42] bg-[#14171A] p-3 text-xs text-[#969DA6]">
                <div>
                  Job Agendado: <strong className="text-[#F4F5F7]">{overview.scheduledJob.status}</strong>{" "}
                  ({overview.scheduledJob.cronExpression})
                </div>
                <div>Último sucesso: {overview.scheduledJob.lastSuccessAt ?? "Pendente"}</div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="border-[#363B42] bg-[#1C1F23] lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-[#F4F5F7]">
              <Sparkles className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              Oportunidades Identificadas ({overview.results.length})
            </CardTitle>
            <CardDescription className="text-xs text-[#969DA6]">
              Texto sanitizado contra injeção de prompt. Aprovação humana obrigatória antes de
              qualquer contato ou negociação.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3" data-testid="radar-results-list">
            {overview.results.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#363B42] p-6 text-center text-sm text-[#969DA6]">
                Nenhuma oportunidade registrada ainda. Execute a varredura diária ou aguarde o
                worker agendado.
              </div>
            ) : (
              overview.results.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-[#363B42] bg-[#282C31] p-4"
                  data-testid={`radar-result-${item.id}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-[#F4F5F7]">{item.title}</div>
                      <div className="mt-1 text-xs text-[#969DA6]">{item.sanitizedSummary}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="default">{item.status}</Badge>
                      {item.requiresHumanApproval ? (
                        <Badge variant="default">Aprovação Humana</Badge>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                    <div>
                      <span className="text-[#969DA6]">Oferta:</span>{" "}
                      <strong className="text-[#F4F5F7]">
                        {formatMinorCurrency(item.offerPriceMinor, item.currencyCode, locale)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#969DA6]">Média Merc.:</span>{" "}
                      <strong className="text-[#F4F5F7]">
                        {item.marketAvgPriceMinor !== null
                          ? formatMinorCurrency(item.marketAvgPriceMinor, item.currencyCode, locale)
                          : "—"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#969DA6]">Lucro Est.:</span>{" "}
                      <strong className="text-[#4ADE80]">
                        {formatMinorCurrency(item.estimatedProfitMinor, item.currencyCode, locale)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[#969DA6]">Margem:</span>{" "}
                      <strong className="text-[#FF9140]">{item.estimatedMarginPct}%</strong>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={busy || item.status === "reviewed"}
                      onClick={() => handleUpdateResultStatus(item.id, "reviewed")}
                    >
                      Marcar Revisada
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy || item.status === "dismissed"}
                      onClick={() => handleUpdateResultStatus(item.id, "dismissed")}
                      iconLeft={<XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                    >
                      Descartar
                    </Button>
                  </div>
                </div>
              ))
            )}

            {overview.recentRuns.length > 0 ? (
              <div className="mt-4 border-t border-[#363B42] pt-3">
                <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#969DA6]">
                  Histórico Recente do Worker
                </div>
                <div className="space-y-1 text-xs text-[#969DA6]">
                  {overview.recentRuns.slice(0, 5).map((run) => (
                    <div
                      key={run.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#14171A] px-3 py-1.5"
                    >
                      <span>
                        {run.localDateKey} · Tentativas: {run.attempts}/{run.maxAttempts}
                      </span>
                      <Badge variant="default">{run.status}</Badge>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="mt-4 rounded-lg border border-[#FF6B00]/30 bg-[#1C1F23] p-3 text-xs">
              <p className="font-semibold text-[#F4F5F7]">
                Oportunidades de Conversão QR Code & Estoque da Loja
              </p>
              <p className="mt-1 text-[#969DA6]">
                Consulte recomendações fundamentadas em acessos por QR Code, contatos WhatsApp e
                permanência no pátio na central de Estoque & Métricas QR.
              </p>
              <Link
                href="/app/inventory"
                className="mt-2 inline-flex text-xs font-semibold text-[#FF9140] hover:underline"
              >
                Abrir Métricas QR & Radar de Estoque →
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
