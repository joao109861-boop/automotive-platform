"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import {
  AlertTriangle,
  Camera,
  Car,
  CheckCircle2,
  ClipboardCheck,
  CloudCheck,
  Loader2,
  RefreshCw,
  Save,
  ScanSearch
} from "lucide-react";
import { useCallback, useMemo, useRef, useState, type FormEvent } from "react";
import type { ProfileType, SupportedLocale } from "@automotive-platform/types";
import type {
  AutoStudioCaptureStep,
  AutoStudioCreditAccount,
  AutoStudioDraftDetail,
  AutoStudioDraftSummary,
  AutoStudioListingPackage,
  AutoStudioTemplate
} from "@/components/autostudio/autostudio-workspace";
import type { CatalogConfigurationSummary } from "@/components/catalog/catalog-explorer";
import type {
  CommercialCatalogPayload,
  CommercialSummaryPayload
} from "@/components/commercial/commercial-hub";
import type { MarketplaceListingSummary } from "@/components/marketplace/marketplace-explorer";
import type { IdentityMePayload } from "@/components/portal/account-hub";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import { ListingSharePanel } from "@/components/qr-sellers/listing-share-panel";
import type { StoreBranchSettingsItem, StoreSellerItem } from "@/components/qr-sellers/types";
import { DraftResumeBar } from "@/components/sell/draft-resume-bar";
import { ListingPreviewModal } from "@/components/sell/listing-preview-modal";
import { Step1BasicData, type Step1BasicDataValues } from "@/components/sell/step-1-basic-data";
import { Step2PhotosStudio } from "@/components/sell/step-2-photos-studio";
import {
  Step3Qualification,
  type Step3QualificationValues
} from "@/components/sell/step-3-qualification";
import {
  Step4Identification,
  type IdentityResolutionMismatch
} from "@/components/sell/step-4-identification";
import {
  PUBLICATION_TERMS_VERSION,
  Step5ReviewPublish
} from "@/components/sell/step-5-review-publish";
import { useDraftAutosave } from "@/components/sell/use-draft-autosave";
import {
  formatMileageKm,
  formatMinorToMajorInput,
  parseMajorToMinorCurrency
} from "@/lib/format";
import type { TireConditionCode } from "@/lib/damage-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export interface MyListingsPayload {
  items: MarketplaceListingSummary[];
  activePrivateCount: number;
  freePrivateQuotaRemaining: number;
}

export interface SellWizardSellerMeta {
  identityVerified: boolean;
  dealerName: string | null;
  dealerLogoUrl: string | null;
  dealerVerificationStatus: string | null;
  dealerAnyBranchVerified: boolean;
  verifiedBranchIds: string[];
}

type SellerProfileChoice = "private_seller" | "independent_pro" | "dealer";
type WizardStep = 1 | 2 | 3 | 4 | 5;

function resolveEffectiveSellerProfile(
  profiles: IdentityMePayload["profiles"]
): SellerProfileChoice | null {
  const activeTypes = new Set(
    profiles.filter((p) => p.status === "active").map((p) => p.profileType as ProfileType)
  );
  if (activeTypes.has("dealer")) return "dealer";
  if (activeTypes.has("independent_pro")) return "independent_pro";
  if (activeTypes.has("private_seller")) return "private_seller";
  return null;
}

function makeDefaultStep1(): Step1BasicDataValues {
  const currentYear = String(new Date().getFullYear());
  return {
    configurationId: "",
    manufactureYear: currentYear,
    modelYear: currentYear,
    originMarketCode: "BR",
    saleCountryCode: "BR",
    city: "",
    regionLabel: "",
    steeringPosition: "LHD",
    steeringConversionStatus: "original",
    odometerValue: "",
    odometerUnit: "km",
    exteriorColor: "",
    interiorColor: "",
    currencyCode: "BRL",
    majorPrice: "",
    title: ""
  };
}

function makeDefaultStep3(): Step3QualificationValues {
  return {
    frontTiresCondition: "",
    rearTiresCondition: "",
    noDamagesDeclared: false,
    description: "",
    acceptsExchange: false,
    exchangeNotes: "",
    maintenanceNotes: "",
    hasServiceRecords: false,
    branchId: "",
    responsibleSellerId: "",
    backupSellerId: "",
    stockCode: ""
  };
}

interface SellWizardProps {
  initialIdentity: IdentityMePayload;
  initialVehicles: PhysicalVehicleItem[];
  configurations: CatalogConfigurationSummary[];
  initialDrafts: AutoStudioDraftSummary[];
  initialDetail: AutoStudioDraftDetail | null;
  initialCredits: AutoStudioCreditAccount | null;
  templates: AutoStudioTemplate[];
  captureSteps: AutoStudioCaptureStep[];
  packages: AutoStudioListingPackage[];
  catalog: CommercialCatalogPayload;
  initialCommercialSummary: CommercialSummaryPayload;
  initialMyListings: MyListingsPayload;
  initialStoreSellers?: StoreSellerItem[];
  initialStoreBranches?: StoreBranchSettingsItem[];
  initialSellerMeta?: SellWizardSellerMeta;
}

export function SellWizard({
  initialIdentity,
  initialVehicles,
  configurations,
  initialDrafts,
  templates,
  captureSteps,
  packages,
  initialStoreSellers = [],
  initialStoreBranches = [],
  initialSellerMeta
}: SellWizardProps) {
  const router = useRouter();
  const locale = useLocale() as SupportedLocale;
  const isEs = locale === "es-PY";

  const effectiveSeller = resolveEffectiveSellerProfile(initialIdentity.profiles);
  const dealerOrg =
    initialIdentity.organizations.find((o) => o.orgType === "dealer") ?? null;
  const dealerOrgId = dealerOrg?.id ?? null;

  // Entrada direta no Passo 1 de novo anúncio (Decisão A2 / UX sem burocracia).
  // Rascunhos existentes aparecem discretamente na faixa DraftResumeBar acima.
  const [currentStep, setCurrentStep] = useState<WizardStep>(1);
  const [drafts, setDrafts] = useState<AutoStudioDraftSummary[]>(initialDrafts);
  const [activeDetail, setActiveDetail] = useState<AutoStudioDraftDetail | null>(null);
  const [step1, setStep1] = useState<Step1BasicDataValues>(makeDefaultStep1);
  const [step3, setStep3] = useState<Step3QualificationValues>(makeDefaultStep3);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    templates[0]?.id ?? "tpl-neutral-studio"
  );

  const [selectedPackageCode, setSelectedPackageCode] = useState<string>(
    packages.find((p) =>
      effectiveSeller === "dealer"
        ? p.sellerScope === "dealer"
        : effectiveSeller === "independent_pro"
          ? p.sellerScope === "independent_pro"
          : p.sellerScope === "private_seller"
    )?.code ??
      packages[0]?.code ??
      "sandbox_private_30d"
  );
  const [reportSponsorshipEnabled, setReportSponsorshipEnabled] = useState(false);
  const [reportSponsorshipMaxReports, setReportSponsorshipMaxReports] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [publishedListingId, setPublishedListingId] = useState<string | null>(null);
  const draftIdempotencyKeyRef = useRef<string>(`draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  const activeDraft = activeDetail?.draft ?? null;

  const {
    autosaveState,
    lastSavedAt,
    autosaveError,
    scheduleSave,
    flush,
    retryNow,
    setSyncedRevision
  } = useDraftAutosave({
    draftId: activeDraft?.id ?? null,
    initialRevision: activeDraft?.revision ?? 1,
    onSynced: (updated) => {
      setActiveDetail((prev) => (prev ? { ...prev, draft: updated } : prev));
      setDrafts((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    }
  });

  const buildWizardPayload = useCallback(
    (s1: Step1BasicDataValues, s3: Step3QualificationValues) => ({
      city: s1.city,
      regionLabel: s1.regionLabel,
      odometerRaw: s1.odometerValue,
      odometerUnit: s1.odometerUnit,
      interiorColor: s1.interiorColor,
      exteriorColor: s1.exteriorColor,
      description: s3.description,
      acceptsExchange: s3.acceptsExchange,
      exchangeNotes: s3.exchangeNotes,
      maintenanceNotes: s3.maintenanceNotes,
      hasServiceRecords: s3.hasServiceRecords,
      branchId: s3.branchId,
      responsibleSellerId: s3.responsibleSellerId,
      backupSellerId: s3.backupSellerId,
      stockCode: s3.stockCode,
      reportSponsorshipEnabled,
      reportSponsorshipMaxReports
    }),
    [reportSponsorshipEnabled, reportSponsorshipMaxReports]
  );

  const hydrateFromDetail = useCallback((detail: AutoStudioDraftDetail) => {
    setActiveDetail(detail);
    const d = detail.draft;
    const vs = d.vehicleSummary;
    const wp = (d.wizardPayload ?? {}) as Record<string, unknown>;
    const cur = d.currencyCode;

    setStep1({
      configurationId: vs?.configurationId ?? "",
      manufactureYear: String(vs?.manufactureYear ?? new Date().getFullYear()),
      modelYear: String(vs?.modelYear ?? new Date().getFullYear()),
      originMarketCode:
        vs?.originMarketCode === "PY" || vs?.originMarketCode === "JP"
          ? vs.originMarketCode
          : "BR",
      saleCountryCode: vs?.saleCountryCode === "PY" ? "PY" : "BR",
      city: typeof wp.city === "string" ? wp.city : "",
      regionLabel: typeof wp.regionLabel === "string" ? wp.regionLabel : "",
      steeringPosition: vs?.steeringPosition === "RHD" ? "RHD" : "LHD",
      steeringConversionStatus:
        vs?.steeringConversionStatus === "converted_documented" ||
        vs?.steeringConversionStatus === "converted_unverified"
          ? vs.steeringConversionStatus
          : "original",
      odometerValue:
        typeof wp.odometerRaw === "string" && wp.odometerRaw
          ? wp.odometerRaw
          : vs?.currentOdometerKm !== null && vs?.currentOdometerKm !== undefined
            ? String(vs.currentOdometerKm)
            : "",
      odometerUnit: vs?.odometerUnit === "mi" ? "mi" : "km",
      exteriorColor:
        typeof wp.exteriorColor === "string" ? wp.exteriorColor : vs?.exteriorColor ?? "",
      interiorColor:
        typeof wp.interiorColor === "string" ? wp.interiorColor : vs?.interiorColor ?? "",
      currencyCode: cur,
      majorPrice:
        d.askingPriceMinor && d.askingPriceMinor > 0
          ? formatMinorToMajorInput(d.askingPriceMinor, cur)
          : "",
      title: d.title
    });

    setStep3({
      frontTiresCondition: (d.frontTiresCondition as TireConditionCode | null) ?? "",
      rearTiresCondition: (d.rearTiresCondition as TireConditionCode | null) ?? "",
      noDamagesDeclared: Boolean(d.noDamagesDeclared),
      description: typeof wp.description === "string" ? wp.description : "",
      acceptsExchange: Boolean(wp.acceptsExchange),
      exchangeNotes: typeof wp.exchangeNotes === "string" ? wp.exchangeNotes : "",
      maintenanceNotes: typeof wp.maintenanceNotes === "string" ? wp.maintenanceNotes : "",
      hasServiceRecords: Boolean(wp.hasServiceRecords),
      branchId: typeof wp.branchId === "string" ? wp.branchId : "",
      responsibleSellerId:
        typeof wp.responsibleSellerId === "string" ? wp.responsibleSellerId : "",
      backupSellerId: typeof wp.backupSellerId === "string" ? wp.backupSellerId : "",
      stockCode: typeof wp.stockCode === "string" ? wp.stockCode : ""
    });

    if (typeof wp.reportSponsorshipEnabled === "boolean") {
      setReportSponsorshipEnabled(wp.reportSponsorshipEnabled);
    }
    if (typeof wp.reportSponsorshipMaxReports === "string") {
      setReportSponsorshipMaxReports(wp.reportSponsorshipMaxReports);
    }
    if (d.selectedTemplateId) {
      setSelectedTemplateId(d.selectedTemplateId);
    }
    setSyncedRevision(d.revision ?? 1);
    const stepNum = Math.min(5, Math.max(1, d.wizardStep ?? 1)) as WizardStep;
    setCurrentStep(stepNum);
  }, [setSyncedRevision]);

  const refreshDraftsList = useCallback(async () => {
    const res = await fetch("/api/autostudio/drafts", { cache: "no-store" });
    if (res.ok) {
      setDrafts((await res.json()) as AutoStudioDraftSummary[]);
    }
  }, []);

  const loadDraftDetail = useCallback(
    async (draftId: string): Promise<AutoStudioDraftDetail | null> => {
      const res = await fetch(`/api/autostudio/drafts/${encodeURIComponent(draftId)}`, {
        cache: "no-store"
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as {
          detail?: { message?: string; code?: string; correlationId?: string } | string;
          error?: string;
        } | null;
        const msg =
          typeof errBody?.detail === "string"
            ? errBody.detail
            : errBody?.detail?.message ??
              errBody?.error ??
              `Não foi possível carregar o rascunho (HTTP ${res.status}).`;
        const corr =
          typeof errBody?.detail === "object" && errBody?.detail?.correlationId
            ? ` [Ref: ${errBody.detail.correlationId}]`
            : "";
        setErrorMessage(`${msg}${corr}`);
        return null;
      }
      const detail = (await res.json()) as AutoStudioDraftDetail;
      hydrateFromDetail(detail);
      await refreshDraftsList();
      return detail;
    },
    [hydrateFromDetail, refreshDraftsList]
  );

  const refreshDraftDetailOnly = useCallback(
    async (draftId: string): Promise<AutoStudioDraftDetail | null> => {
      const res = await fetch(`/api/autostudio/drafts/${encodeURIComponent(draftId)}`, {
        cache: "no-store"
      });
      if (!res.ok) return null;
      const detail = (await res.json()) as AutoStudioDraftDetail;
      setActiveDetail(detail);
      setSyncedRevision(detail.draft.revision ?? 1);
      await refreshDraftsList();
      return detail;
    },
    [refreshDraftsList, setSyncedRevision]
  );

  function handleStep1Change(patch: Partial<Step1BasicDataValues>) {
    setStep1((prev) => {
      const next = { ...prev, ...patch };
      if (activeDraft) {
        const askingMinor = next.majorPrice.trim()
          ? parseMajorToMinorCurrency(next.majorPrice, next.currencyCode)
          : null;
        const parsedOdo = next.odometerValue.trim() ? Number(next.odometerValue) : null;
        scheduleSave({
          title: next.title.trim().length >= 3 ? next.title.trim() : undefined,
          askingPriceMinor: askingMinor,
          currencyCode: next.currencyCode,
          configurationId: next.configurationId || null,
          manufactureYear: Number(next.manufactureYear) || undefined,
          modelYear: Number(next.modelYear) || undefined,
          originMarketCode: next.originMarketCode,
          saleCountryCode: next.saleCountryCode,
          steeringPosition: next.steeringPosition,
          steeringConversionStatus: next.steeringConversionStatus,
          exteriorColor: next.exteriorColor || null,
          interiorColor: next.interiorColor || null,
          currentOdometerKm:
            parsedOdo !== null && Number.isInteger(parsedOdo) && parsedOdo >= 0
              ? parsedOdo
              : undefined,
          odometerUnit: next.odometerUnit,
          wizardPayload: buildWizardPayload(next, step3)
        });
      }
      return next;
    });
  }

  function handleStep3Change(patch: Partial<Step3QualificationValues>) {
    setStep3((prev) => {
      const next = { ...prev, ...patch };
      if (activeDraft) {
        scheduleSave({
          frontTiresCondition: next.frontTiresCondition || null,
          rearTiresCondition: next.rearTiresCondition || null,
          noDamagesDeclared: next.noDamagesDeclared,
          wizardPayload: buildWizardPayload(step1, next)
        });
      }
      return next;
    });
  }

  async function handleStep1Submit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);

    const parsedOdo = Number(step1.odometerValue.trim());
    if (
      !step1.odometerValue.trim() ||
      !Number.isInteger(parsedOdo) ||
      parsedOdo < 0 ||
      parsedOdo > 2_000_000
    ) {
      setErrorMessage(
        isEs
          ? "Ingresa un kilometraje válido (entero entre 0 y 2.000.000)."
          : "Informe uma quilometragem válida (inteiro entre 0 e 2.000.000)."
      );
      return;
    }

    const titleClean =
      step1.title.trim().length >= 3
        ? step1.title.trim()
        : `Veículo ${step1.manufactureYear}/${step1.modelYear}`;
    const askingMinor = step1.majorPrice.trim()
      ? parseMajorToMinorCurrency(step1.majorPrice, step1.currencyCode)
      : null;

    setBusyAction("step1-save");
    try {
      if (activeDraft && activeDraft.status !== "published") {
        await flush();
        const patchRes = await fetch(
          `/api/autostudio/drafts/${encodeURIComponent(activeDraft.id)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: titleClean,
              askingPriceMinor: askingMinor,
              currencyCode: step1.currencyCode,
              selectedTemplateId,
              wizardStep: 2,
              configurationId: step1.configurationId || null,
              manufactureYear: Number(step1.manufactureYear),
              modelYear: Number(step1.modelYear),
              originMarketCode: step1.originMarketCode,
              saleCountryCode: step1.saleCountryCode,
              steeringPosition: step1.steeringPosition,
              steeringConversionStatus: step1.steeringConversionStatus,
              exteriorColor: step1.exteriorColor || null,
              interiorColor: step1.interiorColor || null,
              currentOdometerKm: parsedOdo,
              odometerUnit: step1.odometerUnit,
              wizardPayload: buildWizardPayload(step1, step3)
            })
          }
        );
        if (!patchRes.ok) {
          const err = (await patchRes.json().catch(() => null)) as {
            detail?: { message?: string };
          } | null;
          setErrorMessage(err?.detail?.message ?? "Erro ao atualizar rascunho.");
          return;
        }
        await loadDraftDetail(activeDraft.id);
        setCurrentStep(2);
        return;
      }

      // Cria rascunho SEM vehicleId — backend cria veículo provisório oculto (A2)
      const createRes = await fetch("/api/autostudio/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: effectiveSeller === "dealer" ? dealerOrgId : null,
          title: titleClean,
          askingPriceMinor: askingMinor,
          currencyCode: step1.currencyCode,
          selectedTemplateId,
          idempotencyKey: draftIdempotencyKeyRef.current,
          wizardStep: 2,
          configurationId: step1.configurationId || null,
          manufactureYear: Number(step1.manufactureYear),
          modelYear: Number(step1.modelYear),
          originMarketCode: step1.originMarketCode,
          saleCountryCode: step1.saleCountryCode,
          steeringPosition: step1.steeringPosition,
          steeringConversionStatus: step1.steeringConversionStatus,
          exteriorColor: step1.exteriorColor || null,
          interiorColor: step1.interiorColor || null,
          currentOdometerKm: parsedOdo,
          odometerUnit: step1.odometerUnit,
          wizardPayload: buildWizardPayload(step1, step3)
        })
      });
      const created = (await createRes.json().catch(() => null)) as
        | (AutoStudioDraftSummary & { detail?: { message?: string } | string })
        | null;
      if (!createRes.ok || !created?.id) {
        const msg =
          typeof created?.detail === "string"
            ? created.detail
            : created?.detail?.message ??
              `Não foi possível salvar o rascunho (HTTP ${createRes.status}).`;
        setErrorMessage(msg);
        return;
      }
      const loaded = await loadDraftDetail(created.id);
      if (loaded) {
        setCurrentStep(2);
        setStatusMessage(
          isEs
            ? "Borrador guardado automáticamente. Ahora sube las fotos del vehículo."
            : "Rascunho salvo automaticamente! Envie agora as fotos do veículo."
        );
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleImportFromGarage(vehicle: PhysicalVehicleItem) {
    setErrorMessage(null);
    setBusyAction("import-garage");
    try {
      const title =
        vehicle.configurationSummary ??
        `Veículo ${vehicle.manufactureYear}/${vehicle.modelYear}`;
      const res = await fetch("/api/autostudio/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId: vehicle.id,
          title,
          currencyCode: vehicle.saleCountryCode === "PY" ? "PYG" : "BRL",
          selectedTemplateId,
          wizardStep: 1
        })
      });
      const created = (await res.json().catch(() => null)) as {
        id?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !created?.id) {
        setErrorMessage(created?.detail?.message ?? "Não foi possível importar da Garagem.");
        return;
      }
      await loadDraftDetail(created.id);
      setStatusMessage(
        isEs
          ? "Nuevo borrador creado con los datos de tu Garaje."
          : "Novo rascunho criado com os dados da sua Garagem."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDeleteDraft(draftId: string) {
    setErrorMessage(null);
    const res = await fetch(`/api/autostudio/drafts/${encodeURIComponent(draftId)}`, {
      method: "DELETE"
    });
    if (!res.ok) {
      setErrorMessage("Não foi possível descartar este rascunho.");
      return;
    }
    if (activeDraft?.id === draftId) {
      handleStartNew();
    }
    await refreshDraftsList();
  }

  function handleStartNew() {
    setActiveDetail(null);
    setPublishedListingId(null);
    setStep1(makeDefaultStep1());
    setStep3(makeDefaultStep3());
    setReportSponsorshipEnabled(false);
    setReportSponsorshipMaxReports("");
    setTermsAccepted(false);
    setCurrentStep(1);
    setErrorMessage(null);
    setStatusMessage(null);
    draftIdempotencyKeyRef.current = `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  async function goToStep(target: WizardStep) {
    if (target > 1 && !activeDraft) {
      setErrorMessage(
        isEs
          ? "Completa los datos básicos para continuar."
          : "Salve os dados básicos na Etapa 1 para avançar."
      );
      return;
    }
    if (activeDraft) {
      await flush();
      scheduleSave({ wizardStep: target }, 200);
    }
    setCurrentStep(target);
  }

  async function handleSaveAndExit() {
    if (activeDraft) {
      await flush();
    }
    router.push("/app");
  }

  async function handleConfirmPublish() {
    if (!activeDetail) return;
    if (!termsAccepted) {
      setErrorMessage(
        isEs
          ? "Debes aceptar los Términos de Publicación."
          : "É obrigatório aceitar os Termos de Publicação."
      );
      return;
    }
    const priceMinor = step1.majorPrice.trim()
      ? parseMajorToMinorCurrency(step1.majorPrice, step1.currencyCode)
      : null;
    if (!priceMinor || priceMinor <= 0) {
      setErrorMessage("Informe um preço válido maior que zero.");
      return;
    }

    setBusyAction("publish");
    setErrorMessage(null);
    try {
      const maxCap = reportSponsorshipMaxReports.trim()
        ? Number(reportSponsorshipMaxReports.trim())
        : null;
      const res = await fetch("/api/marketplace/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: activeDetail.draft.id,
          packageCode: selectedPackageCode,
          idempotencyKey: `pub-${activeDetail.draft.id}`,
          amountMinor: priceMinor,
          currencyCode: step1.currencyCode,
          countryCode: step1.saleCountryCode,
          regionLabel: step1.regionLabel.trim() || "Centro",
          city: step1.city.trim() || (step1.saleCountryCode === "PY" ? "Asunción" : "Curitiba"),
          description:
            step3.description.trim().length >= 10
              ? step3.description.trim()
              : `${step1.title.trim()} — anúncio publicado na AutoPlatform.`,
          acceptsExchange: step3.acceptsExchange,
          exchangeNotes: step3.exchangeNotes.trim() || null,
          hasServiceRecords: step3.hasServiceRecords,
          noDamagesDeclared: step3.noDamagesDeclared,
          frontTiresCondition: step3.frontTiresCondition || null,
          rearTiresCondition: step3.rearTiresCondition || null,
          branchId: step3.branchId || null,
          responsibleSellerId: step3.responsibleSellerId || null,
          backupSellerId: step3.backupSellerId || null,
          stockCode: step3.stockCode.trim() || null,
          termsAccepted: true,
          termsVersion: PUBLICATION_TERMS_VERSION,
          reportSponsorshipEnabled,
          reportSponsorshipMaxReports:
            reportSponsorshipEnabled && maxCap && Number.isInteger(maxCap) && maxCap > 0
              ? maxCap
              : null
        })
      });
      const body = (await res.json().catch(() => null)) as {
        summary?: { id?: string };
        detail?: { message?: string };
      } | null;
      if (!res.ok || !body?.summary?.id) {
        setErrorMessage(body?.detail?.message ?? "Não foi possível publicar o anúncio.");
        return;
      }
      setPreviewOpen(false);
      setPublishedListingId(body.summary.id);
      await loadDraftDetail(activeDetail.draft.id);
      setStatusMessage(
        isEs ? "¡Anuncio publicado con éxito!" : "Anúncio publicado com sucesso!"
      );
    } finally {
      setBusyAction(null);
    }
  }

  const approvedPreviewVersions = useMemo(() => {
    if (!activeDetail) return [];
    const orderByCode = new Map<string, number>();
    for (const step of captureSteps) {
      orderByCode.set(step.code, step.sortOrder);
    }
    const orderedAssets = [...activeDetail.assets].sort((a, b) => {
      const aDmg = a.captureStepCode === "damages" ? 1 : 0;
      const bDmg = b.captureStepCode === "damages" ? 1 : 0;
      if (aDmg !== bDmg) return aDmg - bDmg;
      const aOrder = orderByCode.get(a.captureStepCode) ?? 999;
      const bOrder = orderByCode.get(b.captureStepCode) ?? 999;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return a.createdAt.localeCompare(b.createdAt);
    });
    return orderedAssets.flatMap((asset) =>
      asset.versions
        .filter((v) => v.versionKind !== "original_private" && v.approvalStatus === "approved")
        .map((v) => ({
          id: v.id,
          versionKind: v.versionKind,
          isVirtualEnvironment: v.isVirtualEnvironment,
          plateAnonymized: v.plateAnonymized,
          captureStepCode: asset.captureStepCode,
          damageType: asset.damageType,
          damageNotes: asset.damageNotes,
          damageMarkers: asset.damageMarkers,
          damageRepaired: Boolean(asset.damageRepaired),
          damagePhotoStage: asset.damagePhotoStage ?? null,
          damageGroupId: asset.damageGroupId ?? null
        }))
    );
  }, [activeDetail, captureSteps]);

  const parsedMajorMinor = step1.majorPrice.trim()
    ? parseMajorToMinorCurrency(step1.majorPrice, step1.currencyCode)
    : null;

  const completenessPct = useMemo(() => {
    let score = 0;
    if (step1.title.trim()) score += 15;
    if (step1.configurationId) score += 15;
    if (step1.odometerValue.trim()) score += 10;
    if (step1.exteriorColor && step1.interiorColor) score += 10;
    if (approvedPreviewVersions.length > 0) score += 20;
    if (step3.description.trim().length >= 10) score += 10;
    if (step3.frontTiresCondition || step3.rearTiresCondition) score += 10;
    if (activeDraft?.vehicleSummary?.hasIdentifier) score += 10;
    return Math.min(100, score);
  }, [activeDraft, approvedPreviewVersions.length, step1, step3]);

  const previewVehicle: PhysicalVehicleItem | null = activeDraft?.vehicleSummary
    ? {
        id: activeDraft.vehicleSummary.id,
        configurationId: activeDraft.vehicleSummary.configurationId,
        configurationSummary: activeDraft.vehicleSummary.configurationSummary,
        manufactureYear: activeDraft.vehicleSummary.manufactureYear,
        modelYear: activeDraft.vehicleSummary.modelYear,
        originMarketCode: activeDraft.vehicleSummary.originMarketCode,
        saleCountryCode: activeDraft.vehicleSummary.saleCountryCode,
        steeringPosition:
          activeDraft.vehicleSummary.steeringPosition === "RHD" ? "RHD" : "LHD",
        steeringConversionStatus: activeDraft.vehicleSummary.steeringConversionStatus,
        exteriorColor: step1.exteriorColor || activeDraft.vehicleSummary.exteriorColor,
        currentOdometerKm: activeDraft.vehicleSummary.currentOdometerKm,
        identifierType: activeDraft.vehicleSummary.identifierType,
        maskedIdentifier: activeDraft.vehicleSummary.maskedIdentifier,
        hasIdentifier: activeDraft.vehicleSummary.hasIdentifier,
        isIsoStandard: activeDraft.vehicleSummary.identifierType === "vin_iso17",
        validationStatus: activeDraft.vehicleSummary.hasIdentifier ? "valid" : "pending",
        createdAt: activeDraft.createdAt
      }
    : null;

  const autosaveBadge = (
    <span className="inline-flex items-center gap-1.5" data-testid="sell-autosave-badge">
      {autosaveState === "saving" ? (
        <>
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF8426]" aria-hidden="true" />
          {isEs ? "Guardando..." : "Salvando..."}
        </>
      ) : autosaveState === "saved" && lastSavedAt ? (
        <>
          <CloudCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          {isEs ? "Guardado a las " : "Salvo às "}
          {new Date(lastSavedAt).toLocaleTimeString(isEs ? "es-PY" : "pt-BR", {
            hour: "2-digit",
            minute: "2-digit"
          })}
        </>
      ) : autosaveState === "error" ? (
        <span className="inline-flex items-center gap-2 text-rose-300">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          {autosaveError ?? (isEs ? "Error al guardar" : "Falha ao salvar")}
          <button
            type="button"
            onClick={() => void retryNow()}
            className="underline hover:text-rose-200"
          >
            {isEs ? "Reintentar" : "Tentar novamente"}
          </button>
        </span>
      ) : autosaveState === "conflict" ? (
        <span className="inline-flex items-center gap-2 text-amber-300">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          {autosaveError}
          {activeDraft ? (
            <button
              type="button"
              onClick={() => void loadDraftDetail(activeDraft.id)}
              className="inline-flex items-center gap-1 underline hover:text-amber-200"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              {isEs ? "Recargar" : "Recarregar"}
            </button>
          ) : null}
        </span>
      ) : (
        <span>
          {activeDraft
            ? isEs
              ? "Guardado automático activo"
              : "Salvamento automático ativo"
            : isEs
              ? "Se guardará automáticamente al avanzar"
              : "Será salvo automaticamente ao continuar"}
        </span>
      )}
    </span>
  );

  const stepsMeta: Array<{
    step: WizardStep;
    label: string;
    icon: typeof Car;
    done: boolean;
  }> = [
    {
      step: 1,
      label: isEs ? "1 Datos básicos" : "1 Dados básicos",
      icon: Car,
      done: Boolean(activeDraft)
    },
    {
      step: 2,
      label: isEs ? "2 Fotos" : "2 Fotos",
      icon: Camera,
      done: approvedPreviewVersions.length > 0
    },
    {
      step: 3,
      label: isEs ? "3 Calificar" : "3 Qualificar",
      icon: ClipboardCheck,
      done: Boolean(step3.description.trim() || step3.frontTiresCondition || step3.noDamagesDeclared)
    },
    {
      step: 4,
      label: isEs ? "4 Identificar" : "4 Identificar",
      icon: ScanSearch,
      done:
        Boolean(activeDraft?.vehicleSummary?.hasIdentifier) &&
        activeDraft?.vehicleSummary?.status === "registered"
    },
    {
      step: 5,
      label: isEs ? "5 Publicar" : "5 Publicar",
      icon: CheckCircle2,
      done: Boolean(publishedListingId)
    }
  ];

  const garageVehicles = initialVehicles;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      {/* Cabeçalho enxuto */}
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#363B42] bg-[#181B20] px-5 py-4">
        <div>
          <h1 className="text-xl font-bold text-[#F3F4F6]">
            {isEs ? "Publicar vehículo" : "Anunciar veículo"}
          </h1>
          <p className="text-xs text-[#A7ADB7]">{autosaveBadge}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleSaveAndExit()}
            data-testid="sell-save-exit-btn"
          >
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {isEs ? "Guardar y salir" : "Salvar e sair"}
          </Button>
        </div>
      </header>

      {/* Faixa discreta para retomar rascunhos existentes */}
      <DraftResumeBar
        drafts={drafts}
        activeDraftId={activeDraft?.id ?? null}
        locale={locale}
        onResumeDraft={(id) => void loadDraftDetail(id)}
        onDeleteDraft={handleDeleteDraft}
        onStartNew={handleStartNew}
        busy={Boolean(busyAction)}
      />

      {/* Stepper de 5 etapas */}
      <nav
        aria-label={isEs ? "Pasos del anuncio" : "Etapas do anúncio"}
        className="grid grid-cols-2 gap-2 sm:grid-cols-5"
      >
        {stepsMeta.map((item) => {
          const Icon = item.icon;
          const isCurrent = currentStep === item.step;
          return (
            <button
              key={item.step}
              type="button"
              onClick={() => void goToStep(item.step)}
              data-testid={`sell-step-${item.step}`}
              aria-current={isCurrent ? "step" : undefined}
              className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F97316] ${
                isCurrent
                  ? "border-[#F97316] bg-[#F97316]/15 text-[#FF8426]"
                  : item.done
                    ? "border-emerald-500/40 bg-emerald-950/20 text-emerald-200"
                    : "border-[#363B42] bg-[#25292F] text-[#A7ADB7] hover:text-[#F3F4F6]"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {statusMessage ? (
        <p
          role="status"
          data-testid="sell-status-msg"
          className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200"
        >
          {statusMessage}
        </p>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          data-testid="sell-error-msg"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
        >
          <span>{errorMessage}</span>
          {activeDraft ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void loadDraftDetail(activeDraft.id)}
            >
              {isEs ? "Reintentar" : "Tentar novamente"}
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Estado pós-publicação */}
      {publishedListingId ? (
        <Card data-testid="sell-published-success-card" className="border-emerald-500/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-emerald-300">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              {isEs ? "¡Anuncio publicado en el Marketplace!" : "Anúncio publicado no Marketplace!"}
            </CardTitle>
            <CardDescription>
              {reportSponsorshipEnabled
                ? isEs
                  ? "Publicado con el sello Informe Liberado por el Vendedor."
                  : "Publicado com o selo Relatório Liberado pelo Vendedor."
                : isEs
                  ? "Ya está visible para compradores."
                  : "Já está visível para compradores."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ListingSharePanel listingId={publishedListingId} />
            <div className="flex flex-wrap gap-3">
              <Link href={`/marketplace/${encodeURIComponent(publishedListingId)}`}>
                <Button variant="primary">
                  {isEs ? "Ver anuncio publicado" : "Ver anúncio publicado"}
                </Button>
              </Link>
              <Button variant="outline" onClick={handleStartNew}>
                {isEs ? "Publicar otro vehículo" : "Anunciar outro veículo"}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Passos do Wizard */}
      {!publishedListingId && currentStep === 1 ? (
        <Step1BasicData
          locale={locale}
          values={step1}
          configurations={configurations}
          garageVehicles={garageVehicles}
          onChange={handleStep1Change}
          onImportFromGarage={handleImportFromGarage}
          onSubmitContinue={(e) => void handleStep1Submit(e)}
          submitting={busyAction === "step1-save"}
          autosaveBadge={autosaveBadge}
        />
      ) : null}

      {!publishedListingId && currentStep === 2 && activeDetail ? (
        <Step2PhotosStudio
          key={activeDetail.draft.id}
          locale={locale}
          draftDetail={activeDetail}
          captureSteps={captureSteps}
          templates={templates}
          selectedTemplateId={selectedTemplateId}
          onSelectTemplate={(tplId) => {
            setSelectedTemplateId(tplId);
            scheduleSave({ selectedTemplateId: tplId });
          }}
          onRefreshDraft={async () => {
            await loadDraftDetail(activeDetail.draft.id);
          }}
          onBack={() => void goToStep(1)}
          onContinue={() => void goToStep(3)}
        />
      ) : null}

      {!publishedListingId && currentStep === 3 && activeDetail ? (
        <Step3Qualification
          locale={locale}
          draftId={activeDetail.draft.id}
          documents={activeDetail.documents ?? []}
          values={step3}
          damagePhotoCount={
            activeDetail.assets.filter((a) => a.captureStepCode === "damages").length
          }
          isDealer={effectiveSeller === "dealer"}
          storeBranches={initialStoreBranches}
          storeSellers={initialStoreSellers}
          onChange={handleStep3Change}
          onRefreshDraft={async () => {
            await refreshDraftDetailOnly(activeDetail.draft.id);
          }}
          onBack={() => void goToStep(2)}
          onContinue={() => void goToStep(4)}
          autosaveBadge={autosaveBadge}
        />
      ) : null}

      {!publishedListingId && currentStep === 4 && activeDetail ? (
        <Step4Identification
          locale={locale}
          draftId={activeDetail.draft.id}
          vehicleSummary={activeDetail.draft.vehicleSummary ?? null}
          identityResolutionStatus={activeDetail.draft.identityResolutionStatus ?? "pending"}
          initialMismatch={
            (activeDetail.draft.identityMismatch as IdentityResolutionMismatch | null) ?? null
          }
          saleCountryCode={step1.saleCountryCode}
          onResolved={async (result) => {
            if (result.applyCanonicalAttributes) {
              const canon = result.applyCanonicalAttributes;
              setStep1((prev) => ({
                ...prev,
                configurationId: canon.configurationId ?? prev.configurationId,
                manufactureYear: String(canon.manufactureYear ?? prev.manufactureYear),
                modelYear: String(canon.modelYear ?? prev.modelYear)
              }));
            }
            await loadDraftDetail(activeDetail.draft.id);
            setStatusMessage(result.message);
          }}
          onBack={() => void goToStep(3)}
          onContinue={() => void goToStep(5)}
        />
      ) : null}

      {!publishedListingId && currentStep === 5 && activeDetail ? (
        <Step5ReviewPublish
          locale={locale}
          title={step1.title.trim() || activeDetail.draft.title}
          priceMinor={parsedMajorMinor}
          currencyCode={step1.currencyCode}
          city={step1.city}
          regionLabel={step1.regionLabel}
          countryCode={step1.saleCountryCode}
          odometerLabel={
            step1.odometerValue
              ? step1.odometerUnit === "mi"
                ? `${step1.odometerValue} mi`
                : formatMileageKm(Number(step1.odometerValue), locale)
              : "—"
          }
          maskedIdentifier={
            activeDetail.draft.vehicleSummary?.maskedIdentifier ?? "VIN/chassi pendente"
          }
          maskedPlate={activeDetail.draft.vehicleSummary?.maskedPlate ?? null}
          approvedPhotosCount={approvedPreviewVersions.length}
          hasVinValidated={
            Boolean(activeDetail.draft.vehicleSummary?.hasIdentifier) &&
            activeDetail.draft.vehicleSummary?.status === "registered"
          }
          completenessPct={completenessPct}
          packages={packages}
          selectedPackageCode={selectedPackageCode}
          onSelectPackage={setSelectedPackageCode}
          reportSponsorshipEnabled={reportSponsorshipEnabled}
          reportSponsorshipMaxReports={reportSponsorshipMaxReports}
          onToggleSponsorship={(enabled) => {
            setReportSponsorshipEnabled(enabled);
            scheduleSave({
              wizardPayload: {
                ...buildWizardPayload(step1, step3),
                reportSponsorshipEnabled: enabled
              }
            });
          }}
          onChangeSponsorshipMax={(val) => {
            setReportSponsorshipMaxReports(val);
            scheduleSave({
              wizardPayload: {
                ...buildWizardPayload(step1, step3),
                reportSponsorshipMaxReports: val
              }
            });
          }}
          termsAccepted={termsAccepted}
          onToggleTerms={setTermsAccepted}
          onOpenPreview={() => setPreviewOpen(true)}
          onBack={() => void goToStep(4)}
          onGoToStep4={() => void goToStep(4)}
          publishing={busyAction === "publish"}
          errorMessage={errorMessage}
        />
      ) : null}

      {/* Prévia 1:1 antes de confirmar publicação */}
      {activeDetail ? (
        <ListingPreviewModal
          open={previewOpen}
          onClose={() => setPreviewOpen(false)}
          locale={locale}
          title={step1.title.trim() || activeDetail.draft.title}
          amountMinor={parsedMajorMinor}
          currencyCode={step1.currencyCode}
          countryCode={step1.saleCountryCode}
          city={step1.city || (step1.saleCountryCode === "PY" ? "Asunción" : "Curitiba")}
          regionLabel={step1.regionLabel || "Centro"}
          description={step3.description || step1.title}
          acceptsExchange={step3.acceptsExchange}
          sellerType={effectiveSeller}
          sellerDisplayName={
            effectiveSeller === "dealer"
              ? initialSellerMeta?.dealerName ?? dealerOrg?.name ?? initialIdentity.user.name
              : initialIdentity.user.name
          }
          sellerLogoUrl={
            effectiveSeller === "dealer" ? initialSellerMeta?.dealerLogoUrl ?? null : null
          }
          physicalStoreVerified={
            effectiveSeller === "dealer"
              ? Boolean(initialSellerMeta?.dealerAnyBranchVerified)
              : false
          }
          identityVerified={Boolean(initialSellerMeta?.identityVerified)}
          branchName={
            initialStoreBranches.find((b) => b.id === step3.branchId)?.name ?? null
          }
          stockCode={step3.stockCode || null}
          responsibleSeller={
            initialStoreSellers.find((s) => s.id === step3.responsibleSellerId) ?? null
          }
          vehicle={previewVehicle}
          configurationId={step1.configurationId || null}
          noDamagesDeclared={step3.noDamagesDeclared}
          frontTiresCondition={step3.frontTiresCondition || null}
          rearTiresCondition={step3.rearTiresCondition || null}
          approvedMediaVersions={approvedPreviewVersions}
          expiresAt={activeDetail.draft.expiresAt}
          interiorColor={step1.interiorColor}
          reportSponsorshipEnabled={reportSponsorshipEnabled}
          onConfirmPublish={() => void handleConfirmPublish()}
          publishing={busyAction === "publish"}
          publishDisabled={!termsAccepted}
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#939BA3]">
        <span>
          {isEs
            ? "AutoPlatform · Borrador privado protegido hasta la publicación."
            : "AutoPlatform · Rascunho privado protegido até a publicação."}
        </span>
        <div className="flex items-center gap-3">
          <Badge variant="default">v{activeDraft?.revision ?? 1}</Badge>
          <Link href="/app/autostudio" className="text-[#FF8426] hover:underline">
            {isEs ? "AutoStudio avanzado" : "AutoStudio avançado"}
          </Link>
        </div>
      </div>
    </div>
  );
}
