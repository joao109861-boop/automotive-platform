"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Building2, CheckCircle2, PlusCircle, ShieldAlert, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { OrganizationType, ProfileType } from "@automotive-platform/types";
import { PROFILE_TO_AREA_SLUG } from "@/lib/areas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface IdentityMePayload {
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
  };
  profiles: Array<{
    id: string;
    userId: string;
    profileType: ProfileType;
    status: string;
    displayName: string;
    countryCode: "BR" | "PY";
    preferredLocale: "pt-BR" | "es-PY";
    regionLabel: string | null;
    specialties: string[];
    createdAt: string;
  }>;
  organizations: Array<{
    id: string;
    slug: string;
    orgType: OrganizationType;
    name: string;
    legalName: string | null;
    taxId: string | null;
    countryCode: "BR" | "PY";
    verificationStatus: "unverified" | "pending_review" | "verified" | "rejected";
    commercialAddress: string | null;
    responsibleName: string | null;
    myRole: "owner" | "manager" | "member" | null;
    createdAt: string;
  }>;
  entitlements: Array<{
    id: string;
    subjectType: "user" | "organization";
    subjectId: string;
    moduleKey: string;
    status: string;
    source: string;
    expiresAt: string | null;
  }>;
}

const ACTIVATABLE_PROFILES: readonly Exclude<ProfileType, "admin">[] = [
  "private_seller",
  "independent_pro",
  "dealer",
  "workshop",
  "parts_supplier",
  "insurance_broker"
];

export function AccountHub({ initialData }: { initialData: IdentityMePayload }) {
  const tPortal = useTranslations("portal");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();

  const [selectedProfile, setSelectedProfile] = useState<string>("dealer");
  const [profileCountry, setProfileCountry] = useState<"BR" | "PY">("BR");
  const [regionLabel, setRegionLabel] = useState("");
  const [activatingProfile, setActivatingProfile] = useState(false);

  const [orgType, setOrgType] = useState<OrganizationType>("dealer");
  const [orgName, setOrgName] = useState("");
  const [orgCountry, setOrgCountry] = useState<"BR" | "PY">("BR");
  const [orgAddress, setOrgAddress] = useState("");
  const [creatingOrg, setCreatingOrg] = useState(false);

  const [branchInputs, setBranchInputs] = useState<
    Record<string, { name: string; city: string; busy: boolean }>
  >({});
  const [feedback, setFeedback] = useState<string | null>(null);

  async function handleActivateProfile(event: FormEvent) {
    event.preventDefault();
    setActivatingProfile(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/identity/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileType: selectedProfile,
          countryCode: profileCountry,
          preferredLocale: locale === "es-PY" ? "es-PY" : "pt-BR",
          regionLabel: regionLabel.trim() || undefined
        })
      });
      if (!res.ok) {
        setFeedback("Error activating profile");
        return;
      }
      setRegionLabel("");
      router.refresh();
    } finally {
      setActivatingProfile(false);
    }
  }

  async function handleCreateOrg(event: FormEvent) {
    event.preventDefault();
    if (!orgName.trim()) return;
    setCreatingOrg(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/identity/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orgType,
          name: orgName.trim(),
          countryCode: orgCountry,
          commercialAddress: orgAddress.trim() || undefined
        })
      });
      if (!res.ok) {
        setFeedback("Error creating organization");
        return;
      }
      setOrgName("");
      setOrgAddress("");
      router.refresh();
    } finally {
      setCreatingOrg(false);
    }
  }

  async function handleCreateBranch(orgId: string, countryCode: "BR" | "PY") {
    const entry = branchInputs[orgId];
    if (!entry?.name.trim() || !entry?.city.trim()) return;
    setBranchInputs((prev) => ({
      ...prev,
      [orgId]: { ...entry, busy: true }
    }));
    try {
      const res = await fetch(`/api/identity/organizations/${encodeURIComponent(orgId)}/branches`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: entry.name.trim(),
          city: entry.city.trim(),
          countryCode,
          isHeadquarters: true
        })
      });
      if (res.ok) {
        setBranchInputs((prev) => ({
          ...prev,
          [orgId]: { name: "", city: "", busy: false }
        }));
        setFeedback(`Filial criada (${entry.name.trim()})`);
        router.refresh();
      }
    } finally {
      setBranchInputs((prev) => ({
        ...prev,
        [orgId]: { ...(prev[orgId] ?? { name: "", city: "" }), busy: false }
      }));
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Badge variant="accent">{tPortal("hubBadge")}</Badge>
            <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">{tPortal("hubTitle")}</h1>
            <p className="mt-1 max-w-2xl text-sm text-[#969DA6]">{tPortal("hubSubtitle")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/app/sell"
              data-testid="hub-sell-link"
              className="rounded-lg bg-[#FF6B00] px-3.5 py-2 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
            >
              Vender / Anunciar Veículo
            </Link>
            <Link
              href="/app/garage"
              data-testid="hub-garage-link"
              className="rounded-lg border border-[#363B42] bg-[#282C31] px-3.5 py-2 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Minha Garagem (Etapa 08)
            </Link>
            <Link
              href="/app/workshops"
              data-testid="hub-workshops-link"
              className="rounded-lg border border-[#363B42] bg-[#282C31] px-3.5 py-2 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Oficinas (Etapa 08)
            </Link>
            <Link
              href="/app/parts"
              data-testid="hub-parts-link"
              className="rounded-lg border border-[#363B42] bg-[#282C31] px-3.5 py-2 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              AutoParts (Etapa 09)
            </Link>
            <Link
              href="/app/parts/supplier"
              data-testid="hub-parts-supplier-link"
              className="rounded-lg border border-[#363B42] bg-[#282C31] px-3.5 py-2 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Fornecedor Peças (Etapa 09)
            </Link>
            <Link
              href="/app/commercial"
              data-testid="hub-commercial-link"
              className="rounded-lg border border-[#FF6B00] bg-[#282C31] px-3.5 py-2 text-xs font-semibold text-[#FF9140] hover:bg-[#363B42]"
            >
              Central Comercial (Etapa 07)
            </Link>
            <Link
              href="/app/autostudio"
              data-testid="hub-autostudio-link"
              className="rounded-lg bg-[#FF6B00] px-3.5 py-2 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
            >
              AutoStudio (Etapa 05)
            </Link>
            <div className="rounded-lg border border-[#363B42] bg-[#282C31] px-4 py-2.5 text-xs">
              <p className="font-semibold text-[#F4F5F7]">{initialData.user.name}</p>
              <p className="text-[#969DA6]">{initialData.user.email}</p>
            </div>
          </div>
        </div>
        {feedback ? (
          <p role="status" className="mt-3 text-xs text-[#FF9140]">
            {feedback}
          </p>
        ) : null}
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Perfis Ativos */}
        <Card>
          <CardHeader>
            <CardTitle>{tPortal("activeProfilesTitle")}</CardTitle>
            <CardDescription>
              {initialData.profiles.length} / {ACTIVATABLE_PROFILES.length + 1}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {initialData.profiles.map((prof) => {
              const areaSlug = PROFILE_TO_AREA_SLUG[prof.profileType];
              return (
                <div
                  key={prof.id}
                  data-testid={`active-profile-${prof.profileType}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3.5"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#F4F5F7]">
                        {tPortal(`profiles.${prof.profileType}`)}
                      </span>
                      <Badge variant="ok">{prof.status}</Badge>
                      <Badge>{prof.countryCode}</Badge>
                    </div>
                    {prof.regionLabel ? (
                      <p className="mt-0.5 text-xs text-[#969DA6]">{prof.regionLabel}</p>
                    ) : null}
                  </div>
                  <Link
                    href={`/app/${areaSlug}`}
                    data-testid={`open-area-${areaSlug}`}
                    className="inline-flex h-8 items-center rounded-md bg-[#FF6B00] px-3 text-xs font-semibold text-[#121416] hover:bg-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
                  >
                    {tPortal("openAreaBtn")}
                  </Link>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Ativar Novo Perfil */}
        <Card>
          <CardHeader>
            <CardTitle>{tPortal("activateProfileTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleActivateProfile} className="space-y-4">
              <Select
                label={tPortal("activeProfilesTitle")}
                value={selectedProfile}
                onChange={(e) => setSelectedProfile(e.target.value)}
                options={ACTIVATABLE_PROFILES.map((p) => ({
                  value: p,
                  label: tPortal(`profiles.${p}`)
                }))}
                data-testid="activate-profile-select"
              />
              <Select
                label={tCommon("languageLabel")}
                value={profileCountry}
                onChange={(e) => setProfileCountry(e.target.value as "BR" | "PY")}
                options={[
                  { value: "BR", label: "Brasil (BR)" },
                  { value: "PY", label: "Paraguay (PY)" }
                ]}
              />
              <Input
                label="Região (opcional, ex.: Grande Curitiba / Asunción)"
                value={regionLabel}
                onChange={(e) => setRegionLabel(e.target.value)}
              />
              <Button
                type="submit"
                variant="primary"
                loading={activatingProfile}
                data-testid="activate-profile-submit"
                iconLeft={<PlusCircle className="h-4 w-4" aria-hidden="true" />}
              >
                {tPortal("activateProfileBtn")}
              </Button>
            </form>
          </CardContent>
        </Card>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Organizações & Filiais */}
        <Card>
          <CardHeader>
            <CardTitle>{tPortal("organizationsTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {initialData.organizations.length === 0 ? (
              <p className="text-xs text-[#969DA6]">{tCommon("noData")}</p>
            ) : (
              initialData.organizations.map((org) => {
                const branchDraft = branchInputs[org.id] ?? { name: "", city: "", busy: false };
                return (
                  <div
                    key={org.id}
                    data-testid={`org-card-${org.id}`}
                    className="space-y-3 rounded-lg border border-[#363B42] bg-[#1C1F23] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="flex items-center gap-2 text-sm font-semibold text-[#F4F5F7]">
                          <Building2 className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                          {org.name}
                        </p>
                        <p className="mt-0.5 text-xs text-[#969DA6]">
                          {tPortal(`profiles.${org.orgType}`)} · {org.countryCode} · {org.myRole}
                        </p>
                      </div>
                      {org.verificationStatus === "verified" ? (
                        <Badge variant="ok">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          {tPortal("verifiedBadge")}
                        </Badge>
                      ) : (
                        <Badge variant="warning">
                          <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                          {tPortal("unverifiedWarning")}
                        </Badge>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-2 border-t border-[#363B42] pt-3 sm:grid-cols-3">
                      <Input
                        placeholder={tPortal("branchNameLabel")}
                        aria-label={tPortal("branchNameLabel")}
                        value={branchDraft.name}
                        onChange={(e) =>
                          setBranchInputs((prev) => ({
                            ...prev,
                            [org.id]: { ...branchDraft, name: e.target.value }
                          }))
                        }
                        data-testid="branch-name-input"
                      />
                      <Input
                        placeholder={tPortal("branchCityLabel")}
                        aria-label={tPortal("branchCityLabel")}
                        value={branchDraft.city}
                        onChange={(e) =>
                          setBranchInputs((prev) => ({
                            ...prev,
                            [org.id]: { ...branchDraft, city: e.target.value }
                          }))
                        }
                        data-testid="branch-city-input"
                      />
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={branchDraft.busy}
                        onClick={() => handleCreateBranch(org.id, org.countryCode)}
                        data-testid="add-branch-btn"
                      >
                        {tPortal("addBranchBtn")}
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Criar Organização */}
        <Card>
          <CardHeader>
            <CardTitle>{tPortal("createOrgTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateOrg} className="space-y-4">
              <Select
                label={tPortal("orgTypeLabel")}
                value={orgType}
                onChange={(e) => setOrgType(e.target.value as OrganizationType)}
                options={[
                  { value: "dealer", label: tPortal("profiles.dealer") },
                  { value: "workshop", label: tPortal("profiles.workshop") },
                  { value: "parts_supplier", label: tPortal("profiles.parts_supplier") },
                  { value: "insurance_broker", label: tPortal("profiles.insurance_broker") }
                ]}
                data-testid="create-org-type-select"
              />
              <Input
                label={tPortal("orgNameLabel")}
                required
                minLength={2}
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                data-testid="create-org-name-input"
              />
              <Select
                label="País"
                value={orgCountry}
                onChange={(e) => setOrgCountry(e.target.value as "BR" | "PY")}
                options={[
                  { value: "BR", label: "Brasil (BR)" },
                  { value: "PY", label: "Paraguay (PY)" }
                ]}
              />
              <Input
                label={tPortal("orgAddressLabel")}
                value={orgAddress}
                onChange={(e) => setOrgAddress(e.target.value)}
                data-testid="create-org-address-input"
              />
              <Button
                type="submit"
                variant="primary"
                loading={creatingOrg}
                data-testid="create-org-submit"
              >
                {tPortal("createOrgBtn")}
              </Button>
            </form>
          </CardContent>
        </Card>
      </section>

      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-4 text-xs text-[#969DA6]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
            Entitlements ativos/sandbox:{" "}
            {Array.from(new Set(initialData.entitlements.map((e) => e.moduleKey))).join(", ")}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/app/vehicles"
              data-testid="hub-vehicles-link"
              className="text-[#FF9140] hover:underline"
            >
              Meus Veículos Físicos (/app/vehicles)
            </Link>
            <Link href="/app/admin" className="text-[#FF9140] hover:underline">
              Console Admin (isolado)
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
