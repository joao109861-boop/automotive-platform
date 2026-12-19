"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Building2, Check, CheckCircle2, Pencil, Repeat, ShieldAlert, ShieldCheck, Trash2, UserCheck, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { CurrencyCode, OrganizationType, ProfileType, SupportedLocale } from "@automotive-platform/types";
import { PROFILE_TO_AREA_SLUG } from "@/lib/areas";
import { formatMinorCurrency, parseMajorToMinorCurrency } from "@/lib/format";
import { PasskeyManagerCard } from "@/components/portal/passkey-manager-card";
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

export interface VerificationsSummaryPayload {
  contact: {
    userId: string;
    phoneE164: string | null;
    city: string | null;
    countryCode: "BR" | "PY";
    emailConfirmedAt: string | null;
    phoneConfirmedAt: string | null;
    canonicalProfileCode: string;
  };
  verifications: Array<{
    id: string;
    channelOrKind: string;
    targetValue: string | null;
    status: string;
    sandboxCodePreview: string | null;
    reviewReason: string | null;
    expiresAt: string | null;
    verifiedAt: string | null;
    createdAt: string;
  }>;
  badges: Array<{
    id: string;
    subjectType: string;
    subjectId: string;
    badgeCode: string;
    status: string;
    grantedAt: string;
  }>;
  canSubmitFormalOffer: boolean;
  businessDocVerificationRemoved: boolean;
}

export interface PendingIdentityVerificationItem {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  targetValue: string | null;
  status: string;
  createdAt: string;
}

export interface TradeInItem {
  id: string;
  userId: string;
  vehicleId: string | null;
  title: string;
  makeModelSummary: string;
  modelYear: number;
  odometerKm: number | null;
  conditionNotes: string;
  estimatedValueMinor: number | null;
  currencyCode: CurrencyCode;
  photoUrls: string[];
  status: string;
  consumesPublicListingQuota: boolean;
  createdAt: string;
}

interface ProfileCardMeta {
  type: Exclude<ProfileType, "buyer" | "admin">;
  group: "seller" | "business";
  titlePt: string;
  descPt: string;
  titleEs: string;
  descEs: string;
}

const PROFILE_CARD_OPTIONS: readonly ProfileCardMeta[] = [
  {
    type: "private_seller",
    group: "seller",
    titlePt: "Vendedor Particular",
    descPt: "Pacote por anúncio com vigência a partir da publicação; endereço residencial oculto.",
    titleEs: "Vendedor Particular",
    descEs: "Paquete por anuncio con vigencia desde la publicación; dirección oculta."
  },
  {
    type: "independent_pro",
    group: "seller",
    titlePt: "Independente PRO",
    descPt: "Anúncios ilimitados na assinatura ativa (IA por créditos) e perfil profissional.",
    titleEs: "Independiente PRO",
    descEs: "Anuncios ilimitados en la suscripción activa (IA por créditos) y perfil profesional."
  },
  {
    type: "dealer",
    group: "seller",
    titlePt: "Loja Física / Concessionária",
    descPt: "Assinatura modular com showroom próprio, filiais e rede B2B de permutas.",
    titleEs: "Tienda Física / Concesionaria",
    descEs: "Suscripción modular con showroom propio, sucursales y red B2B de permutas."
  },
  {
    type: "workshop",
    group: "business",
    titlePt: "Oficina / Serviços",
    descPt: "Receba pedidos de manutenção, envie orçamentos e gerencie agendamentos.",
    titleEs: "Taller / Servicios",
    descEs: "Recibe solicitudes de mantenimiento, envía presupuestos y gestiona turnos."
  },
  {
    type: "parts_supplier",
    group: "business",
    titlePt: "Fornecedor de Peças",
    descPt: "Catálogo de peças automotivas, cotações de compradores e relatórios de vendas.",
    titleEs: "Proveedor de Repuestos",
    descEs: "Catálogo de repuestos automotrices, cotizaciones y reportes de ventas."
  },
  {
    type: "insurance_broker",
    group: "business",
    titlePt: "Corretora de Seguros",
    descPt: "Atendimento e cotações de seguro para compradores e frotas.",
    titleEs: "Corredora de Seguros",
    descEs: "Atención y cotizaciones de seguro para compradores y flotas."
  }
];

const ACTIVATABLE_PROFILES: readonly Exclude<ProfileType, "admin">[] = [
  "private_seller",
  "independent_pro",
  "dealer",
  "workshop",
  "parts_supplier",
  "insurance_broker"
];

export function AccountHub({
  initialData,
  initialVerifications = null,
  initialTradeIns = [],
  initialPendingAdminVerifications = []
}: {
  initialData: IdentityMePayload;
  initialVerifications?: VerificationsSummaryPayload | null;
  initialTradeIns?: readonly TradeInItem[];
  initialPendingAdminVerifications?: readonly PendingIdentityVerificationItem[];
}) {
  const tPortal = useTranslations("portal");
  const tCommon = useTranslations("common");
  const tCad = useTranslations("cadastros");
  const locale = useLocale() as SupportedLocale;
  const router = useRouter();

  const [busyProfileType, setBusyProfileType] = useState<string | null>(null);
  const [editingProfileType, setEditingProfileType] = useState<string | null>(null);
  const [editProfileDisplayName, setEditProfileDisplayName] = useState("");
  const [editProfileCountry, setEditProfileCountry] = useState<"BR" | "PY">("BR");
  const [editProfileRegion, setEditProfileRegion] = useState("");
  const isEs = locale === "es-PY";

  const [orgType, setOrgType] = useState<OrganizationType>("dealer");
  const [orgName, setOrgName] = useState("");
  const [orgCountry, setOrgCountry] = useState<"BR" | "PY">("BR");
  const [orgAddress, setOrgAddress] = useState("");
  const [creatingOrg, setCreatingOrg] = useState(false);

  const [branchInputs, setBranchInputs] = useState<
    Record<string, { name: string; city: string; busy: boolean }>
  >({});
  const [feedback, setFeedback] = useState<string | null>(null);

  // Marco 1 — Verificações, OTP sandbox, identidade pessoal e veículos para troca
  const [verifications, setVerifications] = useState<VerificationsSummaryPayload | null>(
    initialVerifications
  );
  const [pendingAdmin, setPendingAdmin] = useState<PendingIdentityVerificationItem[]>([
    ...initialPendingAdminVerifications
  ]);
  const [contactPhone, setContactPhone] = useState(
    initialVerifications?.contact.phoneE164 ?? ""
  );
  const [contactCity, setContactCity] = useState(initialVerifications?.contact.city ?? "");
  const [emailOtpId, setEmailOtpId] = useState<string | null>(null);
  const [emailOtpPreview, setEmailOtpPreview] = useState<string | null>(null);
  const [emailOtpCode, setEmailOtpCode] = useState("");
  const [phoneOtpId, setPhoneOtpId] = useState<string | null>(null);
  const [phoneOtpPreview, setPhoneOtpPreview] = useState<string | null>(null);
  const [phoneOtpCode, setPhoneOtpCode] = useState("");
  const [docKind, setDocKind] = useState("government_id_front");
  const [docMaskedNumber, setDocMaskedNumber] = useState("***.123.456-**");
  const [verifBusy, setVerifBusy] = useState<string | null>(null);

  const [tradeIns, setTradeIns] = useState<TradeInItem[]>([...initialTradeIns]);
  const [tiTitle, setTiTitle] = useState("");
  const [tiSummary, setTiSummary] = useState("");
  const [tiYear, setTiYear] = useState("2020");
  const [tiKm, setTiKm] = useState("55000");
  const [tiCondition, setTiCondition] = useState("Revisões em dia, único dono");
  const [tiEstimatedMajor, setTiEstimatedMajor] = useState("85000");
  const [tiCurrency, setTiCurrency] = useState<CurrencyCode>("BRL");
  const [tiBusy, setTiBusy] = useState(false);

  async function refreshVerifications() {
    const res = await fetch("/api/verifications/me", { cache: "no-store" });
    if (res.ok) {
      setVerifications((await res.json()) as VerificationsSummaryPayload);
    }
    if (initialData.profiles.some((p) => p.profileType === "admin")) {
      const pend = await fetch("/api/admin/verifications/pending", { cache: "no-store" });
      if (pend.ok) {
        setPendingAdmin((await pend.json()) as PendingIdentityVerificationItem[]);
      }
    }
  }

  async function handleSaveContact(event: FormEvent) {
    event.preventDefault();
    setVerifBusy("contact");
    try {
      const res = await fetch("/api/verifications/contact", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phoneE164: contactPhone.trim() || null,
          city: contactCity.trim() || null,
          countryCode: verifications?.contact.countryCode ?? "BR"
        })
      });
      if (res.ok) {
        await refreshVerifications();
        setFeedback("Contatos atualizados com sucesso.");
      }
    } finally {
      setVerifBusy(null);
    }
  }

  async function handleRequestOtp(channel: "email_otp" | "phone_otp") {
    setVerifBusy(`req-${channel}`);
    setFeedback(null);
    try {
      const res = await fetch("/api/verifications/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channel,
          targetValue: channel === "phone_otp" ? contactPhone.trim() || undefined : undefined
        })
      });
      const data = (await res.json().catch(() => null)) as {
        id?: string;
        sandboxCodePreview?: string | null;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !data?.id) {
        setFeedback(data?.detail?.message ?? "Não foi possível gerar código OTP.");
        return;
      }
      if (channel === "email_otp") {
        setEmailOtpId(data.id);
        setEmailOtpPreview(data.sandboxCodePreview ?? null);
        if (data.sandboxCodePreview) setEmailOtpCode(data.sandboxCodePreview);
      } else {
        setPhoneOtpId(data.id);
        setPhoneOtpPreview(data.sandboxCodePreview ?? null);
        if (data.sandboxCodePreview) setPhoneOtpCode(data.sandboxCodePreview);
      }
      await refreshVerifications();
    } finally {
      setVerifBusy(null);
    }
  }

  async function handleConfirmOtp(channel: "email_otp" | "phone_otp") {
    const verificationId = channel === "email_otp" ? emailOtpId : phoneOtpId;
    const code = channel === "email_otp" ? emailOtpCode : phoneOtpCode;
    if (!verificationId || !code.trim()) return;
    setVerifBusy(`conf-${channel}`);
    try {
      const res = await fetch("/api/verifications/otp/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verificationId, code: code.trim() })
      });
      if (!res.ok) {
        setFeedback("Código OTP inválido ou expirado.");
        return;
      }
      await refreshVerifications();
      setFeedback(
        channel === "email_otp" ? "Selo E-mail confirmado ativado!" : "Selo Telefone confirmado ativado!"
      );
    } finally {
      setVerifBusy(null);
    }
  }

  async function handleSubmitPersonalIdentity(event: FormEvent) {
    event.preventDefault();
    setVerifBusy("identity");
    try {
      const res = await fetch("/api/verifications/identity/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentKind: docKind,
          documentNumberMasked: docMaskedNumber.trim() || "***.000.000-**",
          storageKey: `private/identity/${Date.now()}.png`
        })
      });
      if (!res.ok) {
        setFeedback("Não foi possível enviar documento pessoal.");
        return;
      }
      await refreshVerifications();
      setFeedback("Identidade pessoal enviada para revisão (obrigatória apenas para proposta formal).");
    } finally {
      setVerifBusy(null);
    }
  }

  async function handleAdminReviewIdentity(
    verificationId: string,
    decision: "approved" | "rejected"
  ) {
    setVerifBusy(`adm-${verificationId}`);
    try {
      const res = await fetch(
        `/api/admin/verifications/${encodeURIComponent(verificationId)}/review`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            reason: decision === "approved" ? "Identidade pessoal conferida" : "Recusado"
          })
        }
      );
      if (res.ok) {
        await refreshVerifications();
        setFeedback(`Revisão administrativa registrada (${decision}).`);
      }
    } finally {
      setVerifBusy(null);
    }
  }

  async function handleCreateTradeIn(event: FormEvent) {
    event.preventDefault();
    if (!tiTitle.trim() || !tiSummary.trim()) return;
    setTiBusy(true);
    try {
      const estMinor = tiEstimatedMajor.trim()
        ? parseMajorToMinorCurrency(tiEstimatedMajor, tiCurrency)
        : null;
      const res = await fetch("/api/trade-ins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: tiTitle.trim(),
          makeModelSummary: tiSummary.trim(),
          modelYear: Number(tiYear),
          odometerKm: tiKm.trim() ? Number(tiKm) : null,
          conditionNotes: tiCondition.trim(),
          estimatedValueMinor: estMinor,
          currencyCode: tiCurrency
        })
      });
      if (res.ok) {
        const created = (await res.json()) as TradeInItem;
        setTradeIns((prev) => [created, ...prev]);
        setTiTitle("");
        setTiSummary("");
        setFeedback("Veículo para troca cadastrado (não consome quota de anúncio público).");
      }
    } finally {
      setTiBusy(false);
    }
  }

  async function handleDeleteTradeIn(tradeInId: string) {
    const res = await fetch(`/api/trade-ins/${encodeURIComponent(tradeInId)}`, {
      method: "DELETE"
    });
    if (res.ok) {
      setTradeIns((prev) => prev.filter((item) => item.id !== tradeInId));
    }
  }

  async function handleQuickActivateProfile(profileType: Exclude<ProfileType, "buyer" | "admin">) {
    setBusyProfileType(profileType);
    setFeedback(null);
    try {
      const res = await fetch("/api/identity/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileType,
          countryCode: "BR",
          preferredLocale: isEs ? "es-PY" : "pt-BR"
        })
      });
      if (!res.ok) {
        setFeedback("Não foi possível ativar o perfil.");
        return;
      }
      setFeedback("Perfil ativado e travado com sucesso. Use o ícone de lápis para editar.");
      router.refresh();
    } finally {
      setBusyProfileType(null);
    }
  }

  function handleStartEditProfile(profileType: Exclude<ProfileType, "buyer" | "admin">) {
    const existing = initialData.profiles.find((p) => p.profileType === profileType);
    if (!existing) return;
    setEditingProfileType(profileType);
    setEditProfileDisplayName(existing.displayName);
    setEditProfileCountry(existing.countryCode);
    setEditProfileRegion(existing.regionLabel ?? "");
    setFeedback(null);
  }

  function handleCancelEditProfile() {
    setEditingProfileType(null);
    setEditProfileDisplayName("");
    setEditProfileRegion("");
  }

  async function handleSaveEditedProfile(
    event: FormEvent,
    profileType: Exclude<ProfileType, "buyer" | "admin">
  ) {
    event.preventDefault();
    setBusyProfileType(profileType);
    setFeedback(null);
    try {
      const res = await fetch("/api/identity/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileType,
          displayName: editProfileDisplayName.trim() || undefined,
          countryCode: editProfileCountry,
          preferredLocale: isEs ? "es-PY" : "pt-BR",
          regionLabel: editProfileRegion.trim() || undefined
        })
      });
      if (!res.ok) {
        setFeedback("Não foi possível salvar as alterações do perfil.");
        return;
      }
      setEditingProfileType(null);
      setFeedback("Perfil atualizado e travado novamente.");
      router.refresh();
    } finally {
      setBusyProfileType(null);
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

      <PasskeyManagerCard />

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

        {/* Perfis de Vendedor & Negócios (Ativação em 1 clique + travado com edição via lápis) */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              Perfis de Vendedor &amp; Negócios
            </CardTitle>
            <CardDescription>
              Todo usuário já inicia como Comprador e Vendedor Particular. Ative novos papéis em 1
              clique; perfis ativos ficam travados e podem ser editados pelo ícone de lápis.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {(["seller", "business"] as const).map((groupKey) => {
              const groupItems = PROFILE_CARD_OPTIONS.filter((opt) => opt.group === groupKey);
              return (
                <div key={groupKey} className="space-y-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#969DA6]">
                    {groupKey === "seller" ? "Perfis de Vendedor" : "Outros Perfis Comerciais"}
                  </p>
                  <div className="grid grid-cols-1 gap-2.5">
                    {groupItems.map((opt) => {
                      const existing = initialData.profiles.find(
                        (p) => p.profileType === opt.type && p.status === "active"
                      );
                      const isEditing = editingProfileType === opt.type;

                      return (
                        <div
                          key={opt.type}
                          data-testid={`profile-card-${opt.type}`}
                          className={`rounded-lg border p-3 transition-colors ${
                            existing
                              ? "border-[#FF6B00]/60 bg-[#282C31]"
                              : "border-[#363B42] bg-[#1C1F23]"
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="text-xs font-semibold text-[#F4F5F7]">
                                {isEs ? opt.titleEs : opt.titlePt}
                              </p>
                              <p className="text-[11px] text-[#969DA6]">
                                {isEs ? opt.descEs : opt.descPt}
                              </p>
                              {existing && !isEditing ? (
                                <p className="pt-1 text-[11px] text-[#D1D5DB]">
                                  <span>{existing.displayName}</span>
                                  <span className="mx-1.5 text-[#525866]">·</span>
                                  <span>{existing.countryCode}</span>
                                  {existing.regionLabel ? (
                                    <>
                                      <span className="mx-1.5 text-[#525866]">·</span>
                                      <span>{existing.regionLabel}</span>
                                    </>
                                  ) : null}
                                </p>
                              ) : null}
                            </div>

                            {existing ? (
                              <div className="flex shrink-0 items-center gap-1.5">
                                <Badge variant="ok">Ativo</Badge>
                                {!isEditing ? (
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditProfile(opt.type)}
                                    aria-label={`Editar perfil ${isEs ? opt.titleEs : opt.titlePt}`}
                                    title="Editar dados do perfil"
                                    data-testid={`edit-profile-${opt.type}`}
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#363B42] bg-transparent text-[#969DA6] transition-colors hover:border-[#FF9140] hover:text-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
                                  >
                                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                  </button>
                                ) : null}
                              </div>
                            ) : (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                loading={busyProfileType === opt.type}
                                onClick={() => void handleQuickActivateProfile(opt.type)}
                                data-testid={`activate-profile-${opt.type}`}
                              >
                                Ativar
                              </Button>
                            )}
                          </div>

                          {existing && isEditing ? (
                            <form
                              onSubmit={(e) => void handleSaveEditedProfile(e, opt.type)}
                              className="mt-3 space-y-3 border-t border-[#363B42] pt-3"
                            >
                              <Input
                                label="Nome de exibição"
                                value={editProfileDisplayName}
                                onChange={(e) => setEditProfileDisplayName(e.target.value)}
                                data-testid={`edit-profile-name-${opt.type}`}
                              />
                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <Select
                                  label="País"
                                  value={editProfileCountry}
                                  onChange={(e) =>
                                    setEditProfileCountry(e.target.value as "BR" | "PY")
                                  }
                                  options={[
                                    { value: "BR", label: "Brasil (BR)" },
                                    { value: "PY", label: "Paraguay (PY)" }
                                  ]}
                                />
                                <Input
                                  label="Região (opcional)"
                                  value={editProfileRegion}
                                  onChange={(e) => setEditProfileRegion(e.target.value)}
                                  placeholder="Ex.: Grande Curitiba / Asunción"
                                />
                              </div>
                              <div className="flex flex-wrap items-center justify-end gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={handleCancelEditProfile}
                                  iconLeft={<X className="h-3.5 w-3.5" aria-hidden="true" />}
                                >
                                  Cancelar
                                </Button>
                                <Button
                                  type="submit"
                                  size="sm"
                                  variant="primary"
                                  loading={busyProfileType === opt.type}
                                  data-testid={`save-profile-${opt.type}`}
                                  iconLeft={<Check className="h-3.5 w-3.5" aria-hidden="true" />}
                                >
                                  Salvar
                                </Button>
                              </div>
                            </form>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </section>

      <PasskeyManagerCard />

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
                      <div className="flex flex-wrap items-center gap-2">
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
                        <Link
                          href={`/app/organization?orgId=${encodeURIComponent(org.id)}`}
                          data-testid={`open-org-console-${org.id}`}
                          className="inline-flex h-7 items-center rounded-md bg-[#FF6B00] px-2.5 text-[11px] font-semibold text-[#121416] hover:bg-[#FF9140]"
                        >
                          Gerenciar RBAC & Mapa
                        </Link>
                        {org.orgType === "dealer" ? (
                          <Link
                            href={`/app/team?orgId=${encodeURIComponent(org.id)}`}
                            data-testid={`open-team-console-${org.id}`}
                            className="inline-flex h-7 items-center rounded-md border border-[#FF6B00]/50 px-2.5 text-[11px] font-semibold text-[#FF9140] hover:bg-[#FF6B00]/10"
                          >
                            Equipe Comercial & WhatsApp
                          </Link>
                        ) : null}
                      </div>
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

      <PasskeyManagerCard />

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Verificações Pessoais, OTP Sandbox e Selos (sem verificação empresarial) */}
        <Card data-testid="account-verifications-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              {tCad("verificationsTitle")}
            </CardTitle>
            <CardDescription>
              E-mail, telefone e identidade pessoal (opcional para anunciar; obrigatória para
              proposta formal). Sem verificação documental empresarial.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-2" data-testid="account-badges-list">
              {(verifications?.badges ?? []).length === 0 ? (
                <Badge variant="default">Nenhum selo confirmado ainda</Badge>
              ) : (
                (verifications?.badges ?? []).map((b) => (
                  <Badge key={b.id} variant="ok" data-testid={`badge-${b.badgeCode}`}>
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    {b.badgeCode}
                  </Badge>
                ))
              )}
            </div>

            <form onSubmit={handleSaveContact} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Input
                label="Telefone / WhatsApp"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="+5541999990000"
                data-testid="verif-phone-input"
              />
              <Input
                label="Cidade"
                value={contactCity}
                onChange={(e) => setContactCity(e.target.value)}
                placeholder="Curitiba"
                data-testid="verif-city-input"
              />
              <div className="flex items-end">
                <Button
                  type="submit"
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  loading={verifBusy === "contact"}
                  data-testid="verif-save-contact-btn"
                >
                  Salvar contato
                </Button>
              </div>
            </form>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3">
                <p className="font-semibold text-[#F4F5F7]">Confirmar E-mail (OTP)</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={verifBusy === "req-email_otp"}
                  onClick={() => void handleRequestOtp("email_otp")}
                  data-testid="req-email-otp-btn"
                >
                  Enviar código (Sandbox)
                </Button>
                {emailOtpPreview ? (
                  <p data-testid="email-otp-preview" className="text-[11px] text-[#FF9140]">
                    Código sandbox: <strong>{emailOtpPreview}</strong>
                  </p>
                ) : null}
                {emailOtpId ? (
                  <div className="flex gap-1.5">
                    <Input
                      aria-label="Código e-mail"
                      value={emailOtpCode}
                      onChange={(e) => setEmailOtpCode(e.target.value)}
                      data-testid="email-otp-code-input"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      loading={verifBusy === "conf-email_otp"}
                      onClick={() => void handleConfirmOtp("email_otp")}
                      data-testid="confirm-email-otp-btn"
                    >
                      Confirmar
                    </Button>
                  </div>
                ) : null}
              </div>

              <div className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3">
                <p className="font-semibold text-[#F4F5F7]">Confirmar Telefone (OTP)</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={verifBusy === "req-phone_otp"}
                  onClick={() => void handleRequestOtp("phone_otp")}
                  data-testid="req-phone-otp-btn"
                >
                  Enviar SMS (Sandbox)
                </Button>
                {phoneOtpPreview ? (
                  <p data-testid="phone-otp-preview" className="text-[11px] text-[#FF9140]">
                    Código sandbox: <strong>{phoneOtpPreview}</strong>
                  </p>
                ) : null}
                {phoneOtpId ? (
                  <div className="flex gap-1.5">
                    <Input
                      aria-label="Código telefone"
                      value={phoneOtpCode}
                      onChange={(e) => setPhoneOtpCode(e.target.value)}
                      data-testid="phone-otp-code-input"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      loading={verifBusy === "conf-phone_otp"}
                      onClick={() => void handleConfirmOtp("phone_otp")}
                      data-testid="confirm-phone-otp-btn"
                    >
                      Confirmar
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>

            <form
              onSubmit={handleSubmitPersonalIdentity}
              className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
            >
              <p className="font-semibold text-[#F4F5F7]">
                Identidade Pessoal (Obrigatória p/ Proposta Formal)
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Select
                  label="Documento pessoal"
                  value={docKind}
                  onChange={(e) => setDocKind(e.target.value)}
                  options={[
                    { value: "government_id_front", label: "RG / CNH / Cédula (frente)" },
                    { value: "government_id_back", label: "RG / CNH / Cédula (verso)" },
                    { value: "selfie_with_id", label: "Selfie com documento" }
                  ]}
                />
                <Input
                  label="Número mascarado"
                  value={docMaskedNumber}
                  onChange={(e) => setDocMaskedNumber(e.target.value)}
                  data-testid="identity-doc-number-input"
                />
                <div className="flex items-end">
                  <Button
                    type="submit"
                    size="sm"
                    variant="primary"
                    className="w-full"
                    loading={verifBusy === "identity"}
                    data-testid="identity-submit-btn"
                  >
                    Enviar p/ revisão
                  </Button>
                </div>
              </div>
            </form>

            {pendingAdmin.length > 0 ? (
              <div className="space-y-2 rounded-lg border border-[#FF6B00]/40 bg-[#1C1F23] p-3">
                <p className="font-semibold text-[#FF9140]">
                  Fila Admin — Revisão de Identidade Pessoal ({pendingAdmin.length})
                </p>
                {pendingAdmin.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#363B42] p-2"
                  >
                    <span>
                      {item.userName} ({item.userEmail}) · {item.targetValue}
                    </span>
                    <div className="flex gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        loading={verifBusy === `adm-${item.id}`}
                        onClick={() => void handleAdminReviewIdentity(item.id, "approved")}
                        data-testid={`admin-approve-id-${item.id}`}
                      >
                        Aprovar
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        loading={verifBusy === `adm-${item.id}`}
                        onClick={() => void handleAdminReviewIdentity(item.id, "rejected")}
                      >
                        Recusar
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </CardContent>
        </Card>

        {/* Veículos para Troca — separado da quota de anúncio público */}
        <Card data-testid="account-tradeins-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Repeat className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              {tCad("tradeInsTitle")}
            </CardTitle>
            <CardDescription>
              Cadastre veículos para oferecer em troca sem consumir sua quota de anúncio público.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <form onSubmit={handleCreateTradeIn} className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Input
                  label="Título do veículo de troca"
                  value={tiTitle}
                  onChange={(e) => setTiTitle(e.target.value)}
                  placeholder="Honda Fit EXL 2020"
                  required
                  data-testid="tradein-title-input"
                />
                <Input
                  label="Marca / Modelo / Versão"
                  value={tiSummary}
                  onChange={(e) => setTiSummary(e.target.value)}
                  placeholder="Honda Fit EXL 1.5 CVT"
                  required
                  data-testid="tradein-summary-input"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Input
                  label="Ano"
                  type="number"
                  value={tiYear}
                  onChange={(e) => setTiYear(e.target.value)}
                  required
                />
                <Input
                  label="Km"
                  type="number"
                  value={tiKm}
                  onChange={(e) => setTiKm(e.target.value)}
                />
                <Input
                  label="Valor estimado"
                  value={tiEstimatedMajor}
                  onChange={(e) => setTiEstimatedMajor(e.target.value)}
                />
                <Select
                  label="Moeda"
                  value={tiCurrency}
                  onChange={(e) => setTiCurrency(e.target.value as CurrencyCode)}
                  options={[
                    { value: "BRL", label: "BRL" },
                    { value: "PYG", label: "PYG" },
                    { value: "USD", label: "USD" }
                  ]}
                />
              </div>
              <Input
                label="Condição geral"
                value={tiCondition}
                onChange={(e) => setTiCondition(e.target.value)}
                required
              />
              <Button
                type="submit"
                size="sm"
                variant="primary"
                loading={tiBusy}
                data-testid="tradein-submit-btn"
              >
                Salvar veículo de troca (sem quota pública)
              </Button>
            </form>

            <div className="space-y-2 border-t border-[#363B42] pt-3">
              {tradeIns.length === 0 ? (
                <p className="text-[#969DA6]">Nenhum veículo para troca cadastrado ainda.</p>
              ) : (
                tradeIns.map((ti) => (
                  <div
                    key={ti.id}
                    data-testid={`tradein-item-${ti.id}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-2.5"
                  >
                    <div>
                      <p className="font-semibold text-[#F4F5F7]">
                        {ti.title} ({ti.modelYear})
                      </p>
                      <p className="text-[11px] text-[#969DA6]">
                        {ti.makeModelSummary}
                        {ti.estimatedValueMinor
                          ? ` · Est. ${formatMinorCurrency(ti.estimatedValueMinor, ti.currencyCode, locale)}`
                          : ""}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleDeleteTradeIn(ti.id)}
                      aria-label="Remover veículo de troca"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                    </Button>
                  </div>
                ))
              )}
            </div>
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
              href="/app/organization"
              data-testid="hub-org-console-link"
              className="text-[#FF9140] hover:underline"
            >
              Hierarquia, RBAC & Filiais (/app/organization)
            </Link>
            <Link
              href="/app/inventory"
              data-testid="hub-inventory-link"
              className="text-[#FF9140] hover:underline"
            >
              Estoque & Aging (/app/inventory)
            </Link>
            <Link
              href="/app/crm"
              data-testid="hub-crm-link"
              className="text-[#FF9140] hover:underline"
            >
              CRM WhatsApp (/app/crm)
            </Link>
            <Link
              href="/app/intelligence"
              data-testid="hub-intelligence-link"
              className="text-[#FF9140] hover:underline"
            >
              Inteligência IPD (/app/intelligence)
            </Link>
            <Link
              href="/app/radar"
              data-testid="hub-radar-link"
              className="text-[#FF9140] hover:underline"
            >
              Radar IA (/app/radar)
            </Link>
            <Link
              href="/app/b2b"
              data-testid="hub-b2b-link"
              className="text-[#FF9140] hover:underline"
            >
              Rede B2B (/app/b2b)
            </Link>
            <Link href="/plans" className="text-[#FF9140] hover:underline">
              Planos & Funcionalidades (/plans)
            </Link>
            <Link
              href="/app/vehicles"
              data-testid="hub-vehicles-link"
              className="text-[#FF9140] hover:underline"
            >
              Meus Veículos Físicos (/app/vehicles)
            </Link>
            {initialData.profiles.some((p) => p.profileType === "admin" && p.status === "active") ? (
              <Link
                href="/app/admin-console"
                data-testid="hub-admin-console-link"
                className="text-[#FF9140] hover:underline"
              >
                Console Marco 2 Admin (/app/admin-console)
              </Link>
            ) : null}
            <Link href="/app/admin" className="text-[#FF9140] hover:underline">
              Console Admin (isolado)
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
