"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Eye,
  GitBranch,
  History,
  MapPin,
  PlusCircle,
  Shield,
  ShieldAlert,
  Trash2,
  Users
} from "lucide-react";
import { BranchLocationPicker, type BranchLocationValue } from "@/components/maps/branch-location-picker";
import { OrgProfileEditor } from "@/components/organization/org-profile-editor";
import { CommercialTeamConsole } from "@/components/qr-sellers/commercial-team-console";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface OrgCustomRoleItem {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  description: string;
  isSystem: boolean;
  isActive: boolean;
  rankLevel: number;
  permissions: string[];
  createdAt: string;
  updatedAt: string;
}

export interface OrgMemberDetailItem {
  membershipId: string;
  userId: string;
  userName: string;
  userEmail: string;
  status: string;
  legacyRoleId: string;
  orgRoleIds: string[];
  orgRoleNames: string[];
  scopeType: "organization" | "branch";
  branchIds: string[];
  supervisorMembershipId: string | null;
  effectivePermissions: string[];
  createdAt: string;
  updatedAt: string;
}

export interface OrgBranchSummaryItem {
  id: string;
  organizationId: string;
  name: string;
  countryCode: string;
  city: string;
  commercialAddress: string | null;
  commercialWhatsapp?: string | null;
  commercialPhone?: string | null;
  commercialEmail?: string | null;
  openingHours?: Record<string, string[][]> | null;
  isHeadquarters: boolean;
  location: BranchLocationValue | null;
  physicalStoreVerified: boolean;
  latestPhysicalVerification: {
    id: string;
    status: "pending" | "in_review" | "approved" | "rejected" | "revoked";
    facadePhotoKey: string | null;
    addressEvidenceKey: string | null;
    reviewReason: string | null;
    createdAt: string;
  } | null;
}

export interface OrgHierarchyOverviewPayload {
  organization: {
    id: string;
    name: string;
    slug: string;
    orgType: string;
    countryCode: string;
    stateCode?: string | null;
    city?: string | null;
    legalName?: string | null;
    taxId?: string | null;
    responsibleName?: string | null;
    verificationStatus: string;
    commercialAddress: string | null;
    commercialWhatsapp?: string | null;
    commercialPhone?: string | null;
    commercialEmail?: string | null;
    tradeDescription?: string | null;
    openingHours?: Record<string, string[][]> | null;
    logoUrl?: string | null;
    bannerUrl?: string | null;
  };
  actorMembershipId: string;
  actorPermissions: string[];
  permissionCatalog: Array<{ key: string; labelPt: string; labelEs: string }>;
  roles: OrgCustomRoleItem[];
  members: OrgMemberDetailItem[];
  branches: OrgBranchSummaryItem[];
  auditLogs: Array<{
    id: string;
    actorUserId: string | null;
    action: string;
    resourceType: string;
    resourceId: string;
    metadata: Record<string, unknown> | null;
    createdAt: string;
  }>;
}

function extractApiErrorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === "object" && "detail" in data) {
    const detail = (data as { detail?: { message?: string } }).detail;
    if (detail?.message) return detail.message;
  }
  return fallback;
}

export function OrganizationConsole({
  organizationsList,
  initialOverview
}: {
  organizationsList: Array<{ id: string; name: string; orgType: string }>;
  initialOverview: OrgHierarchyOverviewPayload;
}) {
  const router = useRouter();
  const tM2 = useTranslations("marco2");
  const [overview, setOverview] = useState<OrgHierarchyOverviewPayload>(initialOverview);
  const [tab, setTab] = useState<"hierarchy" | "branches" | "team" | "profile">("hierarchy");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Create custom role state
  const [roleCode, setRoleCode] = useState("");
  const [roleName, setRoleName] = useState("");
  const [roleDesc, setRoleDesc] = useState("");
  const [rolePerms, setRolePerms] = useState<string[]>(["org.view", "inventory.view", "leads.view"]);

  // Preview state
  const [previewRoleIds, setPreviewRoleIds] = useState<string[]>(() =>
    initialOverview.roles.slice(0, 1).map((r) => r.id)
  );
  const [previewScope, setPreviewScope] = useState<"organization" | "branch">("organization");
  const [previewResult, setPreviewResult] = useState<{
    permissions: string[];
    escalationBlocked: boolean;
    blockedPermissions: string[];
  } | null>(null);

  // Add member state
  const [memberEmail, setMemberEmail] = useState("");
  const [memberRoleIds, setMemberRoleIds] = useState<string[]>(() => {
    const seller = initialOverview.roles.find((r) => r.code === "seller");
    return seller ? [seller.id] : [];
  });
  const [memberScope, setMemberScope] = useState<"organization" | "branch">("organization");
  const [memberBranchIds, setMemberBranchIds] = useState<string[]>(() =>
    initialOverview.branches[0] ? [initialOverview.branches[0].id] : []
  );
  const [memberSupervisorId, setMemberSupervisorId] = useState<string>("");

  // Per-member supervisor selector
  const [supSelection, setSupSelection] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const m of initialOverview.members) {
      map[m.membershipId] = m.supervisorMembershipId ?? "";
    }
    return map;
  });

  // New branch + physical verification inputs per branch
  const [newBranchName, setNewBranchName] = useState("");
  const [newBranchCity, setNewBranchCity] = useState("");
  const [facadeKeys, setFacadeKeys] = useState<Record<string, string>>({});
  const [addressKeys, setAddressKeys] = useState<Record<string, string>>({});
  const [verifNotes, setVerifNotes] = useState<Record<string, string>>({});

  const orgId = overview.organization.id;

  async function refreshOverview() {
    const res = await fetch(`/api/organizations/${encodeURIComponent(orgId)}/hierarchy`, {
      cache: "no-store"
    });
    if (res.ok) {
      const next = (await res.json()) as OrgHierarchyOverviewPayload;
      setOverview(next);
      const nextSup: Record<string, string> = {};
      for (const m of next.members) {
        nextSup[m.membershipId] = m.supervisorMembershipId ?? "";
      }
      setSupSelection(nextSup);
      if (next.branches.length > 0) {
        setMemberBranchIds((prev) => (prev.length > 0 ? prev : [next.branches[0]!.id]));
      }
    }
  }

  async function handleCreateRole(event: FormEvent) {
    event.preventDefault();
    setBusyKey("create-role");
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/organizations/${encodeURIComponent(orgId)}/roles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: roleCode.trim().toLowerCase(),
          name: roleName.trim(),
          description: roleDesc.trim(),
          rankLevel: 55,
          permissions: rolePerms
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiErrorMessage(data, "Não foi possível criar o cargo."));
        return;
      }
      setRoleCode("");
      setRoleName("");
      setRoleDesc("");
      setFeedback("Cargo personalizado criado com auditoria.");
      await refreshOverview();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeactivateRole(roleId: string) {
    setBusyKey(`deact-${roleId}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(orgId)}/roles/${encodeURIComponent(roleId)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiErrorMessage(data, "Não foi possível desativar o cargo."));
        return;
      }
      setFeedback("Cargo desativado.");
      await refreshOverview();
    } finally {
      setBusyKey(null);
    }
  }

  async function handlePreviewPermissions() {
    setBusyKey("preview");
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(orgId)}/hierarchy/preview`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            roleIds: previewRoleIds,
            scopeType: previewScope,
            branchIds: previewScope === "branch" ? memberBranchIds : []
          })
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiErrorMessage(data, "Não foi possível simular permissões."));
        return;
      }
      setPreviewResult(
        data as {
          permissions: string[];
          escalationBlocked: boolean;
          blockedPermissions: string[];
        }
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleAddMember(event: FormEvent) {
    event.preventDefault();
    setBusyKey("add-member");
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/organizations/${encodeURIComponent(orgId)}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: memberEmail.trim(),
          orgRoleIds: memberRoleIds,
          scopeType: memberScope,
          branchIds: memberScope === "branch" ? memberBranchIds : [],
          supervisorMembershipId: memberSupervisorId || null
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiErrorMessage(data, "Não foi possível adicionar o membro."));
        return;
      }
      setMemberEmail("");
      setFeedback("Membro adicionado com RBAC, escopo e vínculo hierárquico.");
      await refreshOverview();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSaveSupervisor(subordinateMembershipId: string) {
    setBusyKey(`sup-${subordinateMembershipId}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const supervisorMembershipId = supSelection[subordinateMembershipId] || null;
      const res = await fetch(`/api/organizations/${encodeURIComponent(orgId)}/hierarchy/links`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subordinateMembershipId, supervisorMembershipId })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiErrorMessage(data, "Vínculo hierárquico bloqueado."));
        return;
      }
      setFeedback("Vínculo de supervisão atualizado sem alterar permissões RBAC.");
      await refreshOverview();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRevokeMember(membershipId: string) {
    setBusyKey(`rev-${membershipId}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(orgId)}/members/${encodeURIComponent(membershipId)}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiErrorMessage(data, "Não foi possível revogar o membro."));
        return;
      }
      setFeedback("Acesso do membro revogado imediatamente.");
      await refreshOverview();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCreateBranch(event: FormEvent) {
    event.preventDefault();
    setBusyKey("create-branch");
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/identity/organizations/${encodeURIComponent(orgId)}/branches`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: newBranchName.trim(),
            city: newBranchCity.trim(),
            countryCode: overview.organization.countryCode === "PY" ? "PY" : "BR"
          })
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiErrorMessage(data, "Não foi possível criar a filial."));
        return;
      }
      setNewBranchName("");
      setNewBranchCity("");
      setFeedback("Filial criada. Posicione e confirme o alfinete no mapa abaixo.");
      await refreshOverview();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUploadEvidence(
    branchId: string,
    kind: "facade" | "address",
    file: File | undefined
  ) {
    if (!file) return;
    setBusyKey(`ev-${branchId}-${kind}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(
        `/api/identity/organizations/${encodeURIComponent(orgId)}/branches/${encodeURIComponent(branchId)}/evidence/${kind}`,
        { method: "POST", body: formData }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiErrorMessage(data, "Falha ao enviar evidência."));
        return;
      }
      if (data?.storageKey) {
        if (kind === "facade") {
          setFacadeKeys((prev) => ({ ...prev, [branchId]: String(data.storageKey) }));
        } else {
          setAddressKeys((prev) => ({ ...prev, [branchId]: String(data.storageKey) }));
        }
      }
      setFeedback(
        kind === "facade"
          ? "Foto da fachada enviada em armazenamento privado."
          : "Evidência de endereço enviada em armazenamento privado."
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSubmitPhysicalVerification(branchId: string) {
    setBusyKey(`phys-${branchId}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(orgId)}/branches/${encodeURIComponent(branchId)}/physical-verification`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            facadePhotoKey: (facadeKeys[branchId] ?? "").trim() || null,
            addressEvidenceKey: (addressKeys[branchId] ?? "").trim() || null,
            notes: (verifNotes[branchId] ?? "").trim() || null
          })
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(extractApiErrorMessage(data, "Falha ao enviar verificação física."));
        return;
      }
      setFeedback("Solicitação de Loja Física Verificada enviada para fila administrativa.");
      await refreshOverview();
    } finally {
      setBusyKey(null);
    }
  }

  const activeMembers = overview.members.filter((m) => m.status === "active");
  const branchNameMap = Object.fromEntries(overview.branches.map((b) => [b.id, b.name]));

  function renderTree(supervisorId: string | null, depth: number): React.ReactNode {
    const children = activeMembers.filter((m) => m.supervisorMembershipId === supervisorId);
    if (children.length === 0) return null;
    return (
      <div className={depth > 0 ? "ml-4 border-l border-[#363B42] pl-3 space-y-2" : "space-y-2"}>
        {children.map((m) => (
          <div key={m.membershipId} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] px-3 py-2 text-xs">
              <div className="min-w-0">
                <p className="font-semibold text-[#F4F5F7]">
                  {m.userName}{" "}
                  <span className="font-normal text-[#969DA6]">({m.userEmail})</span>
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {m.orgRoleNames.map((rn) => (
                    <Badge key={rn} variant="accent">
                      {rn}
                    </Badge>
                  ))}
                  <Badge variant="default">
                    {m.scopeType === "organization"
                      ? "Escopo: Organização"
                      : `Filiais: ${m.branchIds.map((id) => branchNameMap[id] ?? id).join(", ")}`}
                  </Badge>
                </div>
              </div>
              <span className="text-[11px] text-[#969DA6]">
                {m.effectivePermissions.length} permissões
              </span>
            </div>
            {renderTree(m.membershipId, depth + 1)}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6"
      data-testid="organization-console"
    >
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Badge variant="accent">
              <Building2 className="h-3 w-3" aria-hidden="true" />
              {overview.organization.name} ({overview.organization.countryCode})
            </Badge>
            <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">{tM2("orgConsoleTitle")}</h1>
            <p className="mt-1 max-w-3xl text-sm text-[#969DA6]">{tM2("orgConsoleSubtitle")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {organizationsList.length > 1 ? (
              <Select
                aria-label="Selecionar organização"
                value={orgId}
                onChange={(e) =>
                  router.push(`/app/organization?orgId=${encodeURIComponent(e.target.value)}`)
                }
                options={organizationsList.map((o) => ({
                  value: o.id,
                  label: `${o.name} (${o.orgType})`
                }))}
              />
            ) : null}
            <Link
              href={`/app/inventory?orgId=${encodeURIComponent(orgId)}`}
              className="inline-flex h-9 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Estoque & Aging
            </Link>
            <Link
              href={`/app/crm?orgId=${encodeURIComponent(orgId)}`}
              className="inline-flex h-9 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              CRM WhatsApp
            </Link>
            <Link
              href="/app/b2b"
              className="inline-flex h-9 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Rede B2B
            </Link>
            <Link
              href="/app/radar"
              className="inline-flex h-9 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Radar IA
            </Link>
            <Link
              href="/app/intelligence"
              className="inline-flex h-9 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Inteligência IPD
            </Link>
            <Link
              href={`/lojas/${encodeURIComponent(overview.organization.slug || orgId)}`}
              className="inline-flex h-9 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Ver vitrine pública
            </Link>
            <Link
              href="/app"
              className="inline-flex h-9 items-center rounded-lg border border-[#363B42] px-3 text-xs text-[#969DA6] hover:text-[#F4F5F7]"
            >
              ← Central da Conta
            </Link>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant={tab === "hierarchy" ? "primary" : "secondary"}
            onClick={() => setTab("hierarchy")}
            iconLeft={<GitBranch className="h-3.5 w-3.5" aria-hidden="true" />}
            data-testid="org-tab-hierarchy"
          >
            {tM2("tabHierarchy")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={tab === "branches" ? "primary" : "secondary"}
            onClick={() => setTab("branches")}
            iconLeft={<MapPin className="h-3.5 w-3.5" aria-hidden="true" />}
            data-testid="org-tab-branches"
          >
            {tM2("tabBranchesMap")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={tab === "team" ? "primary" : "secondary"}
            onClick={() => setTab("team")}
            iconLeft={<Users className="h-3.5 w-3.5" aria-hidden="true" />}
            data-testid="org-tab-team"
          >
            Equipe Comercial
          </Button>
          <Button
            type="button"
            size="sm"
            variant={tab === "profile" ? "primary" : "secondary"}
            onClick={() => setTab("profile")}
            iconLeft={<Building2 className="h-3.5 w-3.5" aria-hidden="true" />}
            data-testid="org-tab-profile"
          >
            Dados da loja
          </Button>
        </div>
      </section>

      {errorMsg ? (
        <div
          role="alert"
          data-testid="org-console-error"
          className="rounded-lg border border-rose-500/40 bg-rose-950/20 px-4 py-3 text-xs text-rose-300"
        >
          {errorMsg}
        </div>
      ) : null}

      {feedback ? (
        <div
          role="status"
          data-testid="org-console-feedback"
          className="rounded-lg border border-emerald-500/40 bg-emerald-950/20 px-4 py-3 text-xs text-emerald-300"
        >
          {feedback}
        </div>
      ) : null}

      {tab === "profile" ? (
        <OrgProfileEditor organization={overview.organization} onSaved={refreshOverview} />
      ) : tab === "team" ? (
        <CommercialTeamConsole
          organizationId={orgId}
          roles={overview.roles.map((r) => ({ id: r.id, name: r.name }))}
        />
      ) : null}

      {tab === "hierarchy" ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Organograma separado do RBAC */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                  Organograma (Separado das Permissões RBAC)
                </CardTitle>
                <CardDescription>
                  Defina relações de reporte direto; alterar supervisão não altera permissões RBAC.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">{renderTree(null, 0)}</CardContent>
            </Card>

            {/* Pré-visualização de permissões efetivas */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Eye className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                  Prévia de Permissões Efetivas
                </CardTitle>
                <CardDescription>
                  Simule cargos e escopo antes de salvar para evitar escalonamento ou excesso de
                  acesso.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="flex flex-wrap gap-2">
                  {overview.roles
                    .filter((r) => r.isActive)
                    .map((role) => {
                      const checked = previewRoleIds.includes(role.id);
                      return (
                        <label
                          key={role.id}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#363B42] bg-[#1C1F23] px-2.5 py-1"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setPreviewRoleIds((prev) =>
                                checked ? prev.filter((id) => id !== role.id) : [...prev, role.id]
                              )
                            }
                          />
                          <span>{role.name}</span>
                        </label>
                      );
                    })}
                </div>
                <Select
                  label="Escopo simulado"
                  value={previewScope}
                  onChange={(e) => setPreviewScope(e.target.value as "organization" | "branch")}
                  options={[
                    { value: "organization", label: "Organização inteira" },
                    { value: "branch", label: "Restrito por filial" }
                  ]}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={busyKey === "preview"}
                  onClick={() => void handlePreviewPermissions()}
                  data-testid="preview-permissions-btn"
                >
                  Pré-visualizar permissões efetivas
                </Button>
                {previewResult ? (
                  <div
                    className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                    data-testid="preview-permissions-result"
                  >
                    {previewResult.escalationBlocked ? (
                      <p className="font-semibold text-rose-400">
                        Bloqueio anti-escalonamento:{" "}
                        {previewResult.blockedPermissions.join(", ")}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap gap-1">
                      {previewResult.permissions.map((perm) => (
                        <Badge key={perm} variant="default" className="font-mono">
                          {perm}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Cargos e criação de cargo personalizado */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Shield className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                  Cargos RBAC (Iniciais + Personalizados)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="space-y-2">
                  {overview.roles.map((r) => (
                    <div
                      key={r.id}
                      data-testid={`org-role-row-${r.code}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                    >
                      <div>
                        <p className="font-semibold text-[#F4F5F7]">
                          {r.name}{" "}
                          <span className="font-mono text-[11px] text-[#969DA6]">({r.code})</span>
                        </p>
                        <p className="text-[11px] text-[#969DA6]">
                          {r.permissions.length} permissões · {r.isSystem ? "Sistema" : "Custom"}{" "}
                          {r.isActive ? "" : "· Inativo"}
                        </p>
                      </div>
                      {!r.isSystem && r.isActive ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          loading={busyKey === `deact-${r.id}`}
                          onClick={() => void handleDeactivateRole(r.id)}
                        >
                          Desativar
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={handleCreateRole}
                  className="space-y-3 border-t border-[#363B42] pt-3"
                >
                  <p className="font-semibold text-[#F4F5F7]">Criar Cargo Personalizado</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Input
                      label="Código (ex: supervisor_filial)"
                      required
                      value={roleCode}
                      onChange={(e) => setRoleCode(e.target.value)}
                      data-testid="custom-role-code-input"
                    />
                    <Input
                      label="Nome do cargo"
                      required
                      value={roleName}
                      onChange={(e) => setRoleName(e.target.value)}
                      data-testid="custom-role-name-input"
                    />
                  </div>
                  <Input
                    label="Descrição"
                    value={roleDesc}
                    onChange={(e) => setRoleDesc(e.target.value)}
                  />
                  <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto rounded border border-[#363B42] bg-[#121416] p-2 sm:grid-cols-2">
                    {overview.permissionCatalog.map((perm) => {
                      const checked = rolePerms.includes(perm.key);
                      return (
                        <label key={perm.key} className="flex cursor-pointer items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setRolePerms((prev) =>
                                checked ? prev.filter((k) => k !== perm.key) : [...prev, perm.key]
                              )
                            }
                            data-testid={`role-perm-checkbox-${perm.key}`}
                          />
                          <span className="truncate font-mono text-[11px]">{perm.key}</span>
                        </label>
                      );
                    })}
                  </div>
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    loading={busyKey === "create-role"}
                    iconLeft={<PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                    data-testid="create-custom-role-btn"
                  >
                    Salvar cargo personalizado
                  </Button>
                </form>
              </CardContent>
            </Card>

            {/* Membros, escopo por filial e superior hierárquico */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                  Membros, Escopo por Filial e Supervisão
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="space-y-2.5">
                  {overview.members.map((m) => (
                    <div
                      key={m.membershipId}
                      data-testid={`org-member-row-${m.membershipId}`}
                      className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[#F4F5F7]">
                            {m.userName}{" "}
                            <span className="text-[11px] font-normal text-[#969DA6]">
                              ({m.userEmail})
                            </span>
                          </p>
                          <p className="text-[11px] text-[#969DA6]">
                            Cargos: {m.orgRoleNames.join(", ")} · Status: {m.status}
                          </p>
                        </div>
                        {m.status === "active" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            loading={busyKey === `rev-${m.membershipId}`}
                            onClick={() => void handleRevokeMember(m.membershipId)}
                            iconLeft={<Trash2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />}
                            data-testid={`revoke-member-btn-${m.membershipId}`}
                          >
                            Revogar
                          </Button>
                        ) : null}
                      </div>

                      {m.status === "active" ? (
                        <div className="flex flex-wrap items-end gap-2">
                          <div className="min-w-[180px] flex-1">
                            <Select
                              label="Superior hierárquico"
                              value={supSelection[m.membershipId] ?? ""}
                              onChange={(e) =>
                                setSupSelection((prev) => ({
                                  ...prev,
                                  [m.membershipId]: e.target.value
                                }))
                              }
                              options={[
                                { value: "", label: "Sem superior (raiz)" },
                                ...activeMembers.map((cand) => ({
                                  value: cand.membershipId,
                                  label: cand.userName
                                }))
                              ]}
                              data-testid={`member-supervisor-select-${m.membershipId}`}
                            />
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            loading={busyKey === `sup-${m.membershipId}`}
                            onClick={() => void handleSaveSupervisor(m.membershipId)}
                            data-testid={`save-supervisor-btn-${m.membershipId}`}
                          >
                            Salvar vínculo
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>

                <form
                  onSubmit={handleAddMember}
                  className="space-y-3 border-t border-[#363B42] pt-3"
                >
                  <p className="font-semibold text-[#F4F5F7]">Adicionar Membro por E-mail</p>
                  <Input
                    label="E-mail de usuário já cadastrado"
                    type="email"
                    required
                    value={memberEmail}
                    onChange={(e) => setMemberEmail(e.target.value)}
                    data-testid="add-member-email-input"
                  />
                  <div className="flex flex-wrap gap-2">
                    {overview.roles
                      .filter((r) => r.isActive)
                      .map((role) => {
                        const checked = memberRoleIds.includes(role.id);
                        return (
                          <label
                            key={role.id}
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#363B42] bg-[#121416] px-2 py-1"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setMemberRoleIds((prev) =>
                                  checked ? prev.filter((id) => id !== role.id) : [...prev, role.id]
                                )
                              }
                              data-testid={`add-member-role-${role.code}`}
                            />
                            <span>{role.name}</span>
                          </label>
                        );
                      })}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <Select
                      label="Escopo do membro"
                      value={memberScope}
                      onChange={(e) => setMemberScope(e.target.value as "organization" | "branch")}
                      options={[
                        { value: "organization", label: "Organização inteira" },
                        { value: "branch", label: "Filiais específicas" }
                      ]}
                      data-testid="add-member-scope-select"
                    />
                    <Select
                      label="Superior hierárquico (opcional)"
                      value={memberSupervisorId}
                      onChange={(e) => setMemberSupervisorId(e.target.value)}
                      options={[
                        { value: "", label: "Sem superior" },
                        ...activeMembers.map((m) => ({
                          value: m.membershipId,
                          label: m.userName
                        }))
                      ]}
                    />
                  </div>
                  {memberScope === "branch" ? (
                    <div className="flex flex-wrap gap-2">
                      {overview.branches.map((b) => {
                        const checked = memberBranchIds.includes(b.id);
                        return (
                          <label
                            key={b.id}
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#363B42] bg-[#121416] px-2 py-1"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setMemberBranchIds((prev) =>
                                  checked ? prev.filter((id) => id !== b.id) : [...prev, b.id]
                                )
                              }
                              data-testid={`add-member-branch-${b.id}`}
                            />
                            <span>{b.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  ) : null}
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    loading={busyKey === "add-member"}
                    data-testid="add-member-submit-btn"
                  >
                    Adicionar membro à organização
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                Auditoria Organizacional ({overview.auditLogs.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs">
              {overview.auditLogs.slice(0, 12).map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#363B42] bg-[#1C1F23] px-3 py-1.5"
                >
                  <span className="font-mono text-[#F4F5F7]">{log.action}</span>
                  <span className="text-[#969DA6]">
                    {log.resourceType}:{log.resourceId.slice(0, 8)} · {log.createdAt}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      ) : tab === "branches" ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Adicionar Nova Filial</CardTitle>
              <CardDescription>
                Cada filial possui localização própria no mapa e solicitação independente do selo{" "}
                <strong>{tM2("physicalStoreVerified")}</strong> (sem documentação empresarial).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={handleCreateBranch}
                className="grid grid-cols-1 gap-3 sm:grid-cols-3"
              >
                <Input
                  label="Nome da filial"
                  required
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  data-testid="new-branch-name-input"
                />
                <Input
                  label="Cidade"
                  required
                  value={newBranchCity}
                  onChange={(e) => setNewBranchCity(e.target.value)}
                  data-testid="new-branch-city-input"
                />
                <div className="flex items-end">
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    loading={busyKey === "create-branch"}
                    data-testid="create-branch-submit-btn"
                  >
                    Criar filial
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {overview.branches.map((branch) => {
            const verif = branch.latestPhysicalVerification;
            return (
              <Card key={branch.id} data-testid={`branch-card-${branch.id}`}>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <CardTitle>
                        {branch.name} — {branch.city} ({branch.countryCode})
                      </CardTitle>
                      <CardDescription>
                        {branch.isHeadquarters ? "Filial Matriz" : "Filial"} · ID:{" "}
                        {branch.id.slice(0, 8)}
                      </CardDescription>
                    </div>
                    {branch.physicalStoreVerified ? (
                      <Badge variant="ok" data-testid={`branch-verified-badge-${branch.id}`}>
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        {tM2("physicalStoreVerified")}
                      </Badge>
                    ) : (
                      <Badge variant="warning" data-testid={`branch-status-badge-${branch.id}`}>
                        <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                        {verif ? `Verificação física: ${verif.status}` : "Loja física não verificada"}
                      </Badge>
                    )}
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <BranchLocationPicker
                    orgId={orgId}
                    branchId={branch.id}
                    branchName={branch.name}
                    initialCity={branch.city}
                    initialCountryCode={branch.countryCode}
                    initialLocation={branch.location}
                    onSaved={() => {
                      void refreshOverview();
                    }}
                  />

                  <div className="space-y-3 rounded-xl border border-[#363B42] bg-[#121416] p-4 text-xs">
                    <p className="font-semibold text-[#F4F5F7]">
                      Solicitar Selo &ldquo;{tM2("physicalStoreVerified")}&rdquo; desta Filial
                    </p>
                    <p className="text-[#969DA6]">
                      Exige: organização loja física, alfinete confirmado no mapa, foto da fachada ou
                      evidência física de endereço e responsável com identidade pessoal verificada.{" "}
                      <strong>Nunca exige CNPJ/RUC ou contrato social.</strong>
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <div className="space-y-1">
                        <Input
                          label="Foto da fachada (chave ou upload)"
                          placeholder="evidence/fachada-filial.jpg"
                          value={facadeKeys[branch.id] ?? ""}
                          onChange={(e) =>
                            setFacadeKeys((prev) => ({ ...prev, [branch.id]: e.target.value }))
                          }
                          data-testid={`branch-facade-input-${branch.id}`}
                        />
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,application/pdf"
                          className="text-[11px] text-[#969DA6]"
                          onChange={(e) =>
                            void handleUploadEvidence(branch.id, "facade", e.target.files?.[0])
                          }
                        />
                      </div>
                      <div className="space-y-1">
                        <Input
                          label="Evidência de endereço (opcional)"
                          placeholder="evidence/placa-numero.jpg"
                          value={addressKeys[branch.id] ?? ""}
                          onChange={(e) =>
                            setAddressKeys((prev) => ({ ...prev, [branch.id]: e.target.value }))
                          }
                          data-testid={`branch-address-ev-input-${branch.id}`}
                        />
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,application/pdf"
                          className="text-[11px] text-[#969DA6]"
                          onChange={(e) =>
                            void handleUploadEvidence(branch.id, "address", e.target.files?.[0])
                          }
                        />
                      </div>
                      <Input
                        label="Observações de localização"
                        placeholder="Horário comercial e referência"
                        value={verifNotes[branch.id] ?? ""}
                        onChange={(e) =>
                          setVerifNotes((prev) => ({ ...prev, [branch.id]: e.target.value }))
                        }
                      />
                    </div>
                    {verif?.reviewReason ? (
                      <p className="text-[11px] text-[#FF9140]">
                        Último parecer admin: {verif.reviewReason}
                      </p>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      loading={busyKey === `phys-${branch.id}`}
                      onClick={() => void handleSubmitPhysicalVerification(branch.id)}
                      data-testid={`submit-physical-verif-btn-${branch.id}`}
                    >
                      Enviar verificação física da filial
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
