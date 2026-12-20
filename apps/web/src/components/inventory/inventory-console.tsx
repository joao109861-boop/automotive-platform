"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useState, useSyncExternalStore } from "react";
import {
  ArrowRightLeft,
  BarChart3,
  CheckCircle2,
  Clock,
  DollarSign,
  LogOut,
  PackageCheck,
  PlusCircle,
  Printer,
  QrCode,
  ShieldAlert,
  TrendingUp
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { CurrencyCode, SupportedLocale } from "@automotive-platform/types";
import { CommercialSheetStudio } from "@/components/qr-sellers/commercial-sheet-studio";
import { QrMetricsDashboard } from "@/components/qr-sellers/qr-metrics-dashboard";
import type { SheetDataItem } from "@/components/qr-sellers/types";
import { formatMinorCurrency, parseMajorToMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

const emptySubscribe = () => () => {};

export interface InventoryPeriodItem {
  id: string;
  organizationId: string | null;
  ownerUserId: string;
  branchId: string | null;
  branchName: string | null;
  vehicleId: string;
  vehicleLabel: string;
  cycleNumber: number;
  originCycleId: string | null;
  stockCategory: "owned" | "consigned" | "intermediated" | "shared" | "virtual";
  thirdPartyAuthorizationRef: string | null;
  stockStatus: "in_stock" | "reserved" | "sold" | "returned" | "withdrawn" | "transferred";
  stockEntryAt: string;
  stockExitAt: string | null;
  exitReason: string | null;
  listingId: string | null;
  listingPublishedAt: string | null;
  saleAt: string | null;
  elapsedHours: number;
  elapsedDays: number;
  consolidatedElapsedDays: number;
  agingBucket: string;
  listingActiveDays: number | null;
  acquisitionCostMinor: number | null;
  prepCostMinor: number | null;
  holdingDailyCostMinor: number | null;
  holdingCostAccumulatedMinor: number | null;
  askingPriceMinor: number | null;
  currencyCode: CurrencyCode;
  retroactiveReason: string | null;
  createdAt: string;
}

export interface InventoryDashboardPayload {
  referenceAt: string;
  activeCount: number;
  activeAverageDays: number | null;
  activeMedianDays: number | null;
  insufficientActiveData: boolean;
  soldCount: number;
  soldAverageDays: number | null;
  soldMedianDays: number | null;
  insufficientSoldData: boolean;
  otherExitsCount: number;
  agingBuckets: Array<{
    bucket: string;
    count: number;
    ownedCount: number;
    consignedCount: number;
    ownedCapitalMinor: number | null;
    consignedCapitalMinor: number | null;
  }>;
  oldestActiveAssets: InventoryPeriodItem[];
  lowRotationAlerts: InventoryPeriodItem[];
  financialSummary: {
    accessRestricted: boolean;
    salesCount: number;
    declaredRevenueMinor: number | null;
    grossProfitMinor: number | null;
    averageMarginPct: number | null;
    averageTicketMinor: number | null;
    totalDiscountsMinor: number | null;
    ownedImmobilizedCapitalMinor: number | null;
    consignedImmobilizedCapitalMinor: number | null;
    byBranch: Array<{
      label: string;
      salesCount: number;
      revenueMinor: number;
      grossProfitMinor: number;
    }>;
    bySeller: Array<{
      label: string;
      salesCount: number;
      revenueMinor: number;
      grossProfitMinor: number;
    }>;
  };
  analyticsSummary: {
    listingViews: number;
    listingWhatsappClicks: number;
    listingShares?: number;
    listingCompares?: number;
    listingFavorites?: number;
    uniqueVisitors?: number;
    storeViews: number;
    storeWhatsappClicks: number;
    contactRevealed?: number;
    ctrPct: number | null;
    zeroResultSearches: number;
    topSearchQueries: string[];
  };
}

function extractApiError(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "detail" in data) {
    const detail = (data as { detail?: { message?: string } }).detail;
    if (detail?.message) return detail.message;
  }
  return fallback;
}

export function InventoryConsole({
  organizations,
  branches,
  vehicles,
  initialOrganizationId,
  initialPeriods,
  initialDashboard
}: {
  organizations: Array<{ id: string; name: string; orgType: string }>;
  branches: Array<{ id: string; organizationId: string; name: string; city: string }>;
  vehicles: Array<{ id: string; modelYear: number; exteriorColor: string | null; saleCountryCode: string }>;
  initialOrganizationId: string | null;
  initialPeriods: InventoryPeriodItem[];
  initialDashboard: InventoryDashboardPayload;
}) {
  const locale = useLocale() as SupportedLocale;
  const tM3 = useTranslations("marco3");
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [selectedOrgId, setSelectedOrgId] = useState<string>(initialOrganizationId ?? "");
  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>("");
  const [periods, setPeriods] = useState<InventoryPeriodItem[]>(initialPeriods);
  const [dashboard, setDashboard] = useState<InventoryDashboardPayload>(initialDashboard);
  const [tab, setTab] = useState<"stock" | "dashboard" | "qr_metrics">("stock");
  const [selectedSheetListingIds, setSelectedSheetListingIds] = useState<string[]>([]);
  const [batchSheetItems, setBatchSheetItems] = useState<SheetDataItem[]>([]);

  const orgBranches = branches.filter((b) => !selectedOrgId || b.organizationId === selectedOrgId);

  // New entry form
  const [vehicleId, setVehicleId] = useState<string>(vehicles[0]?.id ?? "");
  const [entryBranchId, setEntryBranchId] = useState<string>(orgBranches[0]?.id ?? "");
  const [stockCategory, setStockCategory] = useState<
    "owned" | "consigned" | "intermediated" | "shared" | "virtual"
  >(selectedOrgId ? "owned" : "virtual");
  const [authRef, setAuthRef] = useState("");
  const [entryDateLocal, setEntryDateLocal] = useState("");
  const [retroReason, setRetroReason] = useState("");
  const [acqCostMajor, setAcqCostMajor] = useState("95000");
  const [prepCostMajor, setPrepCostMajor] = useState("2500");
  const [askingMajor, setAskingMajor] = useState("118000");
  const [currencyCode, setCurrencyCode] = useState<CurrencyCode>("BRL");

  // Per-period action controls
  const [transferTargets, setTransferTargets] = useState<Record<string, string>>({});
  const [salePricesMajor, setSalePricesMajor] = useState<Record<string, string>>({});
  const [saleConfirmExit, setSaleConfirmExit] = useState<Record<string, boolean>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function refreshData(orgIdOverride?: string, branchIdOverride?: string) {
    const orgParam = orgIdOverride !== undefined ? orgIdOverride : selectedOrgId;
    const branchParam = branchIdOverride !== undefined ? branchIdOverride : selectedBranchFilter;
    const qs = new URLSearchParams();
    if (orgParam) qs.set("organizationId", orgParam);
    if (branchParam) qs.set("branchId", branchParam);

    const [pRes, dRes] = await Promise.all([
      fetch(`/api/inventory/periods?${qs.toString()}`, { cache: "no-store" }),
      fetch(`/api/inventory/dashboard?${qs.toString()}`, { cache: "no-store" })
    ]);
    if (pRes.ok) {
      setPeriods((await pRes.json()) as InventoryPeriodItem[]);
    }
    if (dRes.ok) {
      setDashboard((await dRes.json()) as InventoryDashboardPayload);
    }
  }

  async function handleContextChange(nextOrgId: string, nextBranchId: string) {
    setSelectedOrgId(nextOrgId);
    setSelectedBranchFilter(nextBranchId);
    const matchingBranches = branches.filter((b) => b.organizationId === nextOrgId);
    if (nextOrgId && matchingBranches[0]) {
      setEntryBranchId(matchingBranches[0].id);
      if (stockCategory === "virtual") setStockCategory("owned");
    } else if (!nextOrgId) {
      setEntryBranchId("");
      setStockCategory("virtual");
    }
    await refreshData(nextOrgId, nextBranchId);
  }

  async function handleCreatePeriod(event: FormEvent) {
    event.preventDefault();
    setBusyKey("create-period");
    setErrorMsg(null);
    setFeedback(null);
    try {
      const entryIso = entryDateLocal.trim()
        ? new Date(entryDateLocal.trim()).toISOString()
        : null;
      const res = await fetch("/api/inventory/periods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: selectedOrgId || null,
          branchId: selectedOrgId ? entryBranchId || orgBranches[0]?.id || null : null,
          vehicleId,
          stockCategory,
          thirdPartyAuthorizationRef: authRef.trim() || null,
          stockEntryAt: entryIso,
          retroactiveReason: retroReason.trim() || null,
          acquisitionCostMinor: parseMajorToMinorCurrency(acqCostMajor, currencyCode),
          prepCostMinor: parseMajorToMinorCurrency(prepCostMajor, currencyCode) ?? 0,
          askingPriceMinor: parseMajorToMinorCurrency(askingMajor, currencyCode),
          currencyCode
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiError(data, "Não foi possível registrar entrada no estoque."));
        return;
      }
      setRetroReason("");
      setAuthRef("");
      setFeedback("Entrada de ativo registrada em ciclo de estoque separado do anúncio.");
      await refreshData();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggleReserve(period: InventoryPeriodItem) {
    setBusyKey(`res-${period.id}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const nextStatus = period.stockStatus === "reserved" ? "in_stock" : "reserved";
      const res = await fetch(`/api/inventory/periods/${encodeURIComponent(period.id)}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stockStatus: nextStatus })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiError(data, "Falha ao atualizar status."));
        return;
      }
      setFeedback(
        nextStatus === "reserved"
          ? "Unidade reservada (permanência em estoque continua ativa sem encerrar ciclo)."
          : "Reserva liberada; unidade retornou para Em estoque."
      );
      await refreshData();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTransfer(period: InventoryPeriodItem) {
    const otherBranch = orgBranches.find((b) => b.id !== period.branchId);
    const targetBranchId = transferTargets[period.id] || otherBranch?.id || "";
    if (!targetBranchId) {
      setErrorMsg("Cadastre outra filial para transferir o veículo.");
      return;
    }
    setBusyKey(`trf-${period.id}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/inventory/periods/${encodeURIComponent(period.id)}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetBranchId,
          reason: "Transferência operacional entre filiais"
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiError(data, "Falha na transferência atômica."));
        return;
      }
      setFeedback("Transferência atômica concluída preservando idade consolidada na organização.");
      await refreshData();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRecordSale(period: InventoryPeriodItem) {
    const rawPrice = salePricesMajor[period.id] ?? "115000";
    const priceMinor = parseMajorToMinorCurrency(rawPrice, period.currencyCode);
    if (!priceMinor) {
      setErrorMsg("Informe um valor de venda válido.");
      return;
    }
    const confirmExit = Boolean(saleConfirmExit[period.id]);
    setBusyKey(`sale-${period.id}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/inventory/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: period.organizationId,
          branchId: period.branchId,
          periodId: period.id,
          vehicleId: period.vehicleId,
          salePriceMinor: priceMinor,
          acquisitionCostMinor: period.acquisitionCostMinor ?? 0,
          prepCostMinor: period.prepCostMinor ?? 0,
          holdingCostMinor: period.holdingCostAccumulatedMinor ?? 0,
          currencyCode: period.currencyCode,
          confirmPhysicalExit: confirmExit
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiError(data, "Falha ao registrar venda declarada."));
        return;
      }
      setFeedback(
        confirmExit
          ? "Venda declarada e saída física confirmada no estoque."
          : "Venda declarada registrada (saída física mantida em aberto até confirmação explícita)."
      );
      await refreshData();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleExitPeriod(
    period: InventoryPeriodItem,
    exitReason: "sale" | "return" | "withdrawal"
  ) {
    setBusyKey(`exit-${period.id}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/inventory/periods/${encodeURIComponent(period.id)}/exit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exitReason })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiError(data, "Falha ao registrar saída."));
        return;
      }
      setFeedback(`Saída física registrada (${exitReason}). Reentrada futura abrirá novo ciclo.`);
      await refreshData();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleOpenBatchSheets(listingIds: string[]) {
    if (listingIds.length === 0) return;
    setBusyKey("batch-sheets");
    setErrorMsg(null);
    try {
      if (selectedOrgId && listingIds.length > 1) {
        const res = await fetch(
          `/api/organizations/${encodeURIComponent(selectedOrgId)}/listings/sheets-batch`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ listingIds, formatCode: "sheet_a4" })
          }
        );
        if (res.ok) {
          const data = (await res.json()) as { items: SheetDataItem[] };
          setBatchSheetItems(data.items);
          return;
        }
      }
      const kitRes = await fetch(`/api/listings/${encodeURIComponent(listingIds[0]!)}/share-kit`);
      if (kitRes.ok) {
        const kit = (await kitRes.json()) as { sheetData: SheetDataItem };
        setBatchSheetItems([kit.sheetData]);
      } else {
        setErrorMsg("Não foi possível carregar dados da ficha para impressão.");
      }
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div
      className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6"
      data-testid="inventory-console"
    >
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Badge variant="accent">
              <PackageCheck className="h-3 w-3" aria-hidden="true" />
              Marco 3 · Estoque & Permanência
            </Badge>
            <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">{tM3("inventoryTitle")}</h1>
            <p className="mt-1 max-w-3xl text-sm text-[#969DA6]">{tM3("inventorySubtitle")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/app/crm"
              className="inline-flex h-9 items-center rounded-lg bg-[#FF6B00] px-3 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
            >
              CRM WhatsApp →
            </Link>
            <Link
              href="/app"
              className="inline-flex h-9 items-center rounded-lg border border-[#363B42] px-3 text-xs text-[#969DA6] hover:text-[#F4F5F7]"
            >
              ← Central da Conta
            </Link>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            label="Contexto (Organização ou Virtual)"
            value={selectedOrgId}
            onChange={(e) => void handleContextChange(e.target.value, "")}
            options={[
              ...organizations.map((o) => ({ value: o.id, label: `${o.name} (${o.orgType})` })),
              { value: "", label: "Loja Virtual (Autônomo PRO)" }
            ]}
            data-testid="inventory-org-select"
          />
          {selectedOrgId ? (
            <Select
              label="Visão (Consolidada ou Filial)"
              value={selectedBranchFilter}
              onChange={(e) => void handleContextChange(selectedOrgId, e.target.value)}
              options={[
                { value: "", label: "Consolidada da organização" },
                ...orgBranches.map((b) => ({ value: b.id, label: `${b.name} (${b.city})` }))
              ]}
              data-testid="inventory-branch-filter"
            />
          ) : null}
          <div className="flex items-end gap-2 lg:col-span-2">
            <Button
              type="button"
              size="sm"
              variant={tab === "stock" ? "primary" : "secondary"}
              onClick={() => setTab("stock")}
              iconLeft={<Clock className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="inventory-tab-stock"
            >
              Estoque, Ciclos & Transferências
            </Button>
            <Button
              type="button"
              size="sm"
              variant={tab === "dashboard" ? "primary" : "secondary"}
              onClick={() => setTab("dashboard")}
              iconLeft={<BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="inventory-tab-dashboard"
            >
              Dashboard Aging, Financeiro & Eventos
            </Button>
            {selectedOrgId ? (
              <Button
                type="button"
                size="sm"
                variant={tab === "qr_metrics" ? "primary" : "secondary"}
                onClick={() => setTab("qr_metrics")}
                iconLeft={<QrCode className="h-3.5 w-3.5" aria-hidden="true" />}
                data-testid="inventory-tab-qr-metrics"
              >
                Métricas QR & Vendedores
              </Button>
            ) : null}
          </div>
        </div>
      </section>

      {errorMsg ? (
        <div
          role="alert"
          data-testid="inventory-console-error"
          className="rounded-lg border border-rose-500/40 bg-rose-950/20 px-4 py-3 text-xs text-rose-300"
        >
          {errorMsg}
        </div>
      ) : null}

      {feedback ? (
        <div
          role="status"
          data-testid="inventory-console-feedback"
          className="rounded-lg border border-emerald-500/40 bg-emerald-950/20 px-4 py-3 text-xs text-emerald-300"
        >
          {feedback}
        </div>
      ) : null}

      {tab === "qr_metrics" && selectedOrgId ? (
        <QrMetricsDashboard organizationId={selectedOrgId} />
      ) : null}

      {tab === "stock" ? (
        <div className="space-y-6">
          {selectedSheetListingIds.length > 0 || batchSheetItems.length > 0 ? (
            <div className="space-y-4 rounded-xl border border-[#FF6B00]/40 bg-[#1C1F23] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#F4F5F7]">
                  {selectedSheetListingIds.length} veículo(s) selecionado(s) para ficha comercial
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void handleOpenBatchSheets(selectedSheetListingIds)}
                    disabled={selectedSheetListingIds.length === 0 || busyKey === "batch-sheets"}
                    data-testid="inventory-batch-print-btn"
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    Imprimir Fichas em Lote ({selectedSheetListingIds.length})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setSelectedSheetListingIds([]);
                      setBatchSheetItems([]);
                    }}
                  >
                    Limpar seleção
                  </Button>
                </div>
              </div>
              {batchSheetItems.length > 0 ? (
                <CommercialSheetStudio
                  items={batchSheetItems}
                  organizationId={selectedOrgId || null}
                  onClose={() => setBatchSheetItems([])}
                />
              ) : null}
            </div>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>Registrar Entrada de Ativo em Estoque (Novo Ciclo)</CardTitle>
              <CardDescription>
                Separa a entrada efetiva no estoque (`stock_entry_at`) da data de publicação e venda.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {vehicles.length === 0 ? (
                <div className="space-y-2 rounded-lg border border-[#363B42] bg-[#121416] p-4">
                  <p className="text-[#969DA6]">
                    Cadastre primeiro uma unidade física em Meus Veículos para dar entrada no estoque.
                  </p>
                  <Link
                    href="/app/vehicles"
                    className="inline-flex h-8 items-center rounded-md bg-[#FF6B00] px-3 font-semibold text-[#121416]"
                  >
                    Cadastrar unidade física
                  </Link>
                </div>
              ) : (
                <form onSubmit={handleCreatePeriod} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Select
                      label="Veículo físico"
                      value={vehicleId}
                      onChange={(e) => setVehicleId(e.target.value)}
                      options={vehicles.map((v) => ({
                        value: v.id,
                        label: `${v.modelYear} · ${v.exteriorColor ?? "Padrão"} (${v.id.slice(0, 6)})`
                      }))}
                      data-testid="inv-entry-vehicle-select"
                    />
                    {selectedOrgId ? (
                      <Select
                        label="Filial de entrada"
                        value={entryBranchId}
                        onChange={(e) => setEntryBranchId(e.target.value)}
                        options={orgBranches.map((b) => ({
                          value: b.id,
                          label: `${b.name} (${b.city})`
                        }))}
                        data-testid="inv-entry-branch-select"
                      />
                    ) : null}
                    <Select
                      label="Modalidade do estoque"
                      value={stockCategory}
                      onChange={(e) =>
                        setStockCategory(
                          e.target.value as
                            | "owned"
                            | "consigned"
                            | "intermediated"
                            | "shared"
                            | "virtual"
                        )
                      }
                      options={[
                        { value: "owned", label: "Próprio (owned)" },
                        { value: "consigned", label: "Consignado (terceiro)" },
                        { value: "intermediated", label: "Intermediado (terceiro)" },
                        { value: "shared", label: "Compartilhado autorizado" },
                        { value: "virtual", label: "Virtual / sob encomenda" }
                      ]}
                      data-testid="inv-entry-category-select"
                    />
                    <Select
                      label="Moeda"
                      value={currencyCode}
                      onChange={(e) => setCurrencyCode(e.target.value as CurrencyCode)}
                      options={[
                        { value: "BRL", label: "BRL" },
                        { value: "PYG", label: "PYG" },
                        { value: "USD", label: "USD" }
                      ]}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Input
                      label="Entrada retroativa (opcional, ISO/local)"
                      type="datetime-local"
                      value={entryDateLocal}
                      onChange={(e) => setEntryDateLocal(e.target.value)}
                      data-testid="inv-entry-date-input"
                    />
                    <Input
                      label="Justificativa retroativa (se > 24h)"
                      placeholder="Ex.: Nota fiscal de entrada emitida anteriormente"
                      value={retroReason}
                      onChange={(e) => setRetroReason(e.target.value)}
                      data-testid="inv-entry-retro-input"
                    />
                    <Input
                      label="Autorização de terceiro (se consignado)"
                      placeholder="Contrato-123"
                      value={authRef}
                      onChange={(e) => setAuthRef(e.target.value)}
                      data-testid="inv-entry-authref-input"
                    />
                    <Input
                      label="Custo aquisição (unidade principal)"
                      value={acqCostMajor}
                      onChange={(e) => setAcqCostMajor(e.target.value)}
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Input
                      label="Custo preparação"
                      value={prepCostMajor}
                      onChange={(e) => setPrepCostMajor(e.target.value)}
                    />
                    <Input
                      label="Preço pedido"
                      value={askingMajor}
                      onChange={(e) => setAskingMajor(e.target.value)}
                    />
                    <div className="flex items-end">
                      <Button
                        type="submit"
                        size="sm"
                        variant="primary"
                        loading={busyKey === "create-period"}
                        iconLeft={<PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                        data-testid="inv-entry-submit-btn"
                      >
                        Registrar entrada em estoque
                      </Button>
                    </div>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>

          <div className="space-y-3" data-testid="inventory-periods-list">
            {periods.length === 0 ? (
              <Card>
                <CardContent className="p-6 text-xs text-[#969DA6]">
                  Nenhum ciclo de estoque registrado neste contexto ainda.
                </CardContent>
              </Card>
            ) : (
              periods.map((p) => {
                const otherBranches = orgBranches.filter((b) => b.id !== p.branchId);
                const isOpen = p.stockExitAt === null;
                async function handleOpenBatchSheets(listingIds: string[]) {
    if (listingIds.length === 0) return;
    setBusyKey("batch-sheets");
    setErrorMsg(null);
    try {
      if (selectedOrgId && listingIds.length > 1) {
        const res = await fetch(
          `/api/organizations/${encodeURIComponent(selectedOrgId)}/listings/sheets-batch`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ listingIds, formatCode: "sheet_a4" })
          }
        );
        if (res.ok) {
          const data = (await res.json()) as { items: SheetDataItem[] };
          setBatchSheetItems(data.items);
          return;
        }
      }
      const kitRes = await fetch(`/api/listings/${encodeURIComponent(listingIds[0]!)}/share-kit`);
      if (kitRes.ok) {
        const kit = (await kitRes.json()) as { sheetData: SheetDataItem };
        setBatchSheetItems([kit.sheetData]);
      } else {
        setErrorMsg("Não foi possível carregar dados da ficha para impressão.");
      }
    } finally {
      setBusyKey(null);
    }
  }

  return (
                  <Card key={p.id} data-testid={`inventory-period-card-${p.id}`}>
                    <CardHeader>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <CardTitle>
                            {p.vehicleLabel} · Ciclo #{p.cycleNumber}
                          </CardTitle>
                          <CardDescription>
                            {p.branchName ? `Filial: ${p.branchName}` : "Estoque Virtual"} · Modalidade:{" "}
                            {p.stockCategory} · Entrada: {p.stockEntryAt}
                          </CardDescription>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {p.listingId ? (
                            <>
                              <label className="flex cursor-pointer items-center gap-1 rounded border border-[#363B42] bg-[#282C31] px-2 py-1 text-[11px] text-[#F4F5F7]">
                                <input
                                  type="checkbox"
                                  checked={selectedSheetListingIds.includes(p.listingId)}
                                  onChange={(e) => {
                                    const lid = p.listingId!;
                                    setSelectedSheetListingIds((prev) =>
                                      e.target.checked
                                        ? [...prev, lid]
                                        : prev.filter((id) => id !== lid)
                                    );
                                  }}
                                  data-testid={`select-sheet-${p.listingId}`}
                                />
                                Selecionar ficha
                              </label>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => void handleOpenBatchSheets([p.listingId!])}
                                data-testid={`reprint-sheet-${p.listingId}`}
                              >
                                <Printer className="h-3 w-3" aria-hidden="true" />
                                Ficha
                              </Button>
                            </>
                          ) : null}
                          <Badge variant={isOpen ? "ok" : "default"}>{p.stockStatus}</Badge>
                          <Badge variant="accent">
                            {p.consolidatedElapsedDays.toFixed(1)} dias ({p.agingBucket})
                          </Badge>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3 text-xs">
                      <div className="grid grid-cols-1 gap-2 rounded border border-[#363B42] bg-[#121416] p-3 sm:grid-cols-3">
                        <div>
                          <span className="text-[#969DA6]">Saída física:</span>{" "}
                          <span className="text-[#F4F5F7]">
                            {p.stockExitAt ?? "Em aberto no pátio"}
                          </span>
                        </div>
                        <div>
                          <span className="text-[#969DA6]">Venda declarada:</span>{" "}
                          <span className="text-[#F4F5F7]">
                            {p.saleAt ?? "Não registrada"}
                          </span>
                        </div>
                        <div>
                          <span className="text-[#969DA6]">Duração filial / consolidada:</span>{" "}
                          <span className="text-[#F4F5F7]">
                            {p.elapsedDays.toFixed(1)}d / {p.consolidatedElapsedDays.toFixed(1)}d
                          </span>
                        </div>
                      </div>

                      {isOpen ? (
                        <div className="space-y-3">
                          <div className="flex flex-wrap gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              loading={busyKey === `res-${p.id}`}
                              onClick={() => void handleToggleReserve(p)}
                              data-testid={`reserve-period-btn-${p.id}`}
                            >
                              {p.stockStatus === "reserved" ? "Liberar reserva" : "Reservar ativo"}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              loading={busyKey === `exit-${p.id}`}
                              onClick={() => void handleExitPeriod(p, "withdrawal")}
                              iconLeft={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
                              data-testid={`exit-period-btn-${p.id}`}
                            >
                              Registrar saída (retirada)
                            </Button>
                          </div>

                          {selectedOrgId && otherBranches.length > 0 ? (
                            <div className="flex flex-wrap items-end gap-2 rounded border border-[#363B42] bg-[#1C1F23] p-2.5">
                              <div className="min-w-[180px] flex-1">
                                <Select
                                  label="Transferir atômicamente para filial"
                                  value={transferTargets[p.id] ?? otherBranches[0]!.id}
                                  onChange={(e) =>
                                    setTransferTargets((prev) => ({
                                      ...prev,
                                      [p.id]: e.target.value
                                    }))
                                  }
                                  options={otherBranches.map((b) => ({
                                    value: b.id,
                                    label: `${b.name} (${b.city})`
                                  }))}
                                  data-testid={`transfer-select-${p.id}`}
                                />
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                loading={busyKey === `trf-${p.id}`}
                                onClick={() => void handleTransfer(p)}
                                iconLeft={
                                  <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                }
                                data-testid={`transfer-btn-${p.id}`}
                              >
                                Transferir filial
                              </Button>
                            </div>
                          ) : null}

                          <div className="flex flex-wrap items-end gap-2 rounded border border-[#363B42] bg-[#1C1F23] p-2.5">
                            <div className="min-w-[160px] flex-1">
                              <Input
                                label="Valor da venda declarada"
                                value={salePricesMajor[p.id] ?? "115000"}
                                onChange={(e) =>
                                  setSalePricesMajor((prev) => ({
                                    ...prev,
                                    [p.id]: e.target.value
                                  }))
                                }
                                data-testid={`sale-price-input-${p.id}`}
                              />
                            </div>
                            <label className="flex cursor-pointer items-center gap-1.5 pb-2 text-[#F4F5F7]">
                              <input
                                type="checkbox"
                                checked={Boolean(saleConfirmExit[p.id])}
                                onChange={(e) =>
                                  setSaleConfirmExit((prev) => ({
                                    ...prev,
                                    [p.id]: e.target.checked
                                  }))
                                }
                                data-testid={`sale-confirm-exit-${p.id}`}
                              />
                              <span>Confirmar saída física agora</span>
                            </label>
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              loading={busyKey === `sale-${p.id}`}
                              onClick={() => void handleRecordSale(p)}
                              iconLeft={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                              data-testid={`record-sale-btn-${p.id}`}
                            >
                              Registrar venda
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </CardContent>
                  </Card>
                );
              })
            )}
          </div>
        </div>
      ) : tab === "dashboard" ? (
        <div className="space-y-6" data-testid="inventory-dashboard-panel">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader>
                <CardDescription>Ativos em estoque atual</CardDescription>
                <CardTitle data-testid="dash-active-count">{dashboard.activeCount}</CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-[#969DA6]">
                {dashboard.insufficientActiveData
                  ? "Dados insuficientes"
                  : `Média: ${dashboard.activeAverageDays?.toFixed(1)}d · Mediana: ${dashboard.activeMedianDays?.toFixed(1)}d`}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardDescription>Permanência dos vendidos</CardDescription>
                <CardTitle data-testid="dash-sold-days">
                  {dashboard.insufficientSoldData
                    ? "Dados insuficientes"
                    : `${dashboard.soldAverageDays?.toFixed(1)} dias`}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-[#969DA6]">
                Vendidos: {dashboard.soldCount} · Outras saídas: {dashboard.otherExitsCount}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardDescription>Capital imobilizado próprio vs consignado</CardDescription>
                <CardTitle className="flex items-center gap-1.5 text-base">
                  <DollarSign className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                  {dashboard.financialSummary.accessRestricted
                    ? "Restrito (RBAC finance.view)"
                    : formatMinorCurrency(
                        dashboard.financialSummary.ownedImmobilizedCapitalMinor ?? 0,
                        currencyCode,
                        locale
                      )}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-[#969DA6]">
                {dashboard.financialSummary.accessRestricted
                  ? "Sem permissão finance.view"
                  : `Consignado/terceiros: ${formatMinorCurrency(dashboard.financialSummary.consignedImmobilizedCapitalMinor ?? 0, currencyCode, locale)}`}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardDescription>Faturamento & Lucro Bruto Declarado</CardDescription>
                <CardTitle className="flex items-center gap-1.5 text-base">
                  <TrendingUp className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                  {dashboard.financialSummary.accessRestricted
                    ? "Restrito"
                    : formatMinorCurrency(
                        dashboard.financialSummary.declaredRevenueMinor ?? 0,
                        currencyCode,
                        locale
                      )}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-xs text-[#969DA6]">
                {dashboard.financialSummary.accessRestricted
                  ? "Somente perfil financeiro/proprietário"
                  : `Lucro: ${formatMinorCurrency(dashboard.financialSummary.grossProfitMinor ?? 0, currencyCode, locale)} (${dashboard.financialSummary.averageMarginPct ?? 0}%)`}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Distribuição de Aging por Faixa (0–30, 31–60, 61–90, 90+ dias)</CardTitle>
              <CardDescription>
                Contagem ativa em pátio distinguindo estoque próprio de consignado/terceiros.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-64 w-full" data-testid="aging-chart-container">
                {isClient ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dashboard.agingBuckets}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#363B42" />
                      <XAxis dataKey="bucket" stroke="#969DA6" fontSize={12} />
                      <YAxis stroke="#969DA6" fontSize={12} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#1C1F23",
                          borderColor: "#363B42",
                          color: "#F4F5F7"
                        }}
                      />
                      <Bar dataKey="ownedCount" name="Próprio" fill="#FF6B00" radius={[4, 4, 0, 0]} />
                      <Bar
                        dataKey="consignedCount"
                        name="Consignado/Terceiros"
                        fill="#38bdf8"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  Alertas de Baixa Rotatividade ({dashboard.lowRotationAlerts.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {dashboard.lowRotationAlerts.length === 0 ? (
                  <p className="text-[#969DA6]">Nenhum ativo acima de 60 dias em estoque.</p>
                ) : (
                  dashboard.lowRotationAlerts.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between rounded border border-amber-500/30 bg-amber-950/15 px-3 py-2"
                    >
                      <span>{item.vehicleLabel}</span>
                      <Badge variant="warning">{item.consolidatedElapsedDays.toFixed(1)} dias</Badge>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Métricas de Anúncios, Vitrine e Buscas</CardTitle>
                <CardDescription>
                  CTR calculado sobre cliques reais; zero resultados destacados sem estimativas falsas.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <div className="rounded border border-[#363B42] bg-[#121416] p-3">
                    <p className="text-[#969DA6]">Visualizações anúncios</p>
                    <p className="text-lg font-bold text-[#F4F5F7]">
                      {dashboard.analyticsSummary.listingViews}
                    </p>
                  </div>
                  <div className="rounded border border-[#363B42] bg-[#121416] p-3">
                    <p className="text-[#969DA6]">Visitantes únicos</p>
                    <p className="text-lg font-bold text-[#F4F5F7]">
                      {dashboard.analyticsSummary.uniqueVisitors ?? 0}
                    </p>
                  </div>
                  <div className="rounded border border-[#363B42] bg-[#121416] p-3">
                    <p className="text-[#969DA6]">Cliques WhatsApp (anúncios)</p>
                    <p className="text-lg font-bold text-[#FF9140]">
                      {dashboard.analyticsSummary.listingWhatsappClicks}
                    </p>
                  </div>
                  <div className="rounded border border-[#363B42] bg-[#121416] p-3">
                    <p className="text-[#969DA6]">Visitas na vitrine</p>
                    <p className="text-lg font-bold text-[#F4F5F7]">
                      {dashboard.analyticsSummary.storeViews}
                    </p>
                  </div>
                  <div className="rounded border border-[#363B42] bg-[#121416] p-3">
                    <p className="text-[#969DA6]">Contatos revelados</p>
                    <p className="text-lg font-bold text-[#F4F5F7]">
                      {dashboard.analyticsSummary.contactRevealed ?? 0}
                    </p>
                  </div>
                  <div className="rounded border border-[#363B42] bg-[#121416] p-3">
                    <p className="text-[#969DA6]">CTR real</p>
                    <p className="text-lg font-bold text-[#F4F5F7]">
                      {dashboard.analyticsSummary.ctrPct != null
                        ? `${dashboard.analyticsSummary.ctrPct}%`
                        : "Sem impressões"}
                    </p>
                  </div>
                  <div className="rounded border border-[#363B42] bg-[#121416] p-3">
                    <p className="text-[#969DA6]">Compartilhamentos</p>
                    <p className="text-lg font-bold text-[#F4F5F7]">
                      {dashboard.analyticsSummary.listingShares ?? 0}
                    </p>
                  </div>
                  <div className="rounded border border-[#363B42] bg-[#121416] p-3">
                    <p className="text-[#969DA6]">Comparações / Favoritos</p>
                    <p className="text-lg font-bold text-[#F4F5F7]">
                      {dashboard.analyticsSummary.listingCompares ?? 0} /{" "}
                      {dashboard.analyticsSummary.listingFavorites ?? 0}
                    </p>
                  </div>
                  <div className="rounded border border-[#363B42] bg-[#121416] p-3">
                    <p className="text-[#969DA6]">Buscas sem resultado</p>
                    <p className="text-lg font-bold text-[#F4F5F7]">
                      {dashboard.analyticsSummary.zeroResultSearches}
                    </p>
                  </div>
                </div>
                {dashboard.analyticsSummary.topSearchQueries.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[#969DA6]">Mais buscados:</span>
                    {dashboard.analyticsSummary.topSearchQueries.map((q) => (
                      <Badge key={q} variant="default">
                        {q}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>

          <Card data-testid="oldest-active-assets-card">
            <CardHeader>
              <CardTitle>
                Ativos Mais Antigos em Estoque ({dashboard.oldestActiveAssets.length})
              </CardTitle>
              <CardDescription>
                Ordenados pela permanência consolidada em dias corridos de 24h.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {dashboard.oldestActiveAssets.length === 0 ? (
                <p className="text-[#969DA6]">Dados insuficientes: nenhum ativo em estoque.</p>
              ) : (
                dashboard.oldestActiveAssets.slice(0, 8).map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#363B42] bg-[#121416] px-3 py-2"
                  >
                    <div>
                      <p className="font-semibold text-[#F4F5F7]">{item.vehicleLabel}</p>
                      <p className="text-[11px] text-[#969DA6]">
                        {item.branchName ?? "Virtual / Geral"} · {item.stockCategory}
                      </p>
                    </div>
                    <Badge
                      variant={item.consolidatedElapsedDays > 60 ? "warning" : "default"}
                    >
                      {item.consolidatedElapsedDays.toFixed(1)} dias
                    </Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card data-testid="financial-by-branch-card">
              <CardHeader>
                <CardTitle>Desempenho por Filial</CardTitle>
                <CardDescription>
                  Vendas registradas, faturamento declarado e lucro bruto.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {dashboard.financialSummary.accessRestricted ? (
                  <p className="text-[#969DA6]">Acesso restrito pela permissão finance.view.</p>
                ) : dashboard.financialSummary.byBranch.length === 0 ? (
                  <p className="text-[#969DA6]">Nenhuma venda registrada ainda.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="border-b border-[#363B42] text-[#969DA6]">
                        <tr>
                          <th className="py-1.5 pr-2">Filial</th>
                          <th className="py-1.5 pr-2 text-right">Vendas</th>
                          <th className="py-1.5 pr-2 text-right">Faturamento</th>
                          <th className="py-1.5 text-right">Lucro bruto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#363B42]/60">
                        {dashboard.financialSummary.byBranch.map((row) => (
                          <tr key={row.label}>
                            <td className="py-1.5 pr-2 font-medium text-[#F4F5F7]">{row.label}</td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">{row.salesCount}</td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {formatMinorCurrency(row.revenueMinor, currencyCode, locale)}
                            </td>
                            <td className="py-1.5 text-right text-emerald-400 tabular-nums">
                              {formatMinorCurrency(row.grossProfitMinor, currencyCode, locale)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card data-testid="financial-by-seller-card">
              <CardHeader>
                <CardTitle>Desempenho por Vendedor</CardTitle>
                <CardDescription>
                  Vendas registradas, faturamento declarado e lucro bruto.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {dashboard.financialSummary.accessRestricted ? (
                  <p className="text-[#969DA6]">Acesso restrito pela permissão finance.view.</p>
                ) : dashboard.financialSummary.bySeller.length === 0 ? (
                  <p className="text-[#969DA6]">Nenhuma venda registrada ainda.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left">
                      <thead className="border-b border-[#363B42] text-[#969DA6]">
                        <tr>
                          <th className="py-1.5 pr-2">Vendedor</th>
                          <th className="py-1.5 pr-2 text-right">Vendas</th>
                          <th className="py-1.5 pr-2 text-right">Faturamento</th>
                          <th className="py-1.5 text-right">Lucro bruto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#363B42]/60">
                        {dashboard.financialSummary.bySeller.map((row) => (
                          <tr key={row.label}>
                            <td className="py-1.5 pr-2 font-medium text-[#F4F5F7]">{row.label}</td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">{row.salesCount}</td>
                            <td className="py-1.5 pr-2 text-right tabular-nums">
                              {formatMinorCurrency(row.revenueMinor, currencyCode, locale)}
                            </td>
                            <td className="py-1.5 text-right text-emerald-400 tabular-nums">
                              {formatMinorCurrency(row.grossProfitMinor, currencyCode, locale)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
