"use client";

import { useState, type FormEvent } from "react";
import {
  ArrowRightLeft,
  Building2,
  CheckCircle2,
  History,
  MailPlus,
  Phone,
  Settings,
  UserCheck,
  UserPlus,
  UserX
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type {
  OrgCommercialSettings,
  OrgSellersOverview,
  SellerActivityPayload,
  StoreSellerItem
} from "./types";

function extractErrorMsg(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "detail" in data) {
    const detail = (data as { detail?: { message?: string } }).detail;
    if (detail?.message) return detail.message;
  }
  return fallback;
}

export function CommercialTeamConsole({
  organizationId,
  initialOverview = null,
  roles = []
}: {
  organizationId: string;
  initialOverview?: OrgSellersOverview | null;
  roles?: Array<{ id: string; name: string }>;
}) {
  const [overview, setOverview] = useState<OrgSellersOverview | null>(initialOverview);
  const [loading, setLoading] = useState<boolean>(!initialOverview);
  const [busy, setBusy] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Novo vendedor / edição
  const [editingSellerId, setEditingSellerId] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneCountryCode, setPhoneCountryCode] = useState("+55");
  const [phone, setPhone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [jobTitle, setJobTitle] = useState("Consultor Comercial");
  const [branchId, setBranchId] = useState("");
  const [managerSellerId, setManagerSellerId] = useState("");
  const [orgRoleId, setOrgRoleId] = useState("");

  // Configurações da loja
  const [storeWhatsapp, setStoreWhatsapp] = useState(
    initialOverview?.settings.commercialWhatsapp ?? ""
  );
  const [defaultSellerId, setDefaultSellerId] = useState(
    initialOverview?.settings.defaultSellerId ?? ""
  );
  const [logoUrl, setLogoUrl] = useState(initialOverview?.settings.logoUrl ?? "");

  // Transferência em lote
  const [transferFromId, setTransferFromId] = useState("");
  const [transferToId, setTransferToId] = useState("");
  const [transferReason, setTransferReason] = useState("Redistribuição de carteira comercial");

  // Atividade e veículos do vendedor
  const [selectedActivity, setSelectedActivity] = useState<SellerActivityPayload | null>(null);

  async function refreshOverview() {
    setLoading(true);
    try {
      const res = await fetch(`/api/organizations/${encodeURIComponent(organizationId)}/sellers`, {
        cache: "no-store"
      });
      if (res.ok) {
        const data = (await res.json()) as OrgSellersOverview;
        setOverview(data);
        setStoreWhatsapp(data.settings.commercialWhatsapp ?? "");
        setDefaultSellerId(data.settings.defaultSellerId ?? "");
        setLogoUrl(data.settings.logoUrl ?? "");
      }
    } finally {
      setLoading(false);
    }
  }

  if (!overview && !loading) {
    void refreshOverview();
  }

  function startEditSeller(s: StoreSellerItem) {
    setEditingSellerId(s.id);
    setFullName(s.fullName);
    setDisplayName(s.displayName);
    setEmail(s.email ?? "");
    setPhoneCountryCode(s.phoneCountryCode);
    setPhone(s.phoneE164 ?? "");
    setWhatsapp(s.whatsappE164 ?? "");
    setJobTitle(s.jobTitle);
    setBranchId(s.branchId ?? "");
    setManagerSellerId(s.managerSellerId ?? "");
    setOrgRoleId(s.orgRoleId ?? "");
  }

  function resetSellerForm() {
    setEditingSellerId(null);
    setFullName("");
    setDisplayName("");
    setEmail("");
    setPhoneCountryCode("+55");
    setPhone("");
    setWhatsapp("");
    setJobTitle("Consultor Comercial");
    setBranchId("");
    setManagerSellerId("");
    setOrgRoleId("");
  }

  async function handleSaveSeller(event: FormEvent) {
    event.preventDefault();
    setBusy("save-seller");
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const payload = {
        fullName,
        displayName: displayName.trim() || fullName.trim(),
        email: email.trim() || null,
        phoneCountryCode,
        phone: phone.trim() || null,
        whatsapp: (whatsapp.trim() || phone.trim()) || null,
        jobTitle,
        branchId: branchId || null,
        managerSellerId: managerSellerId || null,
        orgRoleId: orgRoleId || null
      };
      const url = editingSellerId
        ? `/api/organizations/${encodeURIComponent(organizationId)}/sellers/${encodeURIComponent(editingSellerId)}`
        : `/api/organizations/${encodeURIComponent(organizationId)}/sellers`;
      const res = await fetch(url, {
        method: editingSellerId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const body = (await res.json().catch(() => null)) as unknown;
      if (!res.ok) {
        setErrorMsg(extractErrorMsg(body, "Erro ao salvar vendedor."));
        return;
      }
      resetSellerForm();
      await refreshOverview();
      setStatusMsg(
        editingSellerId
          ? "Vendedor atualizado com sucesso."
          : "Vendedor cadastrado na Equipe Comercial."
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleInviteSeller(sellerId: string) {
    setBusy(`invite-${sellerId}`);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(organizationId)}/sellers/${encodeURIComponent(sellerId)}/invite`,
        { method: "POST" }
      );
      const body = (await res.json().catch(() => null)) as {
        sandboxNotice?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMsg(extractErrorMsg(body, "Erro ao enviar convite."));
        return;
      }
      await refreshOverview();
      setStatusMsg(body?.sandboxNotice ?? "Convite registrado.");
    } finally {
      setBusy(null);
    }
  }

  async function handleToggleSellerStatus(seller: StoreSellerItem) {
    const nextStatus = seller.status === "active" ? "inactive" : "active";
    setBusy(`status-${seller.id}`);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(organizationId)}/sellers/${encodeURIComponent(seller.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus })
        }
      );
      const body = (await res.json().catch(() => null)) as unknown;
      if (!res.ok) {
        setErrorMsg(extractErrorMsg(body, "Erro ao alterar status do vendedor."));
        return;
      }
      await refreshOverview();
      setStatusMsg(
        nextStatus === "inactive"
          ? `${seller.displayName} inativado(a). Novos contatos não serão mais direcionados a ele(a).`
          : `${seller.displayName} reativado(a).`
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleBatchTransfer(event: FormEvent) {
    event.preventDefault();
    if (!transferFromId || !transferToId) return;
    setBusy("transfer");
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(organizationId)}/sellers/${encodeURIComponent(transferFromId)}/transfer-vehicles`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetSellerId: transferToId,
            reason: transferReason
          })
        }
      );
      const body = (await res.json().catch(() => null)) as {
        transferredCount?: number;
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMsg(extractErrorMsg(body, "Erro ao transferir veículos."));
        return;
      }
      await refreshOverview();
      setStatusMsg(
        `${body?.transferredCount ?? 0} veículo(s) transferido(s) mantendo QR Codes e links públicos intactos.`
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveStoreSettings(event: FormEvent) {
    event.preventDefault();
    setBusy("settings");
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(organizationId)}/commercial-settings`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            commercialWhatsapp: storeWhatsapp.trim() || null,
            defaultSellerId: defaultSellerId || null,
            logoUrl: logoUrl.trim() || null
          })
        }
      );
      const body = (await res.json().catch(() => null)) as OrgCommercialSettings | null;
      if (!res.ok) {
        setErrorMsg(extractErrorMsg(body, "Erro ao salvar configurações comerciais."));
        return;
      }
      await refreshOverview();
      setStatusMsg("WhatsApp comercial e vendedor padrão da loja salvos.");
    } finally {
      setBusy(null);
    }
  }

  async function handleInspectActivity(sellerId: string) {
    setBusy(`act-${sellerId}`);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(organizationId)}/sellers/${encodeURIComponent(sellerId)}/activity`,
        { cache: "no-store" }
      );
      if (res.ok) {
        setSelectedActivity((await res.json()) as SellerActivityPayload);
      }
    } finally {
      setBusy(null);
    }
  }

  const sellers = overview?.sellers ?? [];
  const activeSellers = sellers.filter((s) => s.status === "active");
  const settings = overview?.settings;

  return (
    <div className="space-y-6" data-testid="commercial-team-console">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-[#F4F5F7]">Equipe Comercial</h2>
          <p className="text-xs text-[#969DA6]">
            Cadastro comercial separado da conta de acesso: vincule vendedores aos anúncios,
            configure WhatsApp de fallback e transfira carteiras sem invalidar QR Codes.
          </p>
        </div>
        {settings ? (
          <Badge variant="accent" data-testid="sellers-quota-badge">
            Vendedores ativos: {settings.activeSellersCount} /{" "}
            {settings.sellerQuotaLimit !== null ? settings.sellerQuotaLimit : "Ilimitado (plano)"}
          </Badge>
        ) : null}
      </div>

      {statusMsg ? (
        <p
          role="status"
          data-testid="team-status-msg"
          className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200"
        >
          {statusMsg}
        </p>
      ) : null}
      {errorMsg ? (
        <p
          role="alert"
          data-testid="team-error-msg"
          className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
        >
          {errorMsg}
        </p>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Formulário de Cadastro / Edição de Vendedor */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserPlus className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              {editingSellerId ? "Editar Vendedor" : "Cadastrar Vendedor"}
            </CardTitle>
            <CardDescription>
              Pode ser cadastrado antes de receber ou aceitar convite de acesso à plataforma.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleSaveSeller(e)} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-[#969DA6]">Nome completo *</label>
                <Input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex: Carlos Eduardo Mendes"
                  data-testid="seller-fullname-input"
                />
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-[#969DA6]">Nome comercial</label>
                  <Input
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Ex: Carlos Mendes"
                    data-testid="seller-displayname-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#969DA6]">Cargo</label>
                  <Input
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    data-testid="seller-jobtitle-input"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <Select
                    label="DDI"
                    value={phoneCountryCode}
                    onChange={(e) => setPhoneCountryCode(e.target.value)}
                    options={[
                      { value: "+55", label: "+55 (BR)" },
                      { value: "+595", label: "+595 (PY)" },
                      { value: "+1", label: "+1 (US)" }
                    ]}
                  />
                </div>
                <div className="col-span-2">
                  <label className="mb-1 block text-xs text-[#969DA6]">WhatsApp (E.164)</label>
                  <Input
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="+5511988887777"
                    data-testid="seller-whatsapp-input"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs text-[#969DA6]">E-mail (para convite)</label>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="vendedor@loja.com"
                    data-testid="seller-email-input"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-[#969DA6]">Telefone</label>
                  <Input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+5511988887777"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <Select
                    label="Filial"
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    options={[
                      { value: "", label: "Todas / Matriz" },
                      ...(settings?.branches ?? []).map((b) => ({
                        value: b.id,
                        label: `${b.name} (${b.city})`
                      }))
                    ]}
                  />
                </div>
                <div>
                  <Select
                    label="Superior hierárquico"
                    value={managerSellerId}
                    onChange={(e) => setManagerSellerId(e.target.value)}
                    options={[
                      { value: "", label: "Sem superior direto" },
                      ...sellers
                        .filter((s) => s.id !== editingSellerId)
                        .map((s) => ({
                          value: s.id,
                          label: `${s.displayName} (${s.jobTitle})`
                        }))
                    ]}
                  />
                </div>
              </div>
              {roles.length > 0 ? (
                <div>
                  <Select
                    label="Perfil RBAC"
                    value={orgRoleId}
                    onChange={(e) => setOrgRoleId(e.target.value)}
                    options={[
                      { value: "", label: "Padrão Vendedor" },
                      ...roles.map((r) => ({ value: r.id, label: r.name }))
                    ]}
                  />
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2 pt-2">
                <Button
                  type="submit"
                  disabled={busy === "save-seller"}
                  data-testid="seller-submit-btn"
                >
                  {editingSellerId ? "Salvar Alterações" : "Cadastrar Vendedor"}
                </Button>
                {editingSellerId ? (
                  <Button type="button" variant="ghost" onClick={resetSellerForm}>
                    Cancelar
                  </Button>
                ) : null}
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Lista de Vendedores */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserCheck className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              Vendedores Cadastrados ({sellers.length})
            </CardTitle>
            <CardDescription>
              Gerencie convites, status, veículos vinculados e histórico de atribuições.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {sellers.length === 0 ? (
              <p className="text-xs text-[#969DA6]">
                Nenhum vendedor cadastrado ainda. Adicione o primeiro vendedor ao lado.
              </p>
            ) : (
              sellers.map((s) => (
                <div
                  key={s.id}
                  data-testid={`seller-card-${s.id}`}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-[#363B42] bg-[#282C31] p-3 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#F4F5F7]">{s.displayName}</span>
                      <Badge variant={s.status === "active" ? "ok" : "default"}>
                        {s.status === "active" ? "Ativo" : "Inativo"}
                      </Badge>
                      <Badge variant="default">{s.invitationStatus}</Badge>
                    </div>
                    <p className="text-xs text-[#969DA6]">
                      {s.jobTitle}
                      {s.branchName ? ` • ${s.branchName}` : ""} •{" "}
                      <strong>{s.assignedListingsCount}</strong> anúncio(s) ativo(s)
                    </p>
                    {s.whatsappE164 ? (
                      <p className="flex items-center gap-1 text-xs text-[#F4F5F7]">
                        <Phone className="h-3 w-3 text-[#FF9140]" aria-hidden="true" />
                        {s.whatsappE164}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => startEditSeller(s)}
                    >
                      Editar
                    </Button>
                    {s.email && s.invitationStatus !== "linked" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busy === `invite-${s.id}`}
                        onClick={() => void handleInviteSeller(s.id)}
                        data-testid={`seller-invite-${s.id}`}
                      >
                        <MailPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        Convidar
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleInspectActivity(s.id)}
                    >
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      Carteira
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={s.status === "active" ? "ghost" : "outline"}
                      disabled={busy === `status-${s.id}`}
                      onClick={() => void handleToggleSellerStatus(s)}
                      data-testid={`seller-toggle-${s.id}`}
                    >
                      {s.status === "active" ? (
                        <>
                          <UserX className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                          Inativar
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                          Reativar
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Transferência em lote e Configurações Comerciais da Loja */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ArrowRightLeft className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              Transferência de Veículos em Lote
            </CardTitle>
            <CardDescription>
              Transfira anúncios entre vendedores sem alterar QR Codes ou URLs públicas.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleBatchTransfer(e)} className="space-y-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <Select
                    label="Vendedor de origem"
                    value={transferFromId}
                    onChange={(e) => setTransferFromId(e.target.value)}
                    data-testid="transfer-from-select"
                    options={[
                      { value: "", label: "Selecione..." },
                      ...sellers.map((s) => ({
                        value: s.id,
                        label: `${s.displayName} (${s.assignedListingsCount} anúncios)`
                      }))
                    ]}
                  />
                </div>
                <div>
                  <Select
                    label="Vendedor de destino (ativo)"
                    value={transferToId}
                    onChange={(e) => setTransferToId(e.target.value)}
                    data-testid="transfer-to-select"
                    options={[
                      { value: "", label: "Selecione..." },
                      ...activeSellers
                        .filter((s) => s.id !== transferFromId)
                        .map((s) => ({ value: s.id, label: s.displayName }))
                    ]}
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#969DA6]">Motivo da transferência</label>
                <Input
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                />
              </div>
              <Button
                type="submit"
                disabled={!transferFromId || !transferToId || busy === "transfer"}
                data-testid="transfer-submit-btn"
              >
                Transferir Carteira
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Settings className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              Fallback Comercial & WhatsApp da Loja
            </CardTitle>
            <CardDescription>
              Utilizado automaticamente quando um vendedor responsável estiver ausente ou inativo.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleSaveStoreSettings(e)} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs text-[#969DA6]">
                  WhatsApp comercial geral da loja (E.164)
                </label>
                <Input
                  value={storeWhatsapp}
                  onChange={(e) => setStoreWhatsapp(e.target.value)}
                  placeholder="+5511999990000"
                  data-testid="store-whatsapp-input"
                />
              </div>
              <div>
                <Select
                  label="Responsável comercial padrão da loja"
                  value={defaultSellerId}
                  onChange={(e) => setDefaultSellerId(e.target.value)}
                  data-testid="store-default-seller-select"
                  options={[
                    { value: "", label: "Nenhum (usar WhatsApp da loja)" },
                    ...activeSellers.map((s) => ({ value: s.id, label: s.displayName }))
                  ]}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#969DA6]">
                  URL do Logotipo da loja (opcional para fichas)
                </label>
                <Input
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>
              <Button
                type="submit"
                disabled={busy === "settings"}
                data-testid="store-settings-save-btn"
              >
                <Building2 className="h-4 w-4" aria-hidden="true" />
                Salvar Configurações Comerciais
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Painel de Carteira e Histórico de Atribuições do Vendedor */}
      {selectedActivity ? (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">
                  Carteira & Histórico — {selectedActivity.seller.displayName}
                </CardTitle>
                <CardDescription>
                  {selectedActivity.assignedListings.length} veículo(s) sob responsabilidade e{" "}
                  {selectedActivity.assignmentHistory.length} registro(s) de atribuição.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedActivity(null)}
              >
                Fechar
              </Button>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase text-[#969DA6]">
                Veículos Vinculados
              </h4>
              {selectedActivity.assignedListings.length === 0 ? (
                <p className="text-xs text-[#969DA6]">Nenhum veículo vinculado atualmente.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {selectedActivity.assignedListings.map((l) => (
                    <li
                      key={l.id}
                      className="flex items-center justify-between rounded border border-[#363B42] bg-[#282C31] px-2.5 py-1.5"
                    >
                      <span className="truncate font-medium text-[#F4F5F7]">{l.title}</span>
                      <Badge variant="default">{l.publicId ?? l.status}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase text-[#969DA6]">
                Histórico de Atribuições
              </h4>
              {selectedActivity.assignmentHistory.length === 0 ? (
                <p className="text-xs text-[#969DA6]">Sem movimentações registradas.</p>
              ) : (
                <ul className="space-y-1.5 text-xs">
                  {selectedActivity.assignmentHistory.slice(0, 8).map((h) => (
                    <li
                      key={h.id}
                      className="rounded border border-[#363B42] bg-[#282C31] px-2.5 py-1.5"
                    >
                      <p className="font-medium text-[#F4F5F7]">
                        {h.listingTitle} ({h.publicId ?? "—"})
                      </p>
                      <p className="text-[11px] text-[#969DA6]">
                        {h.previousSellerName ?? "Inicial"} → {h.newSellerName ?? "—"} (
                        {h.changeReason ?? "atribuição"})
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
