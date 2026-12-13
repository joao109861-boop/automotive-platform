"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import {
  CalendarCheck,
  ExternalLink,
  MessageCircleOff,
  PhoneCall,
  PlusCircle,
  UserPlus
} from "lucide-react";
import type { CurrencyCode } from "@automotive-platform/types";
import { parseMajorToMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export type CrmStageValue =
  | "interest"
  | "contact_confirmed"
  | "qualification"
  | "proposal"
  | "negotiation"
  | "won"
  | "lost";

export interface CrmContactItem {
  id: string;
  organizationId: string | null;
  name: string;
  phoneE164: string | null;
  email: string | null;
  city: string | null;
  countryCode: string;
  originChannel: string;
  createdAt: string;
}

export interface CrmActivityItem {
  id: string;
  leadId: string;
  activityType: string;
  summary: string;
  whatsappPayloadText: string | null;
  scheduledFor: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface CrmLeadItem {
  id: string;
  organizationId: string | null;
  branchId: string | null;
  contactId: string;
  contactName: string;
  contactPhone: string | null;
  assignedUserId: string | null;
  vehicleId: string | null;
  listingId: string | null;
  stage: CrmStageValue;
  budgetMinMinor: number | null;
  budgetMaxMinor: number | null;
  currencyCode: CurrencyCode;
  hasTradeIn: boolean;
  tradeInNotes: string | null;
  lossReason: string | null;
  whatsappClickCount: number;
  lastActivityAt: string;
  recentActivities: CrmActivityItem[];
}

export interface CrmOverviewPayload {
  contacts: CrmContactItem[];
  leads: CrmLeadItem[];
  funnelCounts: Record<string, number>;
  internalChatEnabled: boolean;
}

const STAGE_LABELS: Record<CrmStageValue, string> = {
  interest: "Interesse",
  contact_confirmed: "Contato confirmado",
  qualification: "Qualificação",
  proposal: "Proposta",
  negotiation: "Negociação",
  won: "Venda registrada",
  lost: "Perda"
};

function extractApiError(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "detail" in data) {
    const detail = (data as { detail?: { message?: string } }).detail;
    if (detail?.message) return detail.message;
  }
  return fallback;
}

export function CrmConsole({
  organizations,
  branches,
  vehicles,
  initialOrganizationId,
  initialOverview
}: {
  organizations: Array<{ id: string; name: string; orgType: string }>;
  branches: Array<{ id: string; organizationId: string; name: string; city: string }>;
  vehicles: Array<{ id: string; modelYear: number; exteriorColor: string | null }>;
  initialOrganizationId: string | null;
  initialOverview: CrmOverviewPayload;
}) {
  const tM3 = useTranslations("marco3");
  const [selectedOrgId, setSelectedOrgId] = useState(initialOrganizationId ?? "");
  const [overview, setOverview] = useState<CrmOverviewPayload>(initialOverview);

  const orgBranches = branches.filter((b) => !selectedOrgId || b.organizationId === selectedOrgId);

  // Contact form
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("+5541999110000");
  const [contactCity, setContactCity] = useState("Curitiba");

  // Lead form
  const [leadContactId, setLeadContactId] = useState(initialOverview.contacts[0]?.id ?? "");
  const [leadBranchId, setLeadBranchId] = useState(orgBranches[0]?.id ?? "");
  const [leadVehicleId, setLeadVehicleId] = useState(vehicles[0]?.id ?? "");
  const [leadBudgetMajor, setLeadBudgetMajor] = useState("120000");
  const [leadTradeNotes, setLeadTradeNotes] = useState("");

  // Per-lead controls
  const [stageEdits, setStageEdits] = useState<Record<string, CrmStageValue>>({});
  const [lossReasons, setLossReasons] = useState<Record<string, string>>({});
  const [actTypes, setActTypes] = useState<Record<string, string>>({});
  const [actSummaries, setActSummaries] = useState<Record<string, string>>({});
  const [whatsappLinks, setWhatsappLinks] = useState<
    Record<string, { url: string; notice: string }>
  >({});

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function refreshOverview(orgOverride?: string) {
    const orgId = orgOverride !== undefined ? orgOverride : selectedOrgId;
    const qs = orgId ? `?organizationId=${encodeURIComponent(orgId)}` : "";
    const res = await fetch(`/api/crm/overview${qs}`, { cache: "no-store" });
    if (res.ok) {
      const next = (await res.json()) as CrmOverviewPayload;
      setOverview(next);
      if (next.contacts[0]) {
        setLeadContactId((prev) => prev || next.contacts[0]!.id);
      }
    }
  }

  async function handleCreateContact(event: FormEvent) {
    event.preventDefault();
    setBusyKey("create-contact");
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/crm/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: selectedOrgId || null,
          name: contactName.trim(),
          phoneE164: contactPhone.trim() || null,
          city: contactCity.trim() || null,
          countryCode: "BR",
          originChannel: "whatsapp"
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiError(data, "Falha ao criar contato."));
        return;
      }
      setContactName("");
      setLeadContactId((data as CrmContactItem).id);
      setFeedback("Contato salvo no CRM.");
      await refreshOverview();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCreateLead(event: FormEvent) {
    event.preventDefault();
    setBusyKey("create-lead");
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/crm/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: selectedOrgId || null,
          branchId: selectedOrgId ? leadBranchId || orgBranches[0]?.id || null : null,
          contactId: leadContactId || overview.contacts[0]?.id,
          vehicleId: leadVehicleId || null,
          budgetMaxMinor: parseMajorToMinorCurrency(leadBudgetMajor, "BRL"),
          currencyCode: "BRL",
          hasTradeIn: Boolean(leadTradeNotes.trim()),
          tradeInNotes: leadTradeNotes.trim() || null
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiError(data, "Falha ao criar lead."));
        return;
      }
      setLeadTradeNotes("");
      setFeedback("Lead adicionado ao funil comercial.");
      await refreshOverview();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleWhatsAppIntent(lead: CrmLeadItem) {
    setBusyKey(`wa-${lead.id}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/crm/leads/${encodeURIComponent(lead.id)}/whatsapp-intent`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({})
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiError(data, "Falha ao registrar intenção WhatsApp."));
        return;
      }
      const parsed = data as {
        whatsappUrl: string;
        stageUnchangedNotice: string;
      };
      setWhatsappLinks((prev) => ({
        ...prev,
        [lead.id]: { url: parsed.whatsappUrl, notice: parsed.stageUnchangedNotice }
      }));
      setFeedback(parsed.stageUnchangedNotice);
      await refreshOverview();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUpdateStage(lead: CrmLeadItem) {
    const nextStage = stageEdits[lead.id] ?? lead.stage;
    setBusyKey(`stage-${lead.id}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/crm/leads/${encodeURIComponent(lead.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage: nextStage,
          lossReason: nextStage === "lost" ? (lossReasons[lead.id] ?? "").trim() : undefined
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiError(data, "Falha ao atualizar etapa."));
        return;
      }
      setFeedback(`Etapa atualizada para ${STAGE_LABELS[nextStage]}.`);
      await refreshOverview();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleAddActivity(leadId: string) {
    const summary = (actSummaries[leadId] ?? "").trim();
    if (!summary) {
      setErrorMsg("Descreva a atividade realizada (ex.: test-drive agendado).");
      return;
    }
    const activityType = actTypes[leadId] ?? "test_drive";
    setBusyKey(`act-${leadId}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/crm/leads/${encodeURIComponent(leadId)}/activities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ activityType, summary })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiError(data, "Falha ao registrar atividade."));
        return;
      }
      setActSummaries((prev) => ({ ...prev, [leadId]: "" }));
      setFeedback("Atividade manual registrada no histórico do lead.");
      await refreshOverview();
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div
      className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6"
      data-testid="crm-console"
    >
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Badge variant="accent">
              <MessageCircleOff className="h-3 w-3" aria-hidden="true" />
              CRM WhatsApp (Sem chat interno)
            </Badge>
            <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">{tM3("crmTitle")}</h1>
            <p className="mt-1 max-w-3xl text-sm text-[#969DA6]">{tM3("crmSubtitle")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/app/inventory"
              className="inline-flex h-9 items-center rounded-lg bg-[#FF6B00] px-3 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
            >
              Estoque & Aging →
            </Link>
            <Link
              href="/app"
              className="inline-flex h-9 items-center rounded-lg border border-[#363B42] px-3 text-xs text-[#969DA6] hover:text-[#F4F5F7]"
            >
              ← Central da Conta
            </Link>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-[240px]">
            <Select
              label="Contexto"
              value={selectedOrgId}
              onChange={(e) => {
                setSelectedOrgId(e.target.value);
                void refreshOverview(e.target.value);
              }}
              options={[
                ...organizations.map((o) => ({ value: o.id, label: `${o.name} (${o.orgType})` })),
                { value: "", label: "Loja Virtual (Autônomo PRO)" }
              ]}
            />
          </div>
          <div className="flex flex-wrap gap-2" data-testid="crm-funnel-counts">
            {(Object.keys(STAGE_LABELS) as CrmStageValue[]).map((st) => (
              <Badge key={st} variant="default">
                {STAGE_LABELS[st]}: {overview.funnelCounts[st] ?? 0}
              </Badge>
            ))}
          </div>
        </div>
      </section>

      {errorMsg ? (
        <div
          role="alert"
          data-testid="crm-console-error"
          className="rounded-lg border border-rose-500/40 bg-rose-950/20 px-4 py-3 text-xs text-rose-300"
        >
          {errorMsg}
        </div>
      ) : null}

      {feedback ? (
        <div
          role="status"
          data-testid="crm-console-feedback"
          className="rounded-lg border border-emerald-500/40 bg-emerald-950/20 px-4 py-3 text-xs text-emerald-300"
        >
          {feedback}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              1. Cadastrar Contato
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateContact} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Input
                  label="Nome"
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  data-testid="crm-contact-name-input"
                />
                <Input
                  label="Telefone / WhatsApp"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  data-testid="crm-contact-phone-input"
                />
                <Input
                  label="Cidade"
                  value={contactCity}
                  onChange={(e) => setContactCity(e.target.value)}
                />
              </div>
              <Button
                type="submit"
                size="sm"
                variant="secondary"
                loading={busyKey === "create-contact"}
                data-testid="crm-contact-submit-btn"
              >
                Salvar contato
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <PlusCircle className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              2. Abrir Lead no Funil
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateLead} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Select
                  label="Contato"
                  value={leadContactId}
                  onChange={(e) => setLeadContactId(e.target.value)}
                  options={overview.contacts.map((c) => ({
                    value: c.id,
                    label: `${c.name} (${c.phoneE164 ?? "sem fone"})`
                  }))}
                  data-testid="crm-lead-contact-select"
                />
                <Select
                  label="Veículo de interesse (opcional)"
                  value={leadVehicleId}
                  onChange={(e) => setLeadVehicleId(e.target.value)}
                  options={[
                    { value: "", label: "Sem veículo específico" },
                    ...vehicles.map((v) => ({
                      value: v.id,
                      label: `${v.modelYear} · ${v.exteriorColor ?? "Padrão"}`
                    }))
                  ]}
                />
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Input
                  label="Faixa de investimento (máx)"
                  value={leadBudgetMajor}
                  onChange={(e) => setLeadBudgetMajor(e.target.value)}
                />
                <Input
                  label="Troca informada (opcional)"
                  placeholder="Ex.: Aceita Civic 2018 na troca"
                  value={leadTradeNotes}
                  onChange={(e) => setLeadTradeNotes(e.target.value)}
                />
              </div>
              {selectedOrgId && orgBranches.length > 0 ? (
                <Select
                  label="Filial responsável"
                  value={leadBranchId}
                  onChange={(e) => setLeadBranchId(e.target.value)}
                  options={orgBranches.map((b) => ({
                    value: b.id,
                    label: `${b.name} (${b.city})`
                  }))}
                />
              ) : null}
              <Button
                type="submit"
                size="sm"
                variant="primary"
                disabled={overview.contacts.length === 0}
                loading={busyKey === "create-lead"}
                data-testid="crm-lead-submit-btn"
              >
                Criar lead no funil
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4" data-testid="crm-leads-list">
        {overview.leads.length === 0 ? (
          <Card>
            <CardContent className="p-6 text-xs text-[#969DA6]">
              Nenhum lead cadastrado ainda neste contexto.
            </CardContent>
          </Card>
        ) : (
          overview.leads.map((lead) => {
            const selectedStage = stageEdits[lead.id] ?? lead.stage;
            const waLink = whatsappLinks[lead.id];
            return (
              <Card key={lead.id} data-testid={`crm-lead-card-${lead.id}`}>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle>
                        {lead.contactName} ({lead.contactPhone ?? "sem telefone"})
                      </CardTitle>
                      <CardDescription>
                        Etapa atual: <strong>{STAGE_LABELS[lead.stage]}</strong> · Cliques WhatsApp:{" "}
                        <span data-testid={`crm-lead-wa-count-${lead.id}`}>
                          {lead.whatsappClickCount}
                        </span>
                      </CardDescription>
                    </div>
                    <Badge variant="accent" data-testid={`crm-lead-stage-badge-${lead.id}`}>
                      {STAGE_LABELS[lead.stage]}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      loading={busyKey === `wa-${lead.id}`}
                      onClick={() => void handleWhatsAppIntent(lead)}
                      iconLeft={<PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />}
                      data-testid={`crm-wa-intent-btn-${lead.id}`}
                    >
                      Abrir WhatsApp (registrar intenção)
                    </Button>
                    {waLink ? (
                      <a
                        href={waLink.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`crm-wa-link-${lead.id}`}
                        className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-950/20 px-2.5 py-1.5 text-emerald-300 hover:underline"
                      >
                        Link externo WhatsApp <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    ) : null}
                  </div>

                  <div className="grid grid-cols-1 gap-2 rounded border border-[#363B42] bg-[#121416] p-3 sm:grid-cols-3">
                    <Select
                      label="Alterar etapa do funil"
                      value={selectedStage}
                      onChange={(e) =>
                        setStageEdits((prev) => ({
                          ...prev,
                          [lead.id]: e.target.value as CrmStageValue
                        }))
                      }
                      options={(Object.keys(STAGE_LABELS) as CrmStageValue[]).map((st) => ({
                        value: st,
                        label: STAGE_LABELS[st]
                      }))}
                      data-testid={`crm-stage-select-${lead.id}`}
                    />
                    <Input
                      label="Motivo de perda (se etapa = Perda)"
                      value={lossReasons[lead.id] ?? lead.lossReason ?? ""}
                      onChange={(e) =>
                        setLossReasons((prev) => ({ ...prev, [lead.id]: e.target.value }))
                      }
                      data-testid={`crm-loss-reason-${lead.id}`}
                    />
                    <div className="flex items-end">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        loading={busyKey === `stage-${lead.id}`}
                        onClick={() => void handleUpdateStage(lead)}
                        data-testid={`crm-save-stage-btn-${lead.id}`}
                      >
                        Atualizar etapa
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-2 rounded border border-[#363B42] bg-[#1C1F23] p-3 sm:grid-cols-3">
                    <Select
                      label="Atividade manual"
                      value={actTypes[lead.id] ?? "test_drive"}
                      onChange={(e) =>
                        setActTypes((prev) => ({ ...prev, [lead.id]: e.target.value }))
                      }
                      options={[
                        { value: "contact_confirmed", label: "Contato confirmado" },
                        { value: "visit", label: "Visita à loja" },
                        { value: "test_drive", label: "Test-drive" },
                        { value: "follow_up", label: "Follow-up" },
                        { value: "proposal_sent", label: "Proposta enviada" },
                        { value: "note", label: "Anotação" }
                      ]}
                    />
                    <Input
                      label="Resumo da atividade"
                      placeholder="Ex.: Cliente agendou test-drive amanhã 10h"
                      value={actSummaries[lead.id] ?? ""}
                      onChange={(e) =>
                        setActSummaries((prev) => ({ ...prev, [lead.id]: e.target.value }))
                      }
                      data-testid={`crm-activity-summary-${lead.id}`}
                    />
                    <div className="flex items-end">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        loading={busyKey === `act-${lead.id}`}
                        onClick={() => void handleAddActivity(lead.id)}
                        iconLeft={<CalendarCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                        data-testid={`crm-add-activity-btn-${lead.id}`}
                      >
                        Registrar atividade
                      </Button>
                    </div>
                  </div>

                  {lead.recentActivities.length > 0 ? (
                    <div className="space-y-1 border-t border-[#363B42] pt-2">
                      {lead.recentActivities.slice(0, 4).map((act) => (
                        <div
                          key={act.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#969DA6]"
                        >
                          <span>
                            <strong className="font-mono text-[#F4F5F7]">{act.activityType}</strong>:{" "}
                            {act.summary}
                          </span>
                          <span>{act.createdAt}</span>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
