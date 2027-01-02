"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  CalendarCheck,
  Gauge,
  ShieldCheck,
  Wrench
} from "lucide-react";
import { useState, type FormEvent } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import { formatMileageKm, formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface PassportPayload {
  vehicleId: string;
  configurationId: string | null;
  maskedIdentifier: string;
  modelYear: number;
  originMarketCode: string;
  currentOdometerKm: number | null;
  hasRollbackReviewFlag: boolean;
  previousOwnersCount: number;
  previousOwnerIdentityProtected: boolean;
  odometerRecords: Array<{
    id: string;
    readingKm: number;
    recordedAt: string;
    evidenceLevel: string;
    sourceLabel: string;
    rollbackReviewFlagged: boolean;
    reviewNote: string | null;
  }>;
  maintenanceRecords: Array<{
    id: string;
    vehicleId: string;
    workshopId: string | null;
    serviceCode: string | null;
    title: string;
    category: string;
    performedAt: string;
    odometerKm: number | null;
    totalCostMinor: number | null;
    currencyCode: "BRL" | "PYG" | "USD";
    evidenceLevel: string;
    proofDocumentRef: string | null;
    warrantyDays: number | null;
    notes: string | null;
  }>;
  historyEvents: Array<{
    id: string;
    eventType: string;
    evidenceLevel: string;
    title: string;
    summary: string;
    occurredAt: string;
  }>;
}

export interface MaintenancePlanPayload {
  vehicleId: string;
  configurationId: string | null;
  planStatus: "available_authorized" | "unavailable_no_authorized_manual";
  currentOdometerKm: number | null;
  monthlyKm: number;
  severeUsage: boolean;
  manualEdition: {
    id: string;
    title: string;
    editionYear: number;
    marketCode: string;
    officialSourceUrl: string | null;
    distributionPolicyStatus: string;
  } | null;
  rules: Array<{
    serviceCode: string;
    title: string;
    category: string;
    intervalKm: number;
    intervalMonths: number;
    severeUsageApplied: boolean;
    lastPerformedKm: number | null;
    lastPerformedAt: string | null;
    nextDueKm: number | null;
    kmRemaining: number | null;
    projectedMonthsToDue: number | null;
    proofStatus: "confirmed" | "unconfirmed_no_proof";
    status: string;
    sourceSectionRef: string | null;
  }>;
  disclaimer: string;
}

export interface ServiceRequestItem {
  id: string;
  vehicleId: string;
  maskedIdentifier: string;
  category: string;
  title: string;
  description: string;
  countryCode: string;
  city: string;
  preferredDate: string | null;
  odometerKm: number | null;
  status: string;
  quotes: Array<{
    id: string;
    workshopId: string;
    workshopName: string;
    partsCostMinor: number;
    laborCostMinor: number;
    totalCostMinor: number;
    currencyCode: "BRL" | "PYG" | "USD";
    estimatedDays: number;
    warrantyDays: number;
    notes: string | null;
    status: string;
    paymentNotice: string;
  }>;
  createdAt: string;
}

export interface AppointmentItem {
  id: string;
  serviceRequestId: string;
  workshopName: string;
  vehicleId: string;
  scheduledFor: string;
  status: string;
  proofReference: string | null;
  maintenanceRecordId: string | null;
  paymentNotice: string;
}

export function GarageWorkspace({
  vehicles,
  initialPassport,
  initialPlan,
  initialRequests,
  initialAppointments
}: {
  vehicles: readonly PhysicalVehicleItem[];
  initialPassport: PassportPayload | null;
  initialPlan: MaintenancePlanPayload | null;
  initialRequests: ServiceRequestItem[];
  initialAppointments: AppointmentItem[];
}) {
  const tGar = useTranslations("garage");
  const tPortal = useTranslations("portal");
  const locale = useLocale() as SupportedLocale;

  const [selectedVehicleId, setSelectedVehicleId] = useState(vehicles[0]?.id ?? "");
  const [passport, setPassport] = useState<PassportPayload | null>(initialPassport);
  const [plan, setPlan] = useState<MaintenancePlanPayload | null>(initialPlan);
  const [requests, setRequests] = useState<ServiceRequestItem[]>(initialRequests);
  const [appointments, setAppointments] = useState<AppointmentItem[]>(initialAppointments);

  const [monthlyKm, setMonthlyKm] = useState("1500");
  const [severeUsage, setSevereUsage] = useState(false);

  const [odoKm, setOdoKm] = useState("28000");
  const [odoSource, setOdoSource] = useState("Painel de instrumentos");

  const [maintTitle, setMaintTitle] = useState("Troca preventiva de filtros");
  const [maintOdom, setMaintOdom] = useState("28000");

  const [srCategory, setSrCategory] = useState("mechanics");
  const [srTitle, setSrTitle] = useState("Revisão 30.000 km · Óleo e Filtros");
  const [srDescription, setSrDescription] = useState(
    "Troca de óleo especificada e inspeção de freios e sistema híbrido."
  );
  const [srCity, setSrCity] = useState("Curitiba");

  const [busy, setBusy] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function refreshVehicleData(
    vehId: string,
    opts?: { customMonthlyKm?: string; customSevere?: boolean }
  ) {
    if (!vehId) return;
    const kmVal = opts?.customMonthlyKm ?? monthlyKm;
    const sevVal = opts?.customSevere ?? severeUsage;
    const [passRes, planRes, reqRes, apptRes] = await Promise.all([
      fetch(`/api/garage/vehicles/${encodeURIComponent(vehId)}/passport`, { cache: "no-store" }),
      fetch(
        `/api/garage/vehicles/${encodeURIComponent(vehId)}/maintenance-plan?monthlyKm=${encodeURIComponent(kmVal)}&severeUsage=${String(sevVal)}`,
        { cache: "no-store" }
      ),
      fetch("/api/service-requests?scope=mine", { cache: "no-store" }),
      fetch("/api/appointments", { cache: "no-store" })
    ]);
    if (passRes.ok) setPassport((await passRes.json()) as PassportPayload);
    if (planRes.ok) setPlan((await planRes.json()) as MaintenancePlanPayload);
    if (reqRes.ok) setRequests((await reqRes.json()) as ServiceRequestItem[]);
    if (apptRes.ok) setAppointments((await apptRes.json()) as AppointmentItem[]);
  }

  async function handleVehicleChange(nextId: string) {
    setSelectedVehicleId(nextId);
    setStatusMsg(null);
    setErrorMsg(null);
    await refreshVehicleData(nextId);
  }

  async function handleRecordOdometer(event: FormEvent) {
    event.preventDefault();
    if (!selectedVehicleId) return;
    setBusy("odometer");
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `/api/garage/vehicles/${encodeURIComponent(selectedVehicleId)}/odometer`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            readingKm: Number(odoKm),
            sourceLabel: odoSource.trim() || "Painel",
            evidenceLevel: "declared"
          })
        }
      );
      const data = (await res.json().catch(() => null)) as {
        rollbackReviewFlagged?: boolean;
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMsg(data?.detail?.message ?? "Falha ao registrar odômetro.");
        return;
      }
      await refreshVehicleData(selectedVehicleId);
      setStatusMsg(
        data?.rollbackReviewFlagged
          ? "Odômetro registrado com sinalização de revisão (queda de km detectada)."
          : "Odômetro atualizado no AutoPassport."
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleRecalculatePlan(event: FormEvent) {
    event.preventDefault();
    if (!selectedVehicleId) return;
    setBusy("plan");
    try {
      await refreshVehicleData(selectedVehicleId, {
        customMonthlyKm: monthlyKm,
        customSevere: severeUsage
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleRecordMaintenance(event: FormEvent) {
    event.preventDefault();
    if (!selectedVehicleId) return;
    setBusy("maint");
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `/api/garage/vehicles/${encodeURIComponent(selectedVehicleId)}/maintenance-records`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: maintTitle.trim(),
            category: "mechanics",
            performedAt: new Date().toISOString().slice(0, 10),
            odometerKm: maintOdom.trim() ? Number(maintOdom) : null,
            evidenceLevel: "declared"
          })
        }
      );
      if (!res.ok) {
        setErrorMsg("Falha ao registrar manutenção declarada.");
        return;
      }
      await refreshVehicleData(selectedVehicleId);
      setStatusMsg("Manutenção declarada gravada no AutoPassport.");
    } finally {
      setBusy(null);
    }
  }

  async function handleCreateServiceRequest(event: FormEvent) {
    event.preventDefault();
    if (!selectedVehicleId) return;
    setBusy("sr");
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/service-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId: selectedVehicleId,
          category: srCategory,
          title: srTitle.trim(),
          description: srDescription.trim(),
          countryCode: "BR",
          city: srCity.trim(),
          odometerKm: passport?.currentOdometerKm ?? null,
          authorizedShareVehicleHistory: true
        })
      });
      if (!res.ok) {
        setErrorMsg("Não foi possível criar a solicitação de serviço.");
        return;
      }
      await refreshVehicleData(selectedVehicleId);
      setStatusMsg("Solicitação aberta para orçamentos de oficinas especializadas.");
    } finally {
      setBusy(null);
    }
  }

  async function handleScheduleQuote(requestId: string, quoteId: string) {
    setBusy(`sched-${quoteId}`);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceRequestId: requestId,
          serviceQuoteId: quoteId,
          scheduledFor: "2026-12-20T10:00:00Z"
        })
      });
      if (!res.ok) {
        setErrorMsg("Falha ao agendar atendimento com a oficina.");
        return;
      }
      await refreshVehicleData(selectedVehicleId);
      setStatusMsg("Agendamento confirmado (pagamento realizado diretamente à oficina).");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <Badge variant="accent">{tGar("badge")}</Badge>
            <h1 className="text-2xl font-bold text-[#F4F5F7]">{tGar("title")}</h1>
            <p className="max-w-3xl text-sm text-[#969DA6]">{tGar("subtitle")}</p>
            <p className="text-xs text-[#FF9140]">{tGar("noFleetNotice")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/app/reports"
              className="rounded-lg border border-[#363B42] bg-[#282C31] px-3.5 py-2 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Meus Relatórios
            </Link>
            <Link
              href="/historico-veicular"
              className="rounded-lg border border-[#363B42] bg-[#282C31] px-3.5 py-2 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              AutoReport
            </Link>
            <Link
              href="/app/workshops"
              data-testid="garage-workshops-link"
              className="rounded-lg bg-[#FF6B00] px-3.5 py-2 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
            >
              Oficinas Especializadas
            </Link>
            <Link href="/app" className="text-xs text-[#FF9140] hover:underline">
              ← {tPortal("backToHub")}
            </Link>
          </div>
        </div>

        {vehicles.length > 0 ? (
          <div className="mt-4 max-w-md">
            <Select
              label="Veículo selecionado"
              value={selectedVehicleId}
              onChange={(e) => void handleVehicleChange(e.target.value)}
              data-testid="garage-vehicle-select"
              options={vehicles.map((v) => ({
                value: v.id,
                label: `${v.modelYear} · ${v.maskedIdentifier} (${v.originMarketCode})`
              }))}
            />
          </div>
        ) : (
          <p className="mt-4 text-xs text-[#969DA6]">
            Cadastre primeiro uma unidade física em{" "}
            <Link href="/app/vehicles" className="font-semibold text-[#FF9140] underline">
              Meus Veículos
            </Link>
            .
          </p>
        )}

        {statusMsg ? (
          <p
            role="status"
            data-testid="garage-status-msg"
            className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200"
          >
            {statusMsg}
          </p>
        ) : null}
        {errorMsg ? (
          <p
            role="alert"
            data-testid="garage-error-msg"
            className="mt-4 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
          >
            {errorMsg}
          </p>
        ) : null}
      </section>

      {passport ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="min-w-0" data-testid="passport-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                AutoPassport Permanente ({passport.maskedIdentifier})
              </CardTitle>
              <CardDescription>{tGar("rollbackNotice")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="flex flex-wrap gap-2">
                <Badge variant="default">Mercado origem: {passport.originMarketCode}</Badge>
                <Badge variant="default">
                  Odômetro atual:{" "}
                  {passport.currentOdometerKm !== null
                    ? formatMileageKm(passport.currentOdometerKm, locale)
                    : "Não informado"}
                </Badge>
                <Badge variant="ok">
                  Donos anteriores: {passport.previousOwnersCount} (PII protegida)
                </Badge>
              </div>

              {passport.hasRollbackReviewFlag ? (
                <div
                  data-testid="passport-rollback-alert"
                  className="flex items-start gap-2 rounded-lg border border-amber-500/50 bg-amber-950/30 p-3 text-amber-200"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Queda de quilometragem detectada; encaminhada para revisão técnica (sem
                    acusação automática de fraude).
                  </span>
                </div>
              ) : null}

              <form onSubmit={handleRecordOdometer} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Input
                  label="Nova leitura (km)"
                  type="number"
                  min="0"
                  value={odoKm}
                  onChange={(e) => setOdoKm(e.target.value)}
                  data-testid="odometer-reading-input"
                  required
                />
                <Input
                  label="Origem"
                  value={odoSource}
                  onChange={(e) => setOdoSource(e.target.value)}
                />
                <div className="flex items-end">
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    className="w-full"
                    loading={busy === "odometer"}
                    data-testid="odometer-submit-btn"
                  >
                    <Gauge className="h-4 w-4" aria-hidden="true" />
                    Registrar Km
                  </Button>
                </div>
              </form>

              <div data-testid="maintenance-records-list" className="space-y-2 border-t border-[#363B42] pt-3">
                <p className="font-semibold text-[#F4F5F7]">
                  Histórico de Manutenções ({passport.maintenanceRecords.length})
                </p>
                {passport.maintenanceRecords.length === 0 ? (
                  <p className="text-[#969DA6]">Nenhum serviço registrado no passaporte ainda.</p>
                ) : (
                  passport.maintenanceRecords.map((m) => (
                    <div
                      key={m.id}
                      data-testid={`record-item-${m.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-2.5"
                    >
                      <div>
                        <p className="font-semibold text-[#F4F5F7]">{m.title}</p>
                        <p className="text-[#969DA6]">
                          {m.performedAt.slice(0, 10)} ·{" "}
                          {m.odometerKm !== null ? `${m.odometerKm} km` : "Km N/I"}
                          {m.proofDocumentRef ? ` · Ref: ${m.proofDocumentRef}` : ""}
                        </p>
                      </div>
                      <Badge variant={m.evidenceLevel === "partner_verified" ? "ok" : "default"}>
                        {m.evidenceLevel}
                      </Badge>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0" data-testid="maintenance-plan-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                Manutenção por Km / Tempo & Uso Severo
              </CardTitle>
              <CardDescription>
                {plan?.manualEdition
                  ? `${plan.manualEdition.title} (${plan.manualEdition.distributionPolicyStatus})`
                  : tGar("unavailableManual")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <form onSubmit={handleRecalculatePlan} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Input
                  label="Km mensal estimado"
                  type="number"
                  min="100"
                  max="20000"
                  value={monthlyKm}
                  onChange={(e) => setMonthlyKm(e.target.value)}
                  data-testid="plan-monthly-km-input"
                />
                <div className="flex items-end pb-2">
                  <Checkbox
                    id="plan-severe-usage"
                    label="Uso severo"
                    checked={severeUsage}
                    onChange={(e) => setSevereUsage(e.target.checked)}
                    data-testid="plan-severe-usage-checkbox"
                  />
                </div>
                <div className="flex items-end">
                  <Button
                    type="submit"
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    loading={busy === "plan"}
                    data-testid="plan-recalc-btn"
                  >
                    Projetar
                  </Button>
                </div>
              </form>

              {plan?.planStatus === "unavailable_no_authorized_manual" || !plan?.rules.length ? (
                <p className="rounded-lg border border-[#363B42] bg-[#1C1F23] p-3 text-[#969DA6]">
                  {plan?.disclaimer ?? tGar("unavailableManual")}
                </p>
              ) : (
                <div className="space-y-2">
                  {plan.rules.map((r) => (
                    <div
                      key={r.serviceCode}
                      data-testid={`plan-rule-${r.serviceCode}`}
                      className="space-y-1 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="text-[#F4F5F7]">{r.title}</strong>
                        <Badge variant={r.proofStatus === "confirmed" ? "ok" : "warning"}>
                          {r.proofStatus === "confirmed"
                            ? tGar("confirmedProof")
                            : tGar("unconfirmedProof")}
                        </Badge>
                      </div>
                      <p className="text-[#969DA6] tabular-nums">
                        Intervalo: {r.intervalKm} km / {r.intervalMonths} meses · Próx.:{" "}
                        {r.nextDueKm ?? "N/D"} km · Previsão: {r.projectedMonthsToDue ?? "?"} mês(es)
                      </p>
                    </div>
                  ))}
                </div>
              )}

              <form
                onSubmit={handleRecordMaintenance}
                className="grid grid-cols-1 gap-2 border-t border-[#363B42] pt-3 sm:grid-cols-3"
              >
                <Input
                  label="Registro declarado"
                  value={maintTitle}
                  onChange={(e) => setMaintTitle(e.target.value)}
                  data-testid="maint-title-input"
                  required
                />
                <Input
                  label="Km"
                  type="number"
                  value={maintOdom}
                  onChange={(e) => setMaintOdom(e.target.value)}
                  data-testid="maint-odometer-input"
                />
                <div className="flex items-end">
                  <Button
                    type="submit"
                    variant="outline"
                    size="sm"
                    className="w-full"
                    loading={busy === "maint"}
                    data-testid="maint-submit-btn"
                  >
                    Salvar declarado
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card className="min-w-0 lg:col-span-2" data-testid="service-requests-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarCheck className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                Solicitar Orçamentos Comparáveis & Agendar Oficina
              </CardTitle>
              <CardDescription>
                Compare peças, mão de obra, prazo e garantia antes de agendar. Pagamento sempre
                direto à oficina fora da plataforma.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-6 text-xs lg:grid-cols-2">
              <form onSubmit={handleCreateServiceRequest} className="space-y-3">
                <Select
                  label="Especialidade"
                  value={srCategory}
                  onChange={(e) => setSrCategory(e.target.value)}
                  data-testid="sr-category-select"
                  options={[
                    { value: "mechanics", label: "Mecânica Geral / Preventiva" },
                    { value: "detailing", label: "Estética Automotiva" },
                    { value: "tires_wheels", label: "Pneus e Rodas" },
                    { value: "auto_electric", label: "Autoelétrica / Híbrido" },
                    { value: "bodywork", label: "Funilaria e Pintura" },
                    { value: "window_tint", label: "Películas" },
                    { value: "inspection", label: "Inspeção Pré-Compra" }
                  ]}
                />
                <Input
                  label="Título do serviço"
                  value={srTitle}
                  onChange={(e) => setSrTitle(e.target.value)}
                  data-testid="sr-title-input"
                  required
                />
                <Input
                  label="Descrição detalhada"
                  value={srDescription}
                  onChange={(e) => setSrDescription(e.target.value)}
                  data-testid="sr-description-input"
                  required
                />
                <Input
                  label="Cidade"
                  value={srCity}
                  onChange={(e) => setSrCity(e.target.value)}
                  data-testid="sr-city-input"
                  required
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={busy === "sr"}
                  data-testid="sr-submit-btn"
                >
                  Enviar solicitação às oficinas
                </Button>
              </form>

              <div className="space-y-3">
                <p className="font-semibold text-[#F4F5F7]">
                  Minhas Solicitações & Orçamentos ({requests.length})
                </p>
                {requests.length === 0 ? (
                  <p className="text-[#969DA6]">Nenhuma solicitação aberta ainda.</p>
                ) : (
                  requests.map((sr) => (
                    <div
                      key={sr.id}
                      data-testid={`sr-item-${sr.id}`}
                      className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-[#F4F5F7]">{sr.title}</strong>
                        <Badge variant={sr.status === "completed" ? "ok" : "accent"}>
                          {sr.status}
                        </Badge>
                      </div>
                      {sr.quotes.map((q) => (
                        <div
                          key={q.id}
                          data-testid={`quote-card-${q.id}`}
                          className="space-y-1.5 rounded border border-[#363B42] bg-[#282C31] p-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#F4F5F7]">{q.workshopName}</span>
                            <strong className="text-[#FF9140] tabular-nums">
                              {formatMinorCurrency(q.totalCostMinor, q.currencyCode, locale)}
                            </strong>
                          </div>
                          <p className="text-[#969DA6] tabular-nums">
                            Peças: {formatMinorCurrency(q.partsCostMinor, q.currencyCode, locale)} ·
                            Mão de obra:{" "}
                            {formatMinorCurrency(q.laborCostMinor, q.currencyCode, locale)} · Prazo:{" "}
                            {q.estimatedDays}d · Garantia: {q.warrantyDays}d
                          </p>
                          <p className="text-[11px] text-[#969DA6]">{q.paymentNotice}</p>
                          {sr.status !== "scheduled" && sr.status !== "completed" ? (
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              loading={busy === `sched-${q.id}`}
                              onClick={() => void handleScheduleQuote(sr.id, q.id)}
                              data-testid={`schedule-quote-${q.id}`}
                            >
                              Agendar com esta oficina
                            </Button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ))
                )}

                {appointments.length > 0 ? (
                  <div className="space-y-1.5 border-t border-[#363B42] pt-2">
                    <p className="font-semibold text-[#F4F5F7]">
                      Agendamentos ({appointments.length})
                    </p>
                    {appointments.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between rounded border border-[#363B42] bg-[#1C1F23] px-2.5 py-1.5"
                      >
                        <span>
                          {a.workshopName} · {a.scheduledFor.slice(0, 10)}
                        </span>
                        <Badge variant={a.status === "completed" ? "ok" : "default"}>
                          {a.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
