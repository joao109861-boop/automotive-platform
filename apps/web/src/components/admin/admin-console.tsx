"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import type { CurrencyCode } from "@automotive-platform/types";
import {
  CheckCircle2,
  History,
  KeyRound,
  Layers,
  Lock,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Users,
  XCircle
} from "lucide-react";
import type { AdminSecurityStatus } from "@/components/admin/admin-stepup-gate";
import { AutoPassportAdminPanel } from "@/components/admin/autopassport-admin-panel";
import type { PendingIdentityVerificationItem } from "@/components/portal/account-hub";
import { PasskeyManagerCard } from "@/components/portal/passkey-manager-card";
import { formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface MatrixPlanItem {
  code: string;
  name: string;
  targetProfileType: string;
  billingCycle: string;
  amountMinor: number;
  currencyCode: CurrencyCode;
  unlimitedListings: boolean;
  aiCreditsMonthlyAllowance: number;
  isSandbox: boolean;
}

export interface MatrixFeatureItem {
  key: string;
  category: string;
  namePt: string;
  nameEs: string;
  descriptionPt: string;
  descriptionEs: string;
  valueType: string;
  requiresVerification: boolean;
  isPremiumFlag: boolean;
}

export interface AdminMatrixCellItem {
  planCode: string;
  featureKey: string;
  accessMode:
    | "included"
    | "excluded"
    | "quota"
    | "unlimited"
    | "addon"
    | "verification_required"
    | "premium"
    | "custom"
    | "future_disabled";
  quotaLimit: number | null;
  isPublicVisible: boolean;
  effectivePolicy: "immediate" | "new_subscriptions_only" | "next_billing_cycle";
  versionNumber: number;
  updatedAt: string;
}

export interface PlanFeatureVersionItem {
  id: string;
  planCode: string;
  featureKey: string;
  versionNumber: number;
  previousJson: string | null;
  newJson: string;
  effectivePolicy: string;
  changedByUserId: string | null;
  reason: string | null;
  createdAt: string;
}

export interface AdminPlanMatrixPayload {
  plans: MatrixPlanItem[];
  features: MatrixFeatureItem[];
  cells: AdminMatrixCellItem[];
  addOns: Array<{
    code: string;
    namePt: string;
    nameEs: string;
    featureKey: string | null;
    quotaIncrement: number | null;
    amountMinor: number;
    currencyCode: CurrencyCode;
  }>;
  recentVersions: PlanFeatureVersionItem[];
}

export interface AdminBranchPhysicalVerificationItem {
  id: string;
  branchId: string;
  branchName: string;
  organizationId: string;
  organizationName: string;
  city: string;
  countryCode: string;
  responsibleName: string;
  responsibleIdentityVerified: boolean;
  responsibleContactVerified: boolean;
  status: "pending" | "in_review" | "approved" | "rejected" | "revoked";
  facadePhotoKey: string | null;
  addressEvidenceKey: string | null;
  notes: string | null;
  locationPinConfirmed: boolean;
  latitude: number | null;
  longitude: number | null;
  formattedAddress: string | null;
  reviewReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface AdminUserProfileItem {
  profileType: string;
  status: string;
  countryCode: string;
  createdAt: string;
}

export interface AdminUserSummaryItem {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  createdAt: string;
  profiles: AdminUserProfileItem[];
  activePlanCode: string | null;
  passkeyCount: number;
  isSuspended: boolean;
}

export interface AdminWhatsAppTemplateItem {
  templateKey: string;
  bodyPt: string;
  bodyEs: string;
  updatedAt?: string;
}

const ALL_PROFILE_TYPES = [
  "buyer",
  "private_seller",
  "independent_pro",
  "dealer",
  "workshop",
  "parts_supplier",
  "insurance_broker",
  "admin"
] as const;

const ACCESS_MODE_LABELS: Record<AdminMatrixCellItem["accessMode"], string> = {
  included: "Incluído",
  excluded: "Excluído",
  quota: "Cota numérica",
  unlimited: "Ilimitado",
  addon: "Add-on / Avulso",
  verification_required: "Requer verificação",
  premium: "Premium",
  custom: "Personalizado",
  future_disabled: "Desabilitado (futuro)"
};

export function AdminConsole({
  initialMatrix,
  initialPhysicalVerifications,
  initialUsers = [],
  initialIdentityVerifications = [],
  initialWhatsAppTemplates = [],
  initialSecurityStatus,
  currentAdminUserId,
  initialTab = "matrix"
}: {
  initialMatrix: AdminPlanMatrixPayload;
  initialPhysicalVerifications: AdminBranchPhysicalVerificationItem[];
  initialUsers?: AdminUserSummaryItem[];
  initialIdentityVerifications?: PendingIdentityVerificationItem[];
  initialWhatsAppTemplates?: AdminWhatsAppTemplateItem[];
  initialSecurityStatus?: AdminSecurityStatus;
  currentAdminUserId?: string;
  initialTab?: "users" | "matrix" | "physical" | "security" | "autopassport";
}) {
  const router = useRouter();
  const tM2 = useTranslations("marco2");
  const [tab, setTab] = useState<"users" | "matrix" | "physical" | "security" | "autopassport">(
    initialTab
  );
  const [matrix, setMatrix] = useState<AdminPlanMatrixPayload>(initialMatrix);
  const [physicalQueue, setPhysicalQueue] = useState<AdminBranchPhysicalVerificationItem[]>(
    initialPhysicalVerifications
  );
  const [usersList, setUsersList] = useState<AdminUserSummaryItem[]>(initialUsers);
  const [identityQueue, setIdentityQueue] = useState<PendingIdentityVerificationItem[]>(
    initialIdentityVerifications
  );
  const [waTemplates, setWaTemplates] = useState<AdminWhatsAppTemplateItem[]>(
    initialWhatsAppTemplates
  );
  const [securityStatus, setSecurityStatus] = useState<AdminSecurityStatus | null>(
    initialSecurityStatus ?? null
  );
  const [userSearch, setUserSearch] = useState("");
  const [userProfileFilter, setUserProfileFilter] = useState("all");
  const [selectedPlanByUser, setSelectedPlanByUser] = useState<Record<string, string>>({});
  const [selectedProfileToAdd, setSelectedProfileToAdd] = useState<Record<string, string>>({});
  const [newPin, setNewPin] = useState("");
  const [confirmNewPin, setConfirmNewPin] = useState("");
  const [waBodyPt, setWaBodyPt] = useState(initialWhatsAppTemplates[0]?.bodyPt ?? "");
  const [waBodyEs, setWaBodyEs] = useState(initialWhatsAppTemplates[0]?.bodyEs ?? "");

  // Filters
  const [profileFilter, setProfileFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");

  // Cell editor state
  const [selectedPlanCode, setSelectedPlanCode] = useState(
    initialMatrix.plans[0]?.code ?? "individual_free"
  );
  const [selectedFeatureKey, setSelectedFeatureKey] = useState(
    initialMatrix.features[0]?.key ?? "free_individual_listing"
  );
  const currentCell = matrix.cells.find(
    (c) => c.planCode === selectedPlanCode && c.featureKey === selectedFeatureKey
  );
  const [editMode, setEditMode] = useState<AdminMatrixCellItem["accessMode"]>(
    currentCell?.accessMode ?? "quota"
  );
  const [editQuota, setEditQuota] = useState<string>(
    currentCell?.quotaLimit != null ? String(currentCell.quotaLimit) : ""
  );
  const [editPublic, setEditPublic] = useState<boolean>(currentCell?.isPublicVisible ?? true);
  const [editPolicy, setEditPolicy] = useState<AdminMatrixCellItem["effectivePolicy"]>(
    currentCell?.effectivePolicy ?? "immediate"
  );
  const [editReason, setEditReason] = useState("");

  // Physical review reasons
  const [reviewReasons, setReviewReasons] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function selectCellForEdit(planCode: string, featureKey: string) {
    setSelectedPlanCode(planCode);
    setSelectedFeatureKey(featureKey);
    const cell = matrix.cells.find((c) => c.planCode === planCode && c.featureKey === featureKey);
    if (cell) {
      setEditMode(cell.accessMode);
      setEditQuota(cell.quotaLimit != null ? String(cell.quotaLimit) : "");
      setEditPublic(cell.isPublicVisible);
      setEditPolicy(cell.effectivePolicy);
    }
  }

  async function handleRefreshUsers(query = userSearch, profileType = userProfileFilter) {
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    if (profileType !== "all") params.set("profileType", profileType);
    const qs = params.toString();
    const res = await fetch(`/api/admin/users${qs ? `?${qs}` : ""}`, { cache: "no-store" });
    if (res.ok) {
      setUsersList((await res.json()) as AdminUserSummaryItem[]);
    }
  }

  async function handleUpdateUserProfile(
    userId: string,
    profileType: string,
    status: "active" | "suspended" | "revoked"
  ) {
    setBusyKey(`prof-${userId}-${profileType}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/profiles`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profileType, status })
      });
      const data = (await res.json().catch(() => null)) as
        | (AdminUserSummaryItem & { detail?: { message?: string } })
        | null;
      if (!res.ok || !data?.id) {
        setErrorMsg(data?.detail?.message ?? "Falha ao atualizar perfil do usuário.");
        return;
      }
      setUsersList((prev) => prev.map((u) => (u.id === data.id ? data : u)));
      setFeedback(`Perfil ${profileType} atualizado para ${status}.`);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggleUserSuspend(userId: string, suspended: boolean) {
    setBusyKey(`susp-${userId}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/suspend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          suspended,
          reason: suspended ? "Suspenso via Console Admin" : "Reativado via Console Admin"
        })
      });
      const data = (await res.json().catch(() => null)) as
        | (AdminUserSummaryItem & { detail?: { message?: string } })
        | null;
      if (!res.ok || !data?.id) {
        setErrorMsg(data?.detail?.message ?? "Falha ao alterar suspensão da conta.");
        return;
      }
      setUsersList((prev) => prev.map((u) => (u.id === data.id ? data : u)));
      setFeedback(suspended ? "Conta suspensa e sessões revogadas." : "Conta reativada.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleAssignUserPlan(userId: string) {
    const planCode = selectedPlanByUser[userId] || matrix.plans[0]?.code;
    if (!planCode) return;
    setBusyKey(`plan-${userId}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planCode, durationDays: 30 })
      });
      const data = (await res.json().catch(() => null)) as
        | (AdminUserSummaryItem & { detail?: { message?: string } })
        | null;
      if (!res.ok || !data?.id) {
        setErrorMsg(data?.detail?.message ?? "Falha ao atribuir plano.");
        return;
      }
      setUsersList((prev) => prev.map((u) => (u.id === data.id ? data : u)));
      setFeedback(`Plano ${planCode} atribuído com sucesso (30 dias).`);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleReviewIdentity(verificationId: string, decision: "approved" | "rejected") {
    setBusyKey(`idver-${verificationId}-${decision}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/verifications/${encodeURIComponent(verificationId)}/review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            reason:
              decision === "approved"
                ? "Identidade validada pelo Console Admin"
                : "Documento divergente ou ilegível"
          })
        }
      );
      if (!res.ok) {
        setErrorMsg("Falha ao revisar verificação de identidade.");
        return;
      }
      setIdentityQueue((prev) => prev.filter((item) => item.id !== verificationId));
      setFeedback(`Verificação de identidade ${decision === "approved" ? "aprovada" : "rejeitada"}.`);
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSaveWhatsAppTemplate(event: FormEvent) {
    event.preventDefault();
    setBusyKey("wa-template");
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/whatsapp-templates", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bodyPt: waBodyPt, bodyEs: waBodyEs })
      });
      if (!res.ok) {
        setErrorMsg("Falha ao salvar template WhatsApp.");
        return;
      }
      const nextRes = await fetch("/api/admin/whatsapp-templates", { cache: "no-store" });
      if (nextRes.ok) {
        setWaTemplates((await nextRes.json()) as AdminWhatsAppTemplateItem[]);
      }
      setFeedback("Template WhatsApp atualizado com sucesso.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleChangeAdminPin(event: FormEvent) {
    event.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    if (!/^\d{4}$/.test(newPin)) {
      setErrorMsg("O novo PIN deve conter exatamente 4 dígitos.");
      return;
    }
    if (newPin !== confirmNewPin) {
      setErrorMsg("A confirmação do novo PIN não coincide.");
      return;
    }
    setBusyKey("change-pin");
    try {
      const res = await fetch("/api/admin/security/pin/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: newPin })
      });
      const body = (await res.json().catch(() => null)) as
        | (AdminSecurityStatus & { detail?: { message?: string } })
        | null;
      if (!res.ok) {
        setErrorMsg(body?.detail?.message ?? "Não foi possível atualizar o PIN.");
        return;
      }
      if (body) setSecurityStatus(body);
      setNewPin("");
      setConfirmNewPin("");
      setFeedback("PIN Admin de 4 dígitos atualizado com hash PBKDF2.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleLockAdminSession() {
    setBusyKey("lock-admin");
    try {
      await fetch("/api/admin/security/lock", { method: "POST" });
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function refreshAll() {
    const [mRes, pRes] = await Promise.all([
      fetch("/api/admin/plans/matrix", { cache: "no-store" }),
      fetch("/api/admin/physical-verifications", { cache: "no-store" })
    ]);
    if (mRes.ok) {
      setMatrix((await mRes.json()) as AdminPlanMatrixPayload);
    }
    if (pRes.ok) {
      setPhysicalQueue((await pRes.json()) as AdminBranchPhysicalVerificationItem[]);
    }
  }

  async function handleSaveMatrixCell() {
    setBusyKey("save-cell");
    setErrorMsg(null);
    setFeedback(null);
    try {
      const parsedQuota = editMode === "quota" && editQuota.trim() ? Number(editQuota) : null;
      const res = await fetch(
        `/api/admin/plans/matrix/${encodeURIComponent(selectedPlanCode)}/${encodeURIComponent(selectedFeatureKey)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            accessMode: editMode,
            quotaLimit: parsedQuota,
            isPublicVisible: editPublic,
            effectivePolicy: editPolicy,
            reason: editReason.trim() || "Atualização administrativa da matriz"
          })
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          data && typeof data === "object" && "detail" in data
            ? (data as { detail?: { message?: string } }).detail?.message
            : "Falha ao atualizar célula.";
        setErrorMsg(msg ?? "Falha ao atualizar célula.");
        return;
      }
      setEditReason("");
      setFeedback(`Célula ${selectedPlanCode} × ${selectedFeatureKey} atualizada e versionada.`);
      await refreshAll();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleReviewPhysical(
    verificationId: string,
    status: "in_review" | "approved" | "rejected" | "revoked"
  ) {
    setBusyKey(`rev-${verificationId}-${status}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const reason =
        (reviewReasons[verificationId] ?? "").trim() ||
        (status === "rejected" || status === "revoked"
          ? "Evidência insuficiente ou divergente"
          : "Existência física e localização confirmadas");
      const res = await fetch(
        `/api/admin/physical-verifications/${encodeURIComponent(verificationId)}/review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status, reason })
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg =
          data && typeof data === "object" && "detail" in data
            ? (data as { detail?: { message?: string } }).detail?.message
            : "Falha na revisão física.";
        setErrorMsg(msg ?? "Falha na revisão física.");
        return;
      }
      setFeedback(`Verificação física atualizada (${status}).`);
      await refreshAll();
    } finally {
      setBusyKey(null);
    }
  }

  const visiblePlans = matrix.plans.filter(
    (p) => profileFilter === "all" || p.targetProfileType === profileFilter
  );
  const visibleFeatures = matrix.features.filter(
    (f) => categoryFilter === "all" || f.category === categoryFilter
  );
  const categories = Array.from(new Set(matrix.features.map((f) => f.category)));

  return (
    <div
      className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6"
      data-testid="admin-console"
    >
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Badge variant="accent">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              PLATFORM_ADMIN
            </Badge>
            <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">{tM2("adminConsoleTitle")}</h1>
            <p className="mt-1 max-w-3xl text-sm text-[#969DA6]">{tM2("adminConsoleSubtitle")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/plans"
              className="inline-flex h-9 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Ver visão pública /plans
            </Link>
            <Link
              href="/app"
              className="inline-flex h-9 items-center rounded-lg border border-[#363B42] px-3 text-xs text-[#969DA6] hover:text-[#F4F5F7]"
            >
              ← Central da Conta
            </Link>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant={tab === "users" ? "primary" : "secondary"}
              onClick={() => setTab("users")}
              iconLeft={<Users className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="admin-tab-users"
            >
              Usuários & Níveis ({usersList.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={tab === "matrix" ? "primary" : "secondary"}
              onClick={() => setTab("matrix")}
              iconLeft={<Layers className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="admin-tab-matrix"
            >
              Matriz Editável de Planos × Funcionalidades
            </Button>
            <Button
              type="button"
              size="sm"
              variant={tab === "physical" ? "primary" : "secondary"}
              onClick={() => setTab("physical")}
              iconLeft={<MapPin className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="admin-tab-physical"
            >
              Verificações ({physicalQueue.length + identityQueue.length})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={tab === "security" ? "primary" : "secondary"}
              onClick={() => setTab("security")}
              iconLeft={<KeyRound className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="admin-tab-security"
            >
              Templates & Segurança Admin
            </Button>
            <Button
              type="button"
              size="sm"
              variant={tab === "autopassport" ? "primary" : "secondary"}
              onClick={() => setTab("autopassport")}
              iconLeft={<ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="admin-tab-autopassport"
            >
              AutoPassport & Auditoria
            </Button>
          </div>
          {securityStatus?.isElevated ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={busyKey === "lock-admin"}
              onClick={() => void handleLockAdminSession()}
              iconLeft={<Lock className="h-3.5 w-3.5" aria-hidden="true" />}
              data-testid="admin-lock-session-btn"
            >
              Bloquear Sessão Admin
            </Button>
          ) : null}
        </div>
      </section>

      {errorMsg ? (
        <div
          role="alert"
          data-testid="admin-console-error"
          className="rounded-lg border border-rose-500/40 bg-rose-950/20 px-4 py-3 text-xs text-rose-300"
        >
          {errorMsg}
        </div>
      ) : null}

      {feedback ? (
        <div
          role="status"
          data-testid="admin-console-feedback"
          className="rounded-lg border border-emerald-500/40 bg-emerald-950/20 px-4 py-3 text-xs text-emerald-300"
        >
          {feedback}
        </div>
      ) : null}

      {tab === "users" ? (
        <div className="space-y-4" data-testid="admin-users-panel">
          <Card>
            <CardHeader>
              <CardTitle>Gestão de Usuários, Níveis e Planos</CardTitle>
              <CardDescription>
                Busque contas, ative/revogue perfis, atribua planos manualmente ou suspenda contas
                com trilha de auditoria.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="min-w-[220px] flex-1">
                  <Input
                    label="Buscar por nome ou e-mail"
                    placeholder="Ex.: joao@..."
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    data-testid="admin-users-search-input"
                  />
                </div>
                <div className="w-52">
                  <Select
                    label="Filtrar por perfil"
                    value={userProfileFilter}
                    onChange={(e) => {
                      setUserProfileFilter(e.target.value);
                      void handleRefreshUsers(userSearch, e.target.value);
                    }}
                    options={[
                      { value: "all", label: "Todos os perfis" },
                      ...ALL_PROFILE_TYPES.map((pt) => ({ value: pt, label: pt }))
                    ]}
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void handleRefreshUsers()}
                  data-testid="admin-users-search-btn"
                >
                  Filtrar
                </Button>
              </div>

              {usersList.length === 0 ? (
                <p className="text-xs text-[#969DA6]">Nenhum usuário encontrado.</p>
              ) : (
                <div className="space-y-3">
                  {usersList.map((u) => {
                    const isSelf = currentAdminUserId === u.id;
                    return (
                      <div
                        key={u.id}
                        data-testid={`admin-user-row-${u.id}`}
                        className="space-y-3 rounded-lg border border-[#363B42] bg-[#1C1F23] p-4 text-xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-[#F4F5F7]">
                              {u.name} {isSelf ? "(Você)" : ""}
                            </p>
                            <p className="text-[#969DA6]">
                              {u.email} · Passkeys: {u.passkeyCount} · Plano ativo:{" "}
                              <strong className="text-[#FF9140]">
                                {u.activePlanCode ?? "Nenhum"}
                              </strong>
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {u.isSuspended ? (
                              <Badge variant="error">Suspenso</Badge>
                            ) : (
                              <Badge variant="ok">Ativo</Badge>
                            )}
                            {!isSelf ? (
                              <Button
                                type="button"
                                size="sm"
                                variant={u.isSuspended ? "secondary" : "outline"}
                                loading={busyKey === `susp-${u.id}`}
                                onClick={() => void handleToggleUserSuspend(u.id, !u.isSuspended)}
                              >
                                {u.isSuspended ? "Reativar conta" : "Suspender conta"}
                              </Button>
                            ) : null}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          {u.profiles.map((p) => (
                            <span
                              key={`${u.id}-${p.profileType}`}
                              className="inline-flex items-center gap-1.5 rounded-full border border-[#363B42] bg-[#282C31] px-2.5 py-0.5 text-[11px]"
                            >
                              <span className="font-semibold text-[#F4F5F7]">{p.profileType}</span>
                              <span className="text-[#969DA6]">({p.status})</span>
                              {!(isSelf && p.profileType === "admin") ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleUpdateUserProfile(
                                      u.id,
                                      p.profileType,
                                      p.status === "active" ? "revoked" : "active"
                                    )
                                  }
                                  className="text-[#FF9140] hover:underline"
                                >
                                  {p.status === "active" ? "revogar" : "ativar"}
                                </button>
                              ) : null}
                            </span>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 gap-3 border-t border-[#363B42] pt-3 sm:grid-cols-2">
                          <div className="flex items-end gap-2">
                            <div className="flex-1">
                              <Select
                                label="Adicionar / ativar perfil"
                                value={selectedProfileToAdd[u.id] ?? "private_seller"}
                                onChange={(e) =>
                                  setSelectedProfileToAdd((prev) => ({
                                    ...prev,
                                    [u.id]: e.target.value
                                  }))
                                }
                                options={ALL_PROFILE_TYPES.map((pt) => ({ value: pt, label: pt }))}
                              />
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              loading={
                                busyKey ===
                                `prof-${u.id}-${selectedProfileToAdd[u.id] ?? "private_seller"}`
                              }
                              onClick={() =>
                                void handleUpdateUserProfile(
                                  u.id,
                                  selectedProfileToAdd[u.id] ?? "private_seller",
                                  "active"
                                )
                              }
                            >
                              Ativar
                            </Button>
                          </div>

                          <div className="flex items-end gap-2">
                            <div className="flex-1">
                              <Select
                                label="Atribuir plano (30 dias)"
                                value={
                                  selectedPlanByUser[u.id] ??
                                  u.activePlanCode ??
                                  matrix.plans[0]?.code ??
                                  ""
                                }
                                onChange={(e) =>
                                  setSelectedPlanByUser((prev) => ({
                                    ...prev,
                                    [u.id]: e.target.value
                                  }))
                                }
                                options={matrix.plans.map((pl) => ({
                                  value: pl.code,
                                  label: `${pl.name} (${formatMinorCurrency(pl.amountMinor, pl.currencyCode, "pt-BR")})`
                                }))}
                              />
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              loading={busyKey === `plan-${u.id}`}
                              onClick={() => void handleAssignUserPlan(u.id)}
                            >
                              Aplicar
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {tab === "security" ? (
        <div className="space-y-6" data-testid="admin-security-panel">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                PIN Admin de 4 Dígitos
              </CardTitle>
              <CardDescription>
                {securityStatus?.elevatedUntil
                  ? `Sessão admin elevada via ${securityStatus.lastMethod ?? "2FA"} até ${new Date(securityStatus.elevatedUntil).toLocaleTimeString("pt-BR")}.`
                  : "Altere ou redefina seu PIN numérico de 4 dígitos (hash PBKDF2-SHA256)."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleChangeAdminPin}
                className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end"
              >
                <Input
                  label="Novo PIN (4 dígitos)"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  pattern="\d{4}"
                  required
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                />
                <Input
                  label="Confirmar novo PIN"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  pattern="\d{4}"
                  required
                  value={confirmNewPin}
                  onChange={(e) => setConfirmNewPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                />
                <Button
                  type="submit"
                  variant="primary"
                  loading={busyKey === "change-pin"}
                  data-testid="admin-change-pin-btn"
                >
                  Atualizar PIN Admin
                </Button>
              </form>
            </CardContent>
          </Card>

          <PasskeyManagerCard />

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                Templates WhatsApp ({waTemplates.length})
              </CardTitle>
              <CardDescription>
                Texto padrão de contato utilizado no compartilhamento de anúncios (PT-BR e ES-PY).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveWhatsAppTemplate} className="space-y-3">
                <Input
                  label="Mensagem padrão (pt-BR)"
                  value={waBodyPt}
                  onChange={(e) => setWaBodyPt(e.target.value)}
                />
                <Input
                  label="Mensaje estándar (es-PY)"
                  value={waBodyEs}
                  onChange={(e) => setWaBodyEs(e.target.value)}
                />
                <Button type="submit" variant="secondary" loading={busyKey === "wa-template"}>
                  Salvar templates WhatsApp
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {tab === "matrix" ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Editor de Célula da Matriz (Com Versionamento e Auditoria)</CardTitle>
              <CardDescription>
                Clique em qualquer célula da matriz abaixo ou escolha plano e funcionalidade para
                ajustar modo, cota, visibilidade pública e política de vigência.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <Select
                  label="Plano"
                  value={selectedPlanCode}
                  onChange={(e) => selectCellForEdit(e.target.value, selectedFeatureKey)}
                  options={matrix.plans.map((p) => ({ value: p.code, label: p.name }))}
                  data-testid="matrix-editor-plan-select"
                />
                <Select
                  label="Funcionalidade"
                  value={selectedFeatureKey}
                  onChange={(e) => selectCellForEdit(selectedPlanCode, e.target.value)}
                  options={matrix.features.map((f) => ({ value: f.key, label: f.namePt }))}
                  data-testid="matrix-editor-feature-select"
                />
                <Select
                  label="Modo de acesso"
                  value={editMode}
                  onChange={(e) =>
                    setEditMode(e.target.value as AdminMatrixCellItem["accessMode"])
                  }
                  options={Object.entries(ACCESS_MODE_LABELS).map(([value, label]) => ({
                    value,
                    label
                  }))}
                  data-testid="matrix-editor-mode-select"
                />
                <Input
                  label="Quota numérica (se modo quota)"
                  type="number"
                  disabled={editMode !== "quota"}
                  value={editQuota}
                  onChange={(e) => setEditQuota(e.target.value)}
                  data-testid="matrix-editor-quota-input"
                />
                <Select
                  label="Política de vigência"
                  value={editPolicy}
                  onChange={(e) =>
                    setEditPolicy(e.target.value as AdminMatrixCellItem["effectivePolicy"])
                  }
                  options={[
                    { value: "immediate", label: "Imediata" },
                    { value: "new_subscriptions_only", label: "Somente novas assinaturas" },
                    { value: "next_billing_cycle", label: "Próximo ciclo" }
                  ]}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <Input
                    label="Motivo da alteração (registrado no histórico)"
                    placeholder="Ex.: Ajuste de cota comercial campanha Q1"
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    data-testid="matrix-editor-reason-input"
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2 pt-5 text-xs text-[#F4F5F7]">
                  <input
                    type="checkbox"
                    checked={editPublic}
                    onChange={(e) => setEditPublic(e.target.checked)}
                    data-testid="matrix-editor-public-checkbox"
                    className="h-4 w-4 accent-[#FF6B00]"
                  />
                  Visível na página pública /plans
                </label>
              </div>

              <Button
                type="button"
                size="sm"
                variant="primary"
                loading={busyKey === "save-cell"}
                onClick={() => void handleSaveMatrixCell()}
                data-testid="matrix-editor-save-btn"
              >
                Salvar célula e registrar versão
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CardTitle>Visão Completa da Matriz</CardTitle>
                <div className="flex flex-wrap gap-2">
                  <Select
                    aria-label="Filtrar por perfil"
                    value={profileFilter}
                    onChange={(e) => setProfileFilter(e.target.value)}
                    options={[
                      { value: "all", label: "Todos os perfis" },
                      { value: "private_seller", label: "Particular" },
                      { value: "independent_pro", label: "Independente PRO" },
                      { value: "dealer", label: "Loja Própria / Concessionária" }
                    ]}
                  />
                  <Select
                    aria-label="Filtrar por categoria"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    options={[
                      { value: "all", label: "Todas as categorias" },
                      ...categories.map((cat) => ({ value: cat, label: cat }))
                    ]}
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[780px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#363B42] text-[#969DA6]">
                    <th className="py-2 pr-3 font-semibold">Funcionalidade</th>
                    {visiblePlans.map((plan) => (
                      <th key={plan.code} className="px-2 py-2 font-semibold">
                        <div>{plan.name}</div>
                        <div className="font-normal text-[11px] text-[#969DA6]">
                          {formatMinorCurrency(plan.amountMinor, plan.currencyCode, "pt-BR")}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibleFeatures.map((feat) => (
                    <tr key={feat.key} className="border-b border-[#363B42]/60">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-[#F4F5F7]">{feat.namePt}</p>
                        <p className="font-mono text-[10px] text-[#969DA6]">
                          {feat.category} · {feat.key}
                        </p>
                      </td>
                      {visiblePlans.map((plan) => {
                        const cell = matrix.cells.find(
                          (c) => c.planCode === plan.code && c.featureKey === feat.key
                        );
                        const isSelected =
                          plan.code === selectedPlanCode && feat.key === selectedFeatureKey;
                        return (
                          <td key={`${plan.code}-${feat.key}`} className="px-2 py-2">
                            <button
                              type="button"
                              onClick={() => selectCellForEdit(plan.code, feat.key)}
                              data-testid={`admin-cell-${plan.code}-${feat.key}`}
                              className={`w-full rounded border px-2 py-1.5 text-left transition-colors ${
                                isSelected
                                  ? "border-[#FF6B00] bg-[#FF6B00]/15 text-[#F4F5F7]"
                                  : "border-[#363B42] bg-[#1C1F23] text-[#969DA6] hover:border-[#FF9140]"
                              }`}
                            >
                              <div className="font-semibold text-[#F4F5F7]">
                                {cell
                                  ? cell.accessMode === "quota"
                                    ? `Cota: ${cell.quotaLimit ?? 0}`
                                    : ACCESS_MODE_LABELS[cell.accessMode]
                                  : "Não definido"}
                              </div>
                              <div className="text-[10px]">
                                v{cell?.versionNumber ?? 0} ·{" "}
                                {cell?.isPublicVisible ? "Público" : "Oculto"}
                              </div>
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                Histórico de Versões da Matriz ({matrix.recentVersions.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs" data-testid="matrix-versions-list">
              {matrix.recentVersions.length === 0 ? (
                <p className="text-[#969DA6]">Nenhuma alteração versionada registrada ainda.</p>
              ) : (
                matrix.recentVersions.map((ver) => (
                  <div
                    key={ver.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#363B42] bg-[#1C1F23] px-3 py-2"
                  >
                    <div>
                      <span className="font-mono font-semibold text-[#F4F5F7]">
                        {ver.planCode} × {ver.featureKey} (v{ver.versionNumber})
                      </span>
                      {ver.reason ? (
                        <p className="text-[11px] text-[#969DA6]">Motivo: {ver.reason}</p>
                      ) : null}
                    </div>
                    <span className="text-[11px] text-[#969DA6]">{ver.createdAt}</span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
      {tab === "physical" ? (
        <div className="space-y-6" data-testid="admin-physical-queue">
          {identityQueue.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Verificações de Identidade Pendentes ({identityQueue.length})</CardTitle>
                <CardDescription>
                  Aprove ou rejeite solicitações de selo de identidade pessoal.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {identityQueue.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                  >
                    <div>
                      <p className="font-semibold text-[#F4F5F7]">{item.userName}</p>
                      <p className="text-[#969DA6]">
                        {item.userEmail} · {item.targetValue ?? "Sem documento"}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        loading={busyKey === `idver-${item.id}-approved`}
                        onClick={() => void handleReviewIdentity(item.id, "approved")}
                      >
                        Aprovar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        loading={busyKey === `idver-${item.id}-rejected`}
                        onClick={() => void handleReviewIdentity(item.id, "rejected")}
                      >
                        Rejeitar
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : null}

          <div className="space-y-4">
          {physicalQueue.length === 0 ? (
            <Card>
              <CardContent className="p-6 text-xs text-[#969DA6]">
                Nenhuma solicitação de verificação física de filial registrada ainda.
              </CardContent>
            </Card>
          ) : (
            physicalQueue.map((item) => (
              <Card key={item.id} data-testid={`admin-physical-item-${item.branchId}`}>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle>
                        {item.organizationName} — {item.branchName} ({item.city}/{item.countryCode})
                      </CardTitle>
                      <CardDescription>
                        Responsável: {item.responsibleName} · Identidade:{" "}
                        {item.responsibleIdentityVerified ? "verificada" : "pendente"} · Contato:{" "}
                        {item.responsibleContactVerified ? "verificado" : "pendente"}
                      </CardDescription>
                    </div>
                    <Badge
                      variant={
                        item.status === "approved"
                          ? "ok"
                          : item.status === "rejected" || item.status === "revoked"
                            ? "default"
                            : "warning"
                      }
                    >
                      {item.status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 gap-2 rounded border border-[#363B42] bg-[#121416] p-3 sm:grid-cols-3">
                    <div>
                      <span className="text-[#969DA6]">Coordenadas confirmadas:</span>{" "}
                      <span className="font-mono text-[#F4F5F7]">
                        {item.latitude != null && item.longitude != null
                          ? `${item.latitude.toFixed(5)}, ${item.longitude.toFixed(5)}`
                          : "Sem coordenadas"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#969DA6]">Foto fachada:</span>{" "}
                      <span className="font-mono text-[#F4F5F7]">
                        {item.facadePhotoKey ?? "Não informada"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#969DA6]">Evidência endereço:</span>{" "}
                      <span className="font-mono text-[#F4F5F7]">
                        {item.addressEvidenceKey ?? "Não informada"}
                      </span>
                    </div>
                  </div>

                  <Input
                    label="Parecer / Motivo da decisão"
                    placeholder="Ex.: Fachada e alfinete conferem"
                    value={reviewReasons[item.id] ?? ""}
                    onChange={(e) =>
                      setReviewReasons((prev) => ({ ...prev, [item.id]: e.target.value }))
                    }
                    data-testid={`admin-physical-reason-${item.branchId}`}
                  />

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      loading={busyKey === `rev-${item.id}-approved`}
                      onClick={() => void handleReviewPhysical(item.id, "approved")}
                      iconLeft={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      data-testid={`approve-physical-btn-${item.branchId}`}
                    >
                      Aprovar Loja Física
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      loading={busyKey === `rev-${item.id}-in_review`}
                      onClick={() => void handleReviewPhysical(item.id, "in_review")}
                    >
                      Marcar Em revisão
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      loading={busyKey === `rev-${item.id}-rejected`}
                      onClick={() => void handleReviewPhysical(item.id, "rejected")}
                      iconLeft={<XCircle className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />}
                      data-testid={`reject-physical-btn-${item.branchId}`}
                    >
                      Rejeitar
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      loading={busyKey === `rev-${item.id}-revoked`}
                      onClick={() => void handleReviewPhysical(item.id, "revoked")}
                    >
                      Revogar selo
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
          </div>
        </div>
      ) : null}

      {tab === "autopassport" ? <AutoPassportAdminPanel /> : null}
    </div>
  );
}
