"use client";

import Link from "next/link";
import { useLocale } from "next-intl";
import { type FormEvent, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileText,
  Package,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Wrench
} from "lucide-react";
import type { CurrencyCode, SupportedLocale } from "@automotive-platform/types";
import { formatMinorCurrency, parseMajorToMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export type AutoTradePurpose = "resale" | "personal_use" | "trade_in" | "consignment";
export type AutoTradeVerdict = "strong_buy" | "viable" | "caution" | "reject";

export interface AutoTradeEvaluationPayload {
  id: string | null;
  saved: boolean;
  accessMode: "free_beta" | "plan_included" | "admin_override";
  vehicleId: string | null;
  reportId: string | null;
  maskedIdentifier: string | null;
  vehicleLabel: string;
  purpose: AutoTradePurpose;
  currencyCode: CurrencyCode;
  estimatedResaleMinor: number;
  acquisitionPriceMinor: number;
  preparationCostMinor: number;
  additionalExpensesMinor: number;
  grossMarginMinor: number;
  netOperationalMarginMinor: number;
  grossMarginPct: number | null;
  netMarginPct: number | null;
  roiPct: number | null;
  expectedDaysToSell: number | null;
  buyerDemand15dCount: number;
  storeComparableCount: number;
  marketAvgMinor: number | null;
  marketMedianMinor: number | null;
  autoTrustScore: number | null;
  autoTrustBand: string | null;
  riskFlags: string[];
  recommendations: string[];
  notes: string | null;
  visibility: "private" | "organization";
  organizationId: string | null;
  verdict: AutoTradeVerdict;
  disclaimer: string;
  createdAt: string;
}

interface Props {
  initialEvaluations: AutoTradeEvaluationPayload[];
}

function resolveLocaleTag(locale: string): SupportedLocale {
  return locale === "es-PY" ? "es-PY" : "pt-BR";
}

function verdictMeta(verdict: AutoTradeVerdict): {
  label: string;
  className: string;
} {
  switch (verdict) {
    case "strong_buy":
      return {
        label: "Forte oportunidade",
        className: "border-[#1E6B45] bg-[#0F2E1E] text-[#4ADE80]"
      };
    case "viable":
      return {
        label: "Aquisição viável",
        className: "border-[#1E6B45]/70 bg-[#12261C] text-[#86EFAC]"
      };
    case "caution":
      return {
        label: "Atenção à margem",
        className: "border-[#FF9140]/50 bg-[#2E1E12] text-[#FF9140]"
      };
    case "reject":
      return {
        label: "Margem negativa",
        className: "border-[#7F2A2A] bg-[#2D1414] text-[#FCA5A5]"
      };
  }
}

function purposeLabel(purpose: AutoTradePurpose): string {
  switch (purpose) {
    case "resale":
      return "Revenda";
    case "personal_use":
      return "Uso próprio";
    case "trade_in":
      return "Troca / Trade-in";
    case "consignment":
      return "Consignação";
  }
}

function accessModeLabel(mode: AutoTradeEvaluationPayload["accessMode"]): string {
  if (mode === "free_beta") return "Beta gratuito";
  if (mode === "admin_override") return "Admin";
  return "Plano ativo";
}

export function AutoTradePanel({ initialEvaluations }: Props) {
  const locale = resolveLocaleTag(useLocale());

  const [identifierValue, setIdentifierValue] = useState("");
  const [identifierType, setIdentifierType] = useState<
    "vin_iso17" | "chassis_legacy" | "license_plate"
  >("vin_iso17");
  const [vehicleLabel, setVehicleLabel] = useState("Toyota Corolla XEi 2023");
  const [purpose, setPurpose] = useState<AutoTradePurpose>("resale");
  const [currencyCode, setCurrencyCode] = useState<CurrencyCode>("BRL");

  const [estimatedResale, setEstimatedResale] = useState("140000");
  const [acquisitionPrice, setAcquisitionPrice] = useState("118000");
  const [preparationCost, setPreparationCost] = useState("6000");
  const [additionalExpenses, setAdditionalExpenses] = useState("0");
  const [expectedDays, setExpectedDays] = useState("30");
  const [notes, setNotes] = useState("");
  const [saveEvaluation, setSaveEvaluation] = useState(true);

  const [result, setResult] = useState<AutoTradeEvaluationPayload | null>(
    initialEvaluations[0] ?? null
  );
  const [savedList, setSavedList] = useState<AutoTradeEvaluationPayload[]>(initialEvaluations);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const payload = {
        identifierValue: identifierValue.trim() || null,
        identifierType: identifierValue.trim() ? identifierType : null,
        vehicleLabel: vehicleLabel.trim() || null,
        purpose,
        currencyCode,
        estimatedResaleMinor:
          parseMajorToMinorCurrency(estimatedResale || "0", currencyCode) ?? 0,
        acquisitionPriceMinor:
          parseMajorToMinorCurrency(acquisitionPrice || "0", currencyCode) ?? 0,
        preparationCostMinor:
          parseMajorToMinorCurrency(preparationCost || "0", currencyCode) ?? 0,
        additionalExpensesMinor:
          parseMajorToMinorCurrency(additionalExpenses || "0", currencyCode) ?? 0,
        expectedDaysToSell: expectedDays.trim() ? Math.max(1, Number(expectedDays)) : 30,
        notes: notes.trim() || null,
        saveEvaluation,
        visibility: "private" as const
      };
      const res = await fetch("/api/autotrade/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const detail = data?.detail;
        const msg =
          (Array.isArray(detail) ? detail[0]?.msg : detail?.message) ??
          data?.message ??
          "Não foi possível concluir a avaliação AutoTrade.";
        setErrorMsg(String(msg));
        return;
      }
      const evaluation = data as AutoTradeEvaluationPayload;
      setResult(evaluation);
      if (evaluation.saved && evaluation.id) {
        setSavedList((prev) => [
          evaluation,
          ...prev.filter((item) => item.id !== evaluation.id)
        ]);
      }
    } catch {
      setErrorMsg("Erro de comunicação ao avaliar aquisição. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/autotrade/evaluations/${encodeURIComponent(id)}`, {
        method: "DELETE"
      });
      if (!res.ok) {
        setErrorMsg("Não foi possível excluir a avaliação selecionada.");
        return;
      }
      setSavedList((prev) => prev.filter((item) => item.id !== id));
      if (result?.id === id) {
        setResult(null);
      }
    } catch {
      setErrorMsg("Erro de rede ao excluir a avaliação.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <Card
      className="min-w-0 overflow-hidden border-[#FF9140]/40 bg-[#1C1F23]"
      data-testid="autotrade-panel"
    >
      <CardHeader className="space-y-2 border-b border-[#363B42]/70 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-lg text-[#F4F5F7]">
            <TrendingUp className="h-5 w-5 text-[#FF9140]" aria-hidden="true" />
            AutoTrade Intelligence — Avaliação de Aquisição & Margem
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="border-[#FF9140]/40 bg-[#FF9140]/10 text-[#FF9140]">
              {accessModeLabel(result?.accessMode ?? "free_beta")}
            </Badge>
            <Badge variant="default">Motor determinístico</Badge>
          </div>
        </div>
        <CardDescription className="text-xs text-[#969DA6]">
          Calcule margem bruta e líquida operacional, cruze demanda agregada dos últimos 15 dias,
          comparáveis de loja e AutoTrust Score via VIN/chassi opcional (zero dados pessoais
          expostos).
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6 pt-5">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label
                htmlFor="autotrade-label"
                className="block text-xs font-medium text-[#C8CDD5]"
              >
                Veículo (modelo / ano)
              </label>
              <Input
                id="autotrade-label"
                value={vehicleLabel}
                onChange={(e) => setVehicleLabel(e.target.value)}
                placeholder="Ex.: Toyota Corolla XEi 2023"
                data-testid="autotrade-label-input"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="autotrade-vin"
                className="block text-xs font-medium text-[#C8CDD5]"
              >
                VIN / Chassi (opcional)
              </label>
              <Input
                id="autotrade-vin"
                value={identifierValue}
                onChange={(e) => setIdentifierValue(e.target.value.toUpperCase())}
                placeholder="17 caracteres (ex.: 9BR...)"
                data-testid="autotrade-vin-input"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="autotrade-id-type"
                className="block text-xs font-medium text-[#C8CDD5]"
              >
                Tipo identificador
              </label>
              <Select
                id="autotrade-id-type"
                value={identifierType}
                onChange={(e) =>
                  setIdentifierType(
                    e.target.value as "vin_iso17" | "chassis_legacy" | "license_plate"
                  )
                }
                options={[
                  { value: "vin_iso17", label: "VIN ISO-17" },
                  { value: "chassis_legacy", label: "Chassi antigo" },
                  { value: "license_plate", label: "Placa" }
                ]}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label
                  htmlFor="autotrade-purpose"
                  className="block text-xs font-medium text-[#C8CDD5]"
                >
                  Finalidade
                </label>
                <Select
                  id="autotrade-purpose"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value as AutoTradePurpose)}
                  options={[
                    { value: "resale", label: "Revenda" },
                    { value: "trade_in", label: "Troca" },
                    { value: "consignment", label: "Consignação" },
                    { value: "personal_use", label: "Uso próprio" }
                  ]}
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="autotrade-currency"
                  className="block text-xs font-medium text-[#C8CDD5]"
                >
                  Moeda
                </label>
                <Select
                  id="autotrade-currency"
                  value={currencyCode}
                  onChange={(e) => setCurrencyCode(e.target.value as CurrencyCode)}
                  options={[
                    { value: "BRL", label: "BRL" },
                    { value: "PYG", label: "PYG" },
                    { value: "USD", label: "USD" }
                  ]}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1">
              <label
                htmlFor="autotrade-resale"
                className="block text-xs font-medium text-[#C8CDD5]"
              >
                Revenda estimada ({currencyCode})
              </label>
              <Input
                id="autotrade-resale"
                type="number"
                min="0"
                step="0.01"
                value={estimatedResale}
                onChange={(e) => setEstimatedResale(e.target.value)}
                required
                data-testid="autotrade-resale-input"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="autotrade-acquisition"
                className="block text-xs font-medium text-[#C8CDD5]"
              >
                Valor de aquisição ({currencyCode})
              </label>
              <Input
                id="autotrade-acquisition"
                type="number"
                min="0"
                step="0.01"
                value={acquisitionPrice}
                onChange={(e) => setAcquisitionPrice(e.target.value)}
                required
                data-testid="autotrade-acquisition-input"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="autotrade-prep"
                className="block text-xs font-medium text-[#C8CDD5]"
              >
                Preparação ({currencyCode})
              </label>
              <Input
                id="autotrade-prep"
                type="number"
                min="0"
                step="0.01"
                value={preparationCost}
                onChange={(e) => setPreparationCost(e.target.value)}
                data-testid="autotrade-prep-input"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="autotrade-expenses"
                className="block text-xs font-medium text-[#C8CDD5]"
              >
                Despesas / tributos ({currencyCode})
              </label>
              <Input
                id="autotrade-expenses"
                type="number"
                min="0"
                step="0.01"
                value={additionalExpenses}
                onChange={(e) => setAdditionalExpenses(e.target.value)}
                data-testid="autotrade-expenses-input"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="autotrade-days"
                className="block text-xs font-medium text-[#C8CDD5]"
              >
                Prazo venda (dias)
              </label>
              <Input
                id="autotrade-days"
                type="number"
                min="1"
                max="730"
                value={expectedDays}
                onChange={(e) => setExpectedDays(e.target.value)}
                data-testid="autotrade-days-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Observações internas opcionais (ex.: margem p/ troca de pneus)"
              className="sm:col-span-2"
              data-testid="autotrade-notes-input"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#C8CDD5]">
                <input
                  type="checkbox"
                  checked={saveEvaluation}
                  onChange={(e) => setSaveEvaluation(e.target.checked)}
                  className="h-4 w-4 rounded border-[#363B42] bg-[#282C31] accent-[#FF9140]"
                  data-testid="autotrade-save-checkbox"
                />
                Salvar avaliação
              </label>
              <Button type="submit" disabled={busy} data-testid="autotrade-submit-btn">
                {busy ? "Calculando..." : "Avaliar aquisição"}
              </Button>
            </div>
          </div>
        </form>

        {errorMsg ? (
          <div className="flex items-start gap-2 rounded-lg border border-[#7F2A2A] bg-[#2D1414] p-3 text-xs text-[#FCA5A5]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        {result ? (
          <div
            className="space-y-4 rounded-xl border border-[#363B42] bg-[#16191D] p-4"
            data-testid="autotrade-result"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#F4F5F7]">
                  {result.vehicleLabel}
                  {result.maskedIdentifier ? (
                    <span className="ml-2 font-mono text-xs text-[#969DA6]">
                      ({result.maskedIdentifier})
                    </span>
                  ) : null}
                </p>
                <p className="text-xs text-[#969DA6]">
                  {purposeLabel(result.purpose)} ·{" "}
                  {result.saved ? "Salva no histórico" : "Simulação não salva"}
                </p>
              </div>
              <Badge className={verdictMeta(result.verdict).className}>
                {verdictMeta(result.verdict).label}
              </Badge>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-[#363B42] bg-[#21252B] p-3">
                <p className="text-[11px] uppercase tracking-wide text-[#969DA6]">
                  Margem Bruta Potencial
                </p>
                <p
                  className={`mt-1 text-lg font-bold ${
                    result.grossMarginMinor >= 0 ? "text-[#4ADE80]" : "text-[#FCA5A5]"
                  }`}
                  data-testid="autotrade-gross-margin"
                >
                  {formatMinorCurrency(result.grossMarginMinor, result.currencyCode, locale)}
                </p>
                <p className="text-[11px] text-[#969DA6]">
                  Revenda − Aquisição − Preparação
                  {result.grossMarginPct !== null ? ` (${result.grossMarginPct}%)` : ""}
                </p>
              </div>

              <div className="rounded-lg border border-[#363B42] bg-[#21252B] p-3">
                <p className="text-[11px] uppercase tracking-wide text-[#969DA6]">
                  Margem Líquida Operacional
                </p>
                <p
                  className={`mt-1 text-lg font-bold ${
                    result.netOperationalMarginMinor >= 0 ? "text-[#F4F5F7]" : "text-[#FCA5A5]"
                  }`}
                  data-testid="autotrade-net-margin"
                >
                  {formatMinorCurrency(
                    result.netOperationalMarginMinor,
                    result.currencyCode,
                    locale
                  )}
                </p>
                <p className="text-[11px] text-[#969DA6]">
                  Após despesas operacionais / tributos
                  {result.netMarginPct !== null ? ` (${result.netMarginPct}%)` : ""}
                </p>
              </div>

              <div className="rounded-lg border border-[#363B42] bg-[#21252B] p-3">
                <p className="text-[11px] uppercase tracking-wide text-[#969DA6]">ROI Estimado</p>
                <p className="mt-1 text-lg font-bold text-[#FF9140]">
                  {result.roiPct !== null ? `${result.roiPct}%` : "—"}
                </p>
                <p className="text-[11px] text-[#969DA6]">Sobre capital total alocado</p>
              </div>

              <div className="rounded-lg border border-[#363B42] bg-[#21252B] p-3">
                <p className="text-[11px] uppercase tracking-wide text-[#969DA6]">
                  Prazo Estimado
                </p>
                <p className="mt-1 text-lg font-bold text-[#F4F5F7]">
                  {result.expectedDaysToSell ?? "—"} dias
                </p>
                <p className="text-[11px] text-[#969DA6]">Giro projetado da operação</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default" className="gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-[#4ADE80]" aria-hidden="true" />
                AutoTrust:{" "}
                {result.autoTrustScore !== null ? `${result.autoTrustScore}/100` : "N/D"}
              </Badge>
              <Badge variant="default" className="gap-1.5">
                <TrendingUp className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                Demanda 15d: {result.buyerDemand15dCount} sinal(is)
              </Badge>
              <Badge variant="default" className="gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-[#969DA6]" aria-hidden="true" />
                Comparáveis de loja: {result.storeComparableCount}
              </Badge>
              {result.marketMedianMinor !== null ? (
                <Badge variant="default">
                  Mediana anunciada:{" "}
                  {formatMinorCurrency(result.marketMedianMinor, result.currencyCode, locale)}
                </Badge>
              ) : null}
            </div>

            {result.riskFlags.length > 0 || result.recommendations.length > 0 ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {result.riskFlags.length > 0 ? (
                  <div className="space-y-1.5 rounded-lg border border-[#FF9140]/30 bg-[#2E1E12]/40 p-3 text-xs">
                    <p className="flex items-center gap-1.5 font-semibold text-[#FF9140]">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      Alertas de risco
                    </p>
                    <ul className="list-inside list-disc space-y-1 text-[#E5E7EB]">
                      {result.riskFlags.map((flag, i) => (
                        <li key={i}>{flag}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {result.recommendations.length > 0 ? (
                  <div className="space-y-1.5 rounded-lg border border-[#363B42] bg-[#21252B] p-3 text-xs">
                    <p className="flex items-center gap-1.5 font-semibold text-[#4ADE80]">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Próximos passos sugeridos
                    </p>
                    <ul className="list-inside list-disc space-y-1 text-[#C8CDD5]">
                      {result.recommendations.map((rec, i) => (
                        <li key={i}>{rec}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#363B42] pt-3">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/app/workshops"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#363B42] bg-[#282C31] px-2.5 text-xs text-[#F4F5F7] hover:border-[#FF9140]"
                >
                  <Wrench className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                  Oficinas
                </Link>
                <Link
                  href="/app/parts"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#363B42] bg-[#282C31] px-2.5 text-xs text-[#F4F5F7] hover:border-[#FF9140]"
                >
                  <Package className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                  Autopeças
                </Link>
                <Link
                  href={result.reportId ? `/app/reports/${result.reportId}` : "/historico-veicular"}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#363B42] bg-[#282C31] px-2.5 text-xs text-[#F4F5F7] hover:border-[#FF9140]"
                >
                  <FileText className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                  {result.reportId ? "Abrir AutoReport" : "Histórico Veicular"}
                </Link>
              </div>
              <p className="text-[11px] text-[#969DA6]">{result.disclaimer}</p>
            </div>
          </div>
        ) : null}

        <div className="space-y-2" data-testid="autotrade-saved-list">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-[#969DA6]">
            Avaliações salvas ({savedList.length})
          </h3>
          {savedList.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#363B42] p-4 text-center text-xs text-[#969DA6]">
              Nenhuma avaliação de aquisição salva ainda. Preencha os valores acima para começar.
            </p>
          ) : (
            <div className="space-y-2">
              {savedList.map((item) => {
                const rowId = item.id ?? `${item.vehicleLabel}-${item.createdAt}`;
                return (
                  <div
                    key={rowId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#363B42] bg-[#282C31] p-3 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setResult(item)}
                      className="min-w-0 flex-1 text-left hover:opacity-90"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="truncate text-[#F4F5F7]">{item.vehicleLabel}</strong>
                        <Badge variant="default">{purposeLabel(item.purpose)}</Badge>
                        {item.maskedIdentifier ? (
                          <span className="font-mono text-[11px] text-[#969DA6]">
                            {item.maskedIdentifier}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[#969DA6]">
                        <span>
                          Bruta:{" "}
                          <strong className="text-[#4ADE80]">
                            {formatMinorCurrency(
                              item.grossMarginMinor,
                              item.currencyCode,
                              locale
                            )}
                          </strong>
                        </span>
                        <span>
                          Líquida:{" "}
                          <strong className="text-[#F4F5F7]">
                            {formatMinorCurrency(
                              item.netOperationalMarginMinor,
                              item.currencyCode,
                              locale
                            )}
                          </strong>
                        </span>
                        <span>Demanda 15d: {item.buyerDemand15dCount}</span>
                      </div>
                    </button>
                    {item.id ? (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={deletingId === item.id}
                        onClick={() => handleDelete(item.id!)}
                        className="h-8 px-2.5 text-xs"
                        aria-label={`Excluir avaliação ${item.vehicleLabel}`}
                        data-testid={`autotrade-delete-${item.id}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
