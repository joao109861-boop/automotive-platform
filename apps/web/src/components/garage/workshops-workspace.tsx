"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { CheckCircle2, Search, Wrench } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import type { AppointmentItem, ServiceRequestItem } from "@/components/garage/garage-workspace";
import { formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface WorkshopItem {
  id: string;
  organizationId: string;
  name: string;
  countryCode: string;
  city: string;
  regionLabel: string;
  commercialAddress: string | null;
  providerCategories: string[];
  certifications: string[];
  specializedMakes: string[];
  monthlySubscriptionStatus: string;
  externalPaymentNotice: string;
}

export interface WorkshopOrgSummary {
  id: string;
  name: string;
  orgType: string;
  countryCode: "BR" | "PY";
}

export function WorkshopsWorkspace({
  initialWorkshops,
  workshopOrgs,
  initialWorkshopRequests,
  initialAppointments
}: {
  initialWorkshops: WorkshopItem[];
  workshopOrgs: WorkshopOrgSummary[];
  initialWorkshopRequests: ServiceRequestItem[];
  initialAppointments: AppointmentItem[];
}) {
  const tWs = useTranslations("workshops");
  const tPortal = useTranslations("portal");
  const locale = useLocale() as SupportedLocale;

  const [workshops, setWorkshops] = useState<WorkshopItem[]>(initialWorkshops);
  const [cityFilter, setCityFilter] = useState("");
  const [requests, setRequests] = useState<ServiceRequestItem[]>(initialWorkshopRequests);
  const [appointments, setAppointments] = useState<AppointmentItem[]>(initialAppointments);

  const [orgId, setOrgId] = useState(workshopOrgs[0]?.id ?? "");
  const [wsName, setWsName] = useState("AutoTech Especializada Híbridos");
  const [wsCity, setWsCity] = useState("Curitiba");
  const [wsAddress, setWsAddress] = useState("Av. Sete de Setembro, 950");
  const [wsCategory, setWsCategory] = useState("mechanics");

  const [quoteInputs, setQuoteInputs] = useState<
    Record<string, { parts: string; labor: string; days: string; warranty: string }>
  >({});
  const [completeInputs, setCompleteInputs] = useState<
    Record<string, { odometer: string; proof: string }>
  >({});

  const [busy, setBusy] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const myWorkshop = workshops.find((w) => workshopOrgs.some((o) => o.id === w.organizationId));

  async function refreshPortal() {
    const [wsRes, reqRes, apptRes] = await Promise.all([
      fetch(`/api/workshops${cityFilter.trim() ? `?city=${encodeURIComponent(cityFilter.trim())}` : ""}`, {
        cache: "no-store"
      }),
      fetch("/api/service-requests?scope=workshop", { cache: "no-store" }),
      fetch("/api/appointments", { cache: "no-store" })
    ]);
    if (wsRes.ok) setWorkshops((await wsRes.json()) as WorkshopItem[]);
    if (reqRes.ok) setRequests((await reqRes.json()) as ServiceRequestItem[]);
    if (apptRes.ok) setAppointments((await apptRes.json()) as AppointmentItem[]);
  }

  async function handleFilterDirectory(event: FormEvent) {
    event.preventDefault();
    const qs = cityFilter.trim() ? `?city=${encodeURIComponent(cityFilter.trim())}` : "";
    const res = await fetch(`/api/workshops${qs}`, { cache: "no-store" });
    if (res.ok) setWorkshops((await res.json()) as WorkshopItem[]);
  }

  async function handleRegisterWorkshop(event: FormEvent) {
    event.preventDefault();
    if (!orgId) return;
    setBusy("register");
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/workshops", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: orgId,
          name: wsName.trim(),
          countryCode: "BR",
          city: wsCity.trim(),
          regionLabel: "Centro",
          commercialAddress: wsAddress.trim() || null,
          providerCategories: [wsCategory, "inspection"],
          certifications: ["Diagnóstico Técnico"],
          specializedMakes: ["Toyota", "GWM"]
        })
      });
      const data = (await res.json().catch(() => null)) as {
        id?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !data?.id) {
        setErrorMsg(data?.detail?.message ?? "Falha ao cadastrar oficina.");
        return;
      }
      await refreshPortal();
      setStatusMsg("Oficina cadastrada no portal AutoService.");
    } finally {
      setBusy(null);
    }
  }

  async function handleSubmitQuote(reqId: string) {
    if (!myWorkshop) {
      setErrorMsg("Cadastre uma oficina para enviar orçamentos.");
      return;
    }
    const vals = quoteInputs[reqId] ?? {
      parts: "42000",
      labor: "28000",
      days: "1",
      warranty: "180"
    };
    setBusy(`quote-${reqId}`);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/service-requests/${encodeURIComponent(reqId)}/quotes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workshopId: myWorkshop.id,
          partsCostMinor: Number(vals.parts),
          laborCostMinor: Number(vals.labor),
          currencyCode: "BRL",
          estimatedDays: Number(vals.days),
          warrantyDays: Number(vals.warranty),
          notes: "Orçamento detalhado sujeito à conferência física; pagamento na oficina."
        })
      });
      const data = (await res.json().catch(() => null)) as {
        id?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !data?.id) {
        setErrorMsg(data?.detail?.message ?? "Falha ao enviar orçamento.");
        return;
      }
      await refreshPortal();
      setStatusMsg("Orçamento enviado ao solicitante.");
    } finally {
      setBusy(null);
    }
  }

  async function handleCompleteAppointment(apptId: string) {
    const vals = completeInputs[apptId] ?? { odometer: "28200", proof: "NF-OS-2026-991" };
    setBusy(`comp-${apptId}`);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/appointments/${encodeURIComponent(apptId)}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceCode: "oil_filters",
          completionOdometerKm: vals.odometer.trim() ? Number(vals.odometer) : null,
          proofReference: vals.proof.trim() || null,
          completionNotes: "Serviço executado e comprovado pela oficina no AutoPassport."
        })
      });
      const data = (await res.json().catch(() => null)) as {
        maintenanceRecordId?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !data?.maintenanceRecordId) {
        setErrorMsg(data?.detail?.message ?? "Falha ao concluir agendamento.");
        return;
      }
      await refreshPortal();
      setStatusMsg("Atendimento concluído e registrado no AutoPassport do cliente.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <Badge variant="accent">{tWs("badge")}</Badge>
            <h1 className="text-2xl font-bold text-[#F4F5F7]">{tWs("title")}</h1>
            <p className="max-w-3xl text-sm text-[#969DA6]">{tWs("subtitle")}</p>
            <p className="text-xs text-[#FF9140]">{tWs("externalPaymentNotice")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/historico-veicular"
              className="rounded-lg border border-[#363B42] bg-[#282C31] px-3.5 py-2 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Histórico Veicular
            </Link>
            <Link
              href="/app/garage"
              className="rounded-lg border border-[#363B42] bg-[#282C31] px-3.5 py-2 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Minha Garagem
            </Link>
            <Link href="/app" className="text-xs text-[#FF9140] hover:underline">
              ← {tPortal("backToHub")}
            </Link>
          </div>
        </div>

        {statusMsg ? (
          <p
            role="status"
            data-testid="workshops-status-msg"
            className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200"
          >
            {statusMsg}
          </p>
        ) : null}
        {errorMsg ? (
          <p
            role="alert"
            data-testid="workshops-error-msg"
            className="mt-4 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
          >
            {errorMsg}
          </p>
        ) : null}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Wrench className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              Portal da Oficina / Prestador
            </CardTitle>
            <CardDescription>
              Requer perfil e organização `workshop` cadastrados na Central da Conta.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            {workshopOrgs.length === 0 ? (
              <p className="text-[#969DA6]">
                Ative o perfil Oficina/Prestador e crie uma organização `workshop` em{" "}
                <Link href="/app" className="font-semibold text-[#FF9140] underline">
                  Central da Conta
                </Link>
                .
              </p>
            ) : !myWorkshop ? (
              <form onSubmit={handleRegisterWorkshop} className="space-y-3">
                <Select
                  label="Organização workshop"
                  value={orgId}
                  onChange={(e) => setOrgId(e.target.value)}
                  data-testid="ws-org-select"
                  options={workshopOrgs.map((o) => ({ value: o.id, label: o.name }))}
                />
                <Input
                  label="Nome comercial da oficina"
                  value={wsName}
                  onChange={(e) => setWsName(e.target.value)}
                  data-testid="ws-name-input"
                  required
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Input
                    label="Cidade"
                    value={wsCity}
                    onChange={(e) => setWsCity(e.target.value)}
                    data-testid="ws-city-input"
                    required
                  />
                  <Select
                    label="Especialidade principal"
                    value={wsCategory}
                    onChange={(e) => setWsCategory(e.target.value)}
                    options={[
                      { value: "mechanics", label: "Mecânica Geral" },
                      { value: "auto_electric", label: "Autoelétrica / Híbrido" },
                      { value: "detailing", label: "Estética" },
                      { value: "tires_wheels", label: "Pneus e Rodas" },
                      { value: "bodywork", label: "Funilaria" },
                      { value: "inspection", label: "Inspeção" }
                    ]}
                  />
                </div>
                <Input
                  label="Endereço comercial"
                  value={wsAddress}
                  onChange={(e) => setWsAddress(e.target.value)}
                  data-testid="ws-address-input"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={busy === "register"}
                  data-testid="ws-register-btn"
                >
                  Ativar oficina no AutoService
                </Button>
              </form>
            ) : (
              <div className="space-y-3">
                <div className="rounded-lg border border-emerald-500/40 bg-[#1C1F23] p-3">
                  <p className="font-semibold text-[#F4F5F7]">{myWorkshop.name}</p>
                  <p className="text-[#969DA6]">
                    {myWorkshop.city} · Categorias: {myWorkshop.providerCategories.join(", ")}
                  </p>
                </div>

                <p className="font-semibold text-[#F4F5F7]">
                  Solicitações Abertas para Orçamento ({requests.length})
                </p>
                {requests.map((req) => {
                  const vals = quoteInputs[req.id] ?? {
                    parts: "42000",
                    labor: "28000",
                    days: "1",
                    warranty: "180"
                  };
                  return (
                    <div
                      key={req.id}
                      data-testid={`ws-req-${req.id}`}
                      className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <strong className="text-[#F4F5F7]">{req.title}</strong>
                        <Badge variant="accent">{req.status}</Badge>
                      </div>
                      <p className="text-[#969DA6]">
                        {req.city} · ID: {req.maskedIdentifier} · {req.description}
                      </p>
                      {req.status === "open" || req.status === "quoted" ? (
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          <Input
                            label="Peças (cent.)"
                            type="number"
                            value={vals.parts}
                            onChange={(e) =>
                              setQuoteInputs((prev) => ({
                                ...prev,
                                [req.id]: { ...vals, parts: e.target.value }
                              }))
                            }
                            data-testid={`quote-parts-input-${req.id}`}
                          />
                          <Input
                            label="Mão de obra"
                            type="number"
                            value={vals.labor}
                            onChange={(e) =>
                              setQuoteInputs((prev) => ({
                                ...prev,
                                [req.id]: { ...vals, labor: e.target.value }
                              }))
                            }
                            data-testid={`quote-labor-input-${req.id}`}
                          />
                          <Input
                            label="Prazo (d)"
                            type="number"
                            value={vals.days}
                            onChange={(e) =>
                              setQuoteInputs((prev) => ({
                                ...prev,
                                [req.id]: { ...vals, days: e.target.value }
                              }))
                            }
                            data-testid={`quote-days-input-${req.id}`}
                          />
                          <div className="flex items-end">
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              className="w-full"
                              loading={busy === `quote-${req.id}`}
                              onClick={() => void handleSubmitQuote(req.id)}
                              data-testid={`quote-submit-btn-${req.id}`}
                            >
                              Enviar ({formatMinorCurrency(Number(vals.parts) + Number(vals.labor), "BRL", locale)})
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}

                <p className="font-semibold text-[#F4F5F7]">
                  Agenda de Atendimentos ({appointments.length})
                </p>
                {appointments.map((appt) => {
                  const comp = completeInputs[appt.id] ?? {
                    odometer: "28200",
                    proof: "NF-OS-2026-991"
                  };
                  return (
                    <div
                      key={appt.id}
                      data-testid={`ws-appt-${appt.id}`}
                      className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#F4F5F7]">
                          Agenda {appt.scheduledFor.slice(0, 10)}
                        </span>
                        <Badge variant={appt.status === "completed" ? "ok" : "warning"}>
                          {appt.status}
                        </Badge>
                      </div>
                      {appt.status === "scheduled" ? (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <Input
                            label="Km conclusão"
                            type="number"
                            value={comp.odometer}
                            onChange={(e) =>
                              setCompleteInputs((prev) => ({
                                ...prev,
                                [appt.id]: { ...comp, odometer: e.target.value }
                              }))
                            }
                            data-testid={`complete-odom-input-${appt.id}`}
                          />
                          <Input
                            label="Comprovante / OS"
                            value={comp.proof}
                            onChange={(e) =>
                              setCompleteInputs((prev) => ({
                                ...prev,
                                [appt.id]: { ...comp, proof: e.target.value }
                              }))
                            }
                            data-testid={`complete-proof-input-${appt.id}`}
                          />
                          <div className="flex items-end">
                            <Button
                              type="button"
                              variant="primary"
                              size="sm"
                              className="w-full"
                              loading={busy === `comp-${appt.id}`}
                              onClick={() => void handleCompleteAppointment(appt.id)}
                              data-testid={`complete-appt-btn-${appt.id}`}
                            >
                              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                              Concluir & Comprovar
                            </Button>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Search className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              Diretório de Oficinas & Prestadores ({workshops.length})
            </CardTitle>
            <CardDescription>
              Busca por cidade e categorias homologadas sem cobrança integrada.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <form onSubmit={handleFilterDirectory} className="flex gap-2">
              <div className="flex-1">
                <Input
                  value={cityFilter}
                  onChange={(e) => setCityFilter(e.target.value)}
                  placeholder="Filtrar por cidade (ex.: Curitiba)"
                />
              </div>
              <Button type="submit" variant="secondary" size="sm">
                Filtrar
              </Button>
            </form>

            <div className="space-y-2.5">
              {workshops.length === 0 ? (
                <p className="text-[#969DA6]">Nenhuma oficina encontrada para o filtro informado.</p>
              ) : (
                workshops.map((w) => (
                  <div
                    key={w.id}
                    data-testid={`workshop-card-${w.id}`}
                    className="space-y-1 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-[#F4F5F7]">{w.name}</strong>
                      <Badge variant="default">
                        {w.city} ({w.countryCode})
                      </Badge>
                    </div>
                    <p className="text-[#969DA6]">
                      Especialidades: {w.providerCategories.join(", ")} · Marcas:{" "}
                      {w.specializedMakes.join(", ") || "Multimarcas"}
                    </p>
                    <p className="text-[11px] text-[#FF9140]">{w.externalPaymentNotice}</p>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
