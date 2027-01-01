"use client";

import {
  AlertTriangle,
  CheckCircle2,
  History,
  RefreshCw,
  Search,
  ShieldCheck
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface IdentityAuditItem {
  id: string;
  provisionalVehicleId: string | null;
  canonicalVehicleId: string;
  draftId: string | null;
  resolutionAction: string;
  mismatch: Record<string, unknown> | null;
  reviewStatus: string;
  createdAt: string;
}

interface DisputeItem {
  id: string;
  vehicleId: string;
  targetType: string;
  targetId: string;
  reason: string;
  evidenceNotes: string | null;
  status: string;
  resolutionNotes: string | null;
  supersedingEventId: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

interface FlaggedOdometerItem {
  id: string;
  vehicleId: string;
  readingKm: number;
  rawValue: number | null;
  originalUnit: string;
  sourceLabel: string;
  recordedAt: string;
  reviewNote: string | null;
}

interface OperationalMetricsPayload {
  totalDraftsCount: number;
  draftsWithVinCount: number;
  publishedListingsCount: number;
  totalVehiclesCount: number;
  totalPhotoHistoryCount: number;
  totalDamageRecordsCount: number;
  totalMaintenanceDocumentsCount: number;
  totalInspectionsCount: number;
  totalReportsGeneratedCount: number;
  sponsoredReportsCount: number;
  totalAvailabilityChecksCount: number;
  totalAcquisitionsEvaluatedCount: number;
}

interface OverviewPayload {
  pendingIdentityAuditsCount: number;
  openDisputesCount: number;
  flaggedOdometersCount: number;
  totalSnapshotsCount: number;
  totalPassagesCount: number;
  pendingIdentityAudits: IdentityAuditItem[];
  openDisputes: DisputeItem[];
  flaggedOdometerRecords: FlaggedOdometerItem[];
  metrics?: OperationalMetricsPayload | null;
}

interface LookupResult {
  vehicle: {
    id: string;
    configurationSummary: string | null;
    manufactureYear: number;
    modelYear: number;
    originMarketCode: string;
    saleCountryCode: string;
    maskedIdentifier: string;
    currentOdometerKm: number | null;
    status: string;
  };
  eligibility: {
    status: string;
    eligible: boolean;
    manufactureYear: number | null;
    vehicleAgeYears: number | null;
    maxAgeYears: number;
    reason: string;
    odometerReadingsCount: number;
    listingSnapshotsCount: number;
    historyEventsCount: number;
    maintenanceRecordsCount: number;
    inspectionsCount: number;
    photoHistoryCount: number;
  };
  snapshots: Array<{
    id: string;
    listingId: string;
    version: number;
    triggerEvent: string;
    status: string;
    amountMinor: number;
    currencyCode: string;
    city: string;
    countryCode: string;
    odometerKm: number | null;
    effectiveAt: string;
  }>;
  passages: Array<{
    id: string;
    passageType: string;
    countryCode: string;
    regionGeneralized: string | null;
    startedAt: string;
    endedAt: string | null;
    endReason: string | null;
    status: string;
  }>;
  odometerRecords: Array<{
    id: string;
    readingKm: number;
    rawValue: number | null;
    originalUnit: string;
    sourceLabel: string;
    rollbackReviewFlagged: boolean;
    reviewNote: string | null;
    recordedAt: string;
  }>;
  damageRecords: Array<{
    id: string;
    componentZone: string;
    damageType: string;
    status: string;
    notes: string | null;
    observedAt: string;
  }>;
  inspections: Array<{
    id: string;
    inspectionType: string;
    summary: string;
    performedAt: string;
    measurements: Array<{
      id: string;
      componentKey: string;
      metricType: string;
      measuredValue: string;
      unit: string;
    }>;
  }>;
  historyEvents: Array<{
    id: string;
    eventType: string;
    title: string;
    summary: string;
    status: string;
    supersedesEventId: string | null;
    occurredAt: string;
  }>;
}

export function AutoPassportAdminPanel() {
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Busca por POST (nunca VIN em URL/query string)
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [lookupResult, setLookupResult] = useState<LookupResult | null>(null);

  // Notas rápidas por item
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/autopassport/overview", { cache: "no-store" });
      const body = (await res.json().catch(() => null)) as
        | (OverviewPayload & { detail?: { message?: string } | string })
        | null;
      if (!res.ok || !body || typeof body.pendingIdentityAuditsCount !== "number") {
        const msg =
          typeof body?.detail === "string"
            ? body.detail
            : body?.detail?.message ?? "Não foi possível carregar o painel AutoPassport.";
        setErrorMsg(msg);
        return;
      }
      setOverview(body);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/autopassport/overview", { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as
          | (OverviewPayload & { detail?: { message?: string } | string })
          | null;
        if (cancelled) return;
        if (!res.ok || !body || typeof body.pendingIdentityAuditsCount !== "number") {
          const msg =
            typeof body?.detail === "string"
              ? body.detail
              : body?.detail?.message ?? "Não foi possível carregar o painel AutoPassport.";
          setErrorMsg(msg);
          return;
        }
        setOverview(body);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleLookup(e: FormEvent) {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearching(true);
    setErrorMsg(null);
    setLookupResult(null);
    try {
      const res = await fetch("/api/admin/autopassport/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: searchQuery.trim() })
      });
      const body = (await res.json().catch(() => null)) as
        | (LookupResult & { detail?: { message?: string } | string })
        | null;
      if (!res.ok || !body || !body.vehicle) {
        const msg =
          typeof body?.detail === "string"
            ? body.detail
            : body?.detail?.message ?? "Veículo não encontrado.";
        setErrorMsg(msg);
        return;
      }
      setLookupResult(body);
    } finally {
      setSearching(false);
    }
  }

  async function handleReviewIdentityAudit(auditId: string, decision: "resolved" | "rejected") {
    setBusyId(auditId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `/api/admin/autopassport/identity-audits/${encodeURIComponent(auditId)}/review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            notes: resolutionNotes[auditId]?.trim() || "Revisado via Admin Console."
          })
        }
      );
      if (!res.ok) {
        setErrorMsg("Falha ao atualizar revisão de identidade.");
        return;
      }
      setStatusMsg("Revisão de divergência de identidade registrada.");
      await loadOverview();
    } finally {
      setBusyId(null);
    }
  }

  async function handleResolveDispute(
    disputeId: string,
    decision: "approved_corrected" | "rejected"
  ) {
    setBusyId(disputeId);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `/api/admin/autopassport/disputes/${encodeURIComponent(disputeId)}/resolve`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            resolutionNotes:
              resolutionNotes[disputeId]?.trim() ||
              (decision === "approved_corrected"
                ? "Correção aprovada mediante auditoria interna."
                : "Contestação improcedente após verificação.")
          })
        }
      );
      if (!res.ok) {
        setErrorMsg("Falha ao finalizar contestação.");
        return;
      }
      setStatusMsg("Contestação resolvida e registrada na trilha de auditoria.");
      await loadOverview();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6" data-testid="admin-autopassport-panel">
      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-[#939BA3]">Divergências VIN</p>
            <p className="mt-1 text-2xl font-bold text-[#FF8426] tabular-nums">
              {overview?.pendingIdentityAuditsCount ?? "—"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-[#939BA3]">Contestações abertas</p>
            <p className="mt-1 text-2xl font-bold text-amber-300 tabular-nums">
              {overview?.openDisputesCount ?? "—"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-[#939BA3]">Quedas de km</p>
            <p className="mt-1 text-2xl font-bold text-rose-300 tabular-nums">
              {overview?.flaggedOdometersCount ?? "—"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-[#939BA3]">Snapshots</p>
            <p className="mt-1 text-2xl font-bold text-[#F3F4F6] tabular-nums">
              {overview?.totalSnapshotsCount ?? "—"}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-[11px] text-[#939BA3]">Passagens comerciais</p>
            <p className="mt-1 text-2xl font-bold text-[#F3F4F6] tabular-nums">
              {overview?.totalPassagesCount ?? "—"}
            </p>
          </CardContent>
        </Card>
      </div>

      {overview?.metrics ? (
        <div
          className="grid grid-cols-1 gap-4 md:grid-cols-3"
          data-testid="admin-autopassport-metrics"
        >
          <Card className="min-w-0">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-[#F3F4F6]">Funil de Anúncios</CardTitle>
              <CardDescription className="text-[11px]">
                Rascunhos, vínculo VIN e anúncios publicados (sem PII)
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-[#25292F] p-2">
                <p className="text-lg font-bold text-[#F3F4F6] tabular-nums">
                  {overview.metrics.totalDraftsCount}
                </p>
                <p className="text-[10px] text-[#939BA3]">Rascunhos</p>
              </div>
              <div className="rounded-lg bg-[#25292F] p-2">
                <p className="text-lg font-bold text-[#FF8426] tabular-nums">
                  {overview.metrics.draftsWithVinCount}
                </p>
                <p className="text-[10px] text-[#939BA3]">Com VIN</p>
              </div>
              <div className="rounded-lg bg-[#25292F] p-2">
                <p className="text-lg font-bold text-emerald-300 tabular-nums">
                  {overview.metrics.publishedListingsCount}
                </p>
                <p className="text-[10px] text-[#939BA3]">Publicados</p>
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-[#F3F4F6]">Cobertura Histórica</CardTitle>
              <CardDescription className="text-[11px]">
                Ativos acumulados no AutoPassport
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2 text-center sm:grid-cols-3">
              <div className="rounded-lg bg-[#25292F] p-2">
                <p className="text-base font-bold text-[#F3F4F6] tabular-nums">
                  {overview.metrics.totalVehiclesCount}
                </p>
                <p className="text-[10px] text-[#939BA3]">Veículos</p>
              </div>
              <div className="rounded-lg bg-[#25292F] p-2">
                <p className="text-base font-bold text-[#F3F4F6] tabular-nums">
                  {overview.metrics.totalPhotoHistoryCount}
                </p>
                <p className="text-[10px] text-[#939BA3]">Fotos hist.</p>
              </div>
              <div className="rounded-lg bg-[#25292F] p-2">
                <p className="text-base font-bold text-amber-300 tabular-nums">
                  {overview.metrics.totalDamageRecordsCount}
                </p>
                <p className="text-[10px] text-[#939BA3]">Avarias</p>
              </div>
              <div className="rounded-lg bg-[#25292F] p-2">
                <p className="text-base font-bold text-[#F3F4F6] tabular-nums">
                  {overview.metrics.totalMaintenanceDocumentsCount}
                </p>
                <p className="text-[10px] text-[#939BA3]">Docs/PDFs</p>
              </div>
              <div className="rounded-lg bg-[#25292F] p-2 sm:col-span-2">
                <p className="text-base font-bold text-[#F3F4F6] tabular-nums">
                  {overview.metrics.totalInspectionsCount}
                </p>
                <p className="text-[10px] text-[#939BA3]">Inspeções técnicas</p>
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm text-[#F3F4F6]">Comercial & AutoTrade</CardTitle>
              <CardDescription className="text-[11px]">
                Consultas, relatórios emitidos e avaliações salvas
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-lg bg-[#25292F] p-2">
                <p className="text-base font-bold text-[#F3F4F6] tabular-nums">
                  {overview.metrics.totalAvailabilityChecksCount}
                </p>
                <p className="text-[10px] text-[#939BA3]">Consultas VIN</p>
              </div>
              <div className="rounded-lg bg-[#25292F] p-2">
                <p className="text-base font-bold text-[#FF8426] tabular-nums">
                  {overview.metrics.totalReportsGeneratedCount}
                </p>
                <p className="text-[10px] text-[#939BA3]">AutoReports</p>
              </div>
              <div className="rounded-lg bg-[#25292F] p-2">
                <p className="text-base font-bold text-emerald-300 tabular-nums">
                  {overview.metrics.sponsoredReportsCount}
                </p>
                <p className="text-[10px] text-[#939BA3]">Patrocinados</p>
              </div>
              <div className="rounded-lg bg-[#25292F] p-2">
                <p className="text-base font-bold text-[#F3F4F6] tabular-nums">
                  {overview.metrics.totalAcquisitionsEvaluatedCount}
                </p>
                <p className="text-[10px] text-[#939BA3]">AutoTrade eval.</p>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {statusMsg ? (
        <p role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
          {statusMsg}
        </p>
      ) : null}
      {errorMsg ? (
        <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
          {errorMsg}
        </p>
      ) : null}

      {/* Busca segura por POST (nunca VIN em URL) */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
                Busca Administrativa AutoPassport
              </CardTitle>
              <CardDescription>
                Consulte por ID interno ou VIN/Chassi via POST seguro (nunca registrado em URLs ou logs).
              </CardDescription>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={loading}
              onClick={() => void loadOverview()}
              iconLeft={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            >
              Atualizar filas
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={(e) => void handleLookup(e)} className="flex flex-wrap gap-2">
            <div className="min-w-[260px] flex-1">
              <Input
                label="ID do veículo ou VIN/Chassi"
                placeholder="Ex.: 9BRBLWHE0N0123456 ou UUID"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                data-testid="admin-autopassport-search-input"
              />
            </div>
            <div className="flex items-end">
              <Button
                type="submit"
                variant="primary"
                loading={searching}
                iconLeft={<Search className="h-4 w-4" aria-hidden="true" />}
                data-testid="admin-autopassport-search-btn"
              >
                Consultar histórico
              </Button>
            </div>
          </form>

          {lookupResult ? (
            <div className="space-y-4 rounded-xl border border-[#363B42] bg-[#141619]/70 p-4 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[#F3F4F6]">
                    {lookupResult.vehicle.configurationSummary ?? "Veículo sem catálogo vinculado"}
                  </p>
                  <p className="text-[#A7ADB7]">
                    Fab./Mod.: {lookupResult.vehicle.manufactureYear}/{lookupResult.vehicle.modelYear} ·{" "}
                    <span className="font-mono">{lookupResult.vehicle.maskedIdentifier}</span> ·{" "}
                    {lookupResult.vehicle.saleCountryCode}
                  </p>
                </div>
                <Badge variant={lookupResult.eligibility.eligible ? "ok" : "warning"}>
                  {lookupResult.eligibility.eligible ? "Elegível AutoReport" : lookupResult.eligibility.status}
                </Badge>
              </div>
              <p className="text-[11px] text-[#A7ADB7]">{lookupResult.eligibility.reason}</p>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="rounded-lg border border-[#363B42] bg-[#181B20] p-3">
                  <p className="font-semibold text-[#F3F4F6]">
                    Snapshots ({lookupResult.snapshots.length})
                  </p>
                  <ul className="mt-2 space-y-1 text-[11px] text-[#A7ADB7]">
                    {lookupResult.snapshots.slice(0, 6).map((s) => (
                      <li key={s.id}>
                        v{s.version} · {s.triggerEvent} · {s.status} · {s.city}/{s.countryCode}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-lg border border-[#363B42] bg-[#181B20] p-3">
                  <p className="font-semibold text-[#F3F4F6]">
                    Odômetro ({lookupResult.odometerRecords.length})
                  </p>
                  <ul className="mt-2 space-y-1 text-[11px] text-[#A7ADB7]">
                    {lookupResult.odometerRecords.slice(0, 6).map((o) => (
                      <li key={o.id} className={o.rollbackReviewFlagged ? "text-amber-300" : ""}>
                        {o.readingKm.toLocaleString("pt-BR")} km ({o.originalUnit}) · {o.sourceLabel}
                        {o.rollbackReviewFlagged ? " [revisão]" : ""}
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-lg border border-[#363B42] bg-[#181B20] p-3">
                  <p className="font-semibold text-[#F3F4F6]">
                    Eventos ({lookupResult.historyEvents.length}) · Inspeções ({lookupResult.inspections.length})
                  </p>
                  <ul className="mt-2 space-y-1 text-[11px] text-[#A7ADB7]">
                    {lookupResult.historyEvents.slice(0, 6).map((ev) => (
                      <li key={ev.id}>
                        [{ev.status}] {ev.title}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Fila de Divergências de Identidade (Decisão A4) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <AlertTriangle className="h-4 w-4 text-amber-400" aria-hidden="true" />
            Fila de Divergências de Identidade (VIN)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          {!overview || overview.pendingIdentityAudits.length === 0 ? (
            <p className="text-[#939BA3]">Nenhuma divergência pendente de revisão.</p>
          ) : (
            overview.pendingIdentityAudits.map((item) => (
              <div
                key={item.id}
                className="space-y-2 rounded-lg border border-[#363B42] bg-[#25292F] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#F3F4F6]">
                    Veículo canônico: <span className="font-mono">{item.canonicalVehicleId.slice(0, 8)}…</span>
                  </span>
                  <Badge variant="warning">{item.reviewStatus}</Badge>
                </div>
                <Input
                  label="Nota de revisão"
                  value={resolutionNotes[item.id] ?? ""}
                  onChange={(e) =>
                    setResolutionNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                  }
                  placeholder="Observação auditada..."
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    loading={busyId === item.id}
                    onClick={() => void handleReviewIdentityAudit(item.id, "resolved")}
                    iconLeft={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                  >
                    Marcar resolvida
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    loading={busyId === item.id}
                    onClick={() => void handleReviewIdentityAudit(item.id, "rejected")}
                  >
                    Rejeitar
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Fila de Contestações */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
            Fila de Contestações de Dados
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          {!overview || overview.openDisputes.length === 0 ? (
            <p className="text-[#939BA3]">Nenhuma contestação aberta no momento.</p>
          ) : (
            overview.openDisputes.map((d) => (
              <div
                key={d.id}
                className="space-y-2 rounded-lg border border-[#363B42] bg-[#25292F] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#F3F4F6]">
                    {d.targetType} · veículo <span className="font-mono">{d.vehicleId.slice(0, 8)}…</span>
                  </span>
                  <Badge variant="warning">{d.status}</Badge>
                </div>
                <p className="text-[#A7ADB7]">{d.reason}</p>
                <Input
                  label="Nota de resolução auditada"
                  value={resolutionNotes[d.id] ?? ""}
                  onChange={(e) =>
                    setResolutionNotes((prev) => ({ ...prev, [d.id]: e.target.value }))
                  }
                  placeholder="Justificativa da decisão..."
                />
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    loading={busyId === d.id}
                    onClick={() => void handleResolveDispute(d.id, "approved_corrected")}
                  >
                    Aprovar e corrigir (versionado)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    loading={busyId === d.id}
                    onClick={() => void handleResolveDispute(d.id, "rejected")}
                  >
                    Indeferir
                  </Button>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
