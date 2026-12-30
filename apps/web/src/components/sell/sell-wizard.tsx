"use client";

import Image from "next/image";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  Building2,
  Camera,
  CarFront,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coins,
  CreditCard,
  Disc,
  Eye,
  FileCheck2,
  Handshake,
  Image as ImageIcon,
  Maximize2,
  Pencil,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  X
} from "lucide-react";
import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type { ProfileType, SupportedLocale } from "@automotive-platform/types";
import { DEFAULT_MANUAL_PLATE_BBOX } from "@automotive-platform/validation";
import {
  DAMAGE_TYPE_OPTIONS,
  MAX_DAMAGE_NOTES_LEN,
  MAX_DAMAGE_PHOTOS_PER_DRAFT,
  TIRE_CONDITION_OPTIONS,
  getDamageTypeLabel,
  type DamageMarkerPoint,
  type DamageTypeCode,
  type TireConditionCode
} from "@/lib/damage-types";
import type {
  AutoStudioCaptureStep,
  AutoStudioCreditAccount,
  AutoStudioDraftDetail,
  AutoStudioDraftSummary,
  AutoStudioListingPackage,
  AutoStudioMediaAsset,
  AutoStudioTemplate
} from "@/components/autostudio/autostudio-workspace";
import { DamageMarkerEditor } from "@/components/autostudio/damage-marker-editor";
import { PlateMaskEditor } from "@/components/autostudio/plate-mask-editor";
import { DamagePhotoOverlay } from "@/components/marketplace/damage-photo-overlay";
import { TireConditionDisplay } from "@/components/marketplace/tire-condition-display";
import {
  detectLicensePlateInBrowser,
  type NormalizedBBox
} from "@/lib/plate-detector";
import type { CatalogConfigurationSummary } from "@/components/catalog/catalog-explorer";
import type {
  CommercialCatalogPayload,
  CommercialSummaryPayload
} from "@/components/commercial/commercial-hub";
import type { MarketplaceListingSummary } from "@/components/marketplace/marketplace-explorer";
import type { IdentityMePayload } from "@/components/portal/account-hub";
import { ListingSharePanel } from "@/components/qr-sellers/listing-share-panel";
import type { StoreBranchSettingsItem, StoreSellerItem } from "@/components/qr-sellers/types";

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
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import { ListingPreviewModal } from "@/components/sell/listing-preview-modal";
import { ExteriorColorSelector } from "@/components/vehicles/exterior-color-selector";
import { InteriorColorSelector } from "@/components/vehicles/interior-color-selector";
import {
  formatMinorCurrency,
  formatMinorToMajorInput,
  parseMajorToMinorCurrency
} from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PhotoLightbox, type LightboxPhotoItem } from "@/components/ui/photo-lightbox";
import { Select } from "@/components/ui/select";

type SellerProfileChoice = "private_seller" | "independent_pro" | "dealer";
type WizardStep = 1 | 2 | 3 | 4;

interface QuotePreview {
  draftId: string;
  mediaAssetId: string;
  jobType: string;
  templateId: string | null;
  quotedCredits: number;
  availableCredits: number;
  reservedCredits: number;
  sufficient: boolean;
  isSandbox: boolean;
  notice: string;
}

const SELLER_PROFILE_OPTIONS: Array<{
  type: SellerProfileChoice;
  titlePt: string;
  titleEs: string;
  descPt: string;
  descEs: string;
}> = [
  {
    type: "private_seller",
    titlePt: "Vendedor Particular",
    titleEs: "Vendedor Particular",
    descPt: "Pacote por anúncio com vigência a partir da publicação; endereço residencial oculto.",
    descEs: "Paquete por anuncio con vigencia al publicar; dirección residencial oculta."
  },
  {
    type: "independent_pro",
    titlePt: "Independente PRO",
    titleEs: "Independiente PRO",
    descPt: "Anúncios ilimitados na assinatura ativa (IA por créditos) e perfil profissional.",
    descEs: "Anuncios ilimitados durante suscripción activa (IA por créditos) y perfil profesional."
  },
  {
    type: "dealer",
    titlePt: "Loja Física / Concessionária",
    titleEs: "Tienda Física / Concesionaria",
    descPt: "Assinatura modular com showroom próprio, filiais e rede B2B de permutas.",
    descEs: "Suscripción modular con showroom propio, sucursales y red B2B de permutas."
  }
];

function resolveEffectiveSellerProfile(profiles: IdentityMePayload["profiles"]): SellerProfileChoice | null {
  const activeTypes = new Set(
    profiles.filter((p) => p.status === "active").map((p) => p.profileType as ProfileType)
  );
  if (activeTypes.has("dealer")) return "dealer";
  if (activeTypes.has("independent_pro")) return "independent_pro";
  if (activeTypes.has("private_seller")) return "private_seller";
  return null;
}

interface WizardPersistedState {
  lastStep?: WizardStep;
  interiorColor?: string;
  publishCountry?: "BR" | "PY";
  publishCity?: string;
  publishRegion?: string;
  publishDescription?: string;
  publishAcceptsExchange?: boolean;
  publishPackageCode?: string;
  publishOrderId?: string;
  publishBranchId?: string;
  publishSellerId?: string;
  publishBackupSellerId?: string;
  publishStockCode?: string;
  publishMajorPrice?: string;
  publishCurrency?: "BRL" | "PYG" | "USD";
}

function parseWizardState(rawNotes: string | null | undefined): WizardPersistedState | null {
  if (!rawNotes) return null;
  try {
    const parsed = JSON.parse(rawNotes) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (obj._kind !== "sell_wizard_v1") return null;
    return obj as WizardPersistedState;
  } catch {
    return null;
  }
}

function serializeWizardState(state: WizardPersistedState): string {
  return JSON.stringify({ _kind: "sell_wizard_v1", ...state });
}

export function SellWizard({
  initialIdentity,
  initialVehicles,
  configurations,
  initialDrafts,
  initialDetail,
  initialCredits,
  templates,
  captureSteps,
  packages,
  catalog,
  initialCommercialSummary,
  initialMyListings = {
    items: [],
    activePrivateCount: 0,
    freePrivateQuotaRemaining: 1
  },
  initialStoreSellers = [],
  initialStoreBranches = [],
  initialSellerMeta = {
    identityVerified: false,
    dealerName: null,
    dealerLogoUrl: null,
    dealerVerificationStatus: null,
    dealerAnyBranchVerified: false,
    verifiedBranchIds: []
  }
}: {
  initialIdentity: IdentityMePayload;
  initialVehicles: readonly PhysicalVehicleItem[];
  configurations: readonly CatalogConfigurationSummary[];
  initialDrafts: readonly AutoStudioDraftSummary[];
  initialDetail: AutoStudioDraftDetail | null;
  initialCredits: AutoStudioCreditAccount | null;
  templates: readonly AutoStudioTemplate[];
  captureSteps: readonly AutoStudioCaptureStep[];
  packages: readonly AutoStudioListingPackage[];
  catalog: CommercialCatalogPayload;
  initialCommercialSummary: CommercialSummaryPayload;
  initialMyListings?: MyListingsPayload;
  initialStoreSellers?: readonly StoreSellerItem[];
  initialStoreBranches?: readonly StoreBranchSettingsItem[];
  initialSellerMeta?: SellWizardSellerMeta;
}) {
  const tSell = useTranslations("sell");
  const tStudio = useTranslations("autostudio");
  const tVeh = useTranslations("vehicles");
  const tCad = useTranslations("cadastros");
  const locale = useLocale() as SupportedLocale;
  const isEs = locale === "es-PY";

  const [identity] = useState<IdentityMePayload>(initialIdentity);
  const [vehicles, setVehicles] = useState<PhysicalVehicleItem[]>([...initialVehicles]);
  const [drafts, setDrafts] = useState<AutoStudioDraftSummary[]>([...initialDrafts]);
  const [activeDetail, setActiveDetail] = useState<AutoStudioDraftDetail | null>(initialDetail);
  const [credits, setCredits] = useState<AutoStudioCreditAccount | null>(initialCredits);
  const [commercialSummary, setCommercialSummary] =
    useState<CommercialSummaryPayload>(initialCommercialSummary);
  const [myListings, setMyListings] = useState<MyListingsPayload>(initialMyListings);

  const initialSavedState = parseWizardState(initialDetail?.draft.notes);

  const [currentStep, setCurrentStep] = useState<WizardStep>(() => {
    if (!initialDetail) return 1;
    if (
      initialSavedState?.lastStep &&
      [1, 2, 3, 4].includes(initialSavedState.lastStep)
    ) {
      return initialSavedState.lastStep;
    }
    if (initialDetail.draft.status === "ready") return 3;
    return 2;
  });

  // Passo 1 — Perfil, Veículo Inline & Rascunho
  const effectiveSeller = resolveEffectiveSellerProfile(identity.profiles);
  const dealerOrgId =
    identity.organizations.find((o) => o.orgType === "dealer")?.id ?? null;
  const defaultCountry: "BR" | "PY" =
    identity.profiles[0]?.countryCode === "PY" ? "PY" : "BR";

  const [showNewVehicleForm, setShowNewVehicleForm] = useState<boolean>(
    initialVehicles.length === 0
  );
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(
    initialDetail?.draft.vehicleId ?? initialVehicles[0]?.id ?? ""
  );

  // Campos de unidade física inline
  const [vehConfigId, setVehConfigId] = useState<string>("");
  const [vehMfgYear, setVehMfgYear] = useState<string>("2022");
  const [vehModelYear, setVehModelYear] = useState<string>("2023");
  const [vehOriginMarket, setVehOriginMarket] = useState<string>(defaultCountry);
  const [vehSaleCountry, setVehSaleCountry] = useState<string>(defaultCountry);
  const [vehSteering, setVehSteering] = useState<string>("LHD");
  const [vehConversion, setVehConversion] = useState<string>("original");
  const [vehIdType, setVehIdType] = useState<string>("vin_iso17");
  const [vehIdValue, setVehIdValue] = useState<string>("");
  const [vehColor, setVehColor] = useState<string>("");
  const [vehOdometer, setVehOdometer] = useState<string>("");

  // Rascunho inicial (preço humano)
  const [draftTitle, setDraftTitle] = useState<string>(
    initialDetail?.draft.title ?? "Anúncio AutoPlatform"
  );
  const [draftCurrency, setDraftCurrency] = useState<"BRL" | "PYG" | "USD">(
    (initialDetail?.draft.currencyCode as "BRL" | "PYG" | "USD") ??
      (defaultCountry === "PY" ? "USD" : "BRL")
  );
  const [draftMajorPrice, setDraftMajorPrice] = useState<string>(() =>
    formatMinorToMajorInput(
      initialDetail?.draft.askingPriceMinor ?? null,
      (initialDetail?.draft.currencyCode as "BRL" | "PYG" | "USD") ?? "BRL"
    )
  );
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    initialDetail?.draft.selectedTemplateId ?? templates[0]?.id ?? "tpl-neutral-studio"
  );

  // Passo 2 — Fotos & AutoStudio
  const vehicleCaptureSteps = useMemo(
    () => captureSteps.filter((s) => s.code !== "damages"),
    [captureSteps]
  );
  const [captureStepCode, setCaptureStepCode] = useState<string>(
    captureSteps.find((s) => s.code !== "damages")?.code ?? "front_left_34"
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const damageFileInputRef = useRef<HTMLInputElement | null>(null);
  const adjustDetectSeqRef = useRef<number>(0);
  const [damageType, setDamageType] = useState<DamageTypeCode>("scratch");
  const [damageNotes, setDamageNotes] = useState<string>("");
  const [editingDamageAsset, setEditingDamageAsset] = useState<AutoStudioMediaAsset | null>(null);
  const [editDamageType, setEditDamageType] = useState<DamageTypeCode>("scratch");
  const [editDamageNotes, setEditDamageNotes] = useState<string>("");
  const [editDamageMarkers, setEditDamageMarkers] = useState<DamageMarkerPoint[]>([]);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState<boolean>(false);
  const [pendingReplaceFile, setPendingReplaceFile] = useState<File | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [adjustingAsset, setAdjustingAsset] = useState<AutoStudioMediaAsset | null>(null);
  const [adjustPlateDetected, setAdjustPlateDetected] = useState<boolean>(true);
  const [adjustBbox, setAdjustBbox] = useState<NormalizedBBox | null>(null);
  const [adjustDetecting, setAdjustDetecting] = useState<boolean>(false);
  const [adjustConfidence, setAdjustConfidence] = useState<number | null>(null);
  const [adjustManual, setAdjustManual] = useState<boolean>(false);
  const [mediaBust, setMediaBust] = useState<number>(0);
  const [quote, setQuote] = useState<QuotePreview | null>(null);
  const [showPresaleDrawer, setShowPresaleDrawer] = useState<boolean>(false);

  // Passo 3 — Pacote / Assinatura
  const paidOrders = useMemo(
    () => commercialSummary.publicationOrders.filter((o) => o.status === "paid_sandbox"),
    [commercialSummary.publicationOrders]
  );
  const activeSubscriptions = useMemo(
    () =>
      commercialSummary.subscriptions.filter(
        (s) => s.status === "active" && s.expiresAt > new Date().toISOString()
      ),
    [commercialSummary.subscriptions]
  );

  const [publishPackageCode, setPublishPackageCode] = useState<string>(
    initialMyListings.freePrivateQuotaRemaining > 0
      ? "free_individual_active"
      : (packages[0]?.code ?? "sandbox_private_30d")
  );
  const [publishOrderId, setPublishOrderId] = useState<string>(paidOrders[0]?.id ?? "");

  // Passo 4 — Revisão, Publicação e Mesa de Negócios
  const [publishMajorPrice, setPublishMajorPrice] = useState<string>(() =>
    initialSavedState?.publishMajorPrice ??
    formatMinorToMajorInput(
      initialDetail?.draft.askingPriceMinor ?? 14800000,
      (initialDetail?.draft.currencyCode as "BRL" | "PYG" | "USD") ?? "BRL"
    )
  );
  const [publishCurrency, setPublishCurrency] = useState<"BRL" | "PYG" | "USD">(
    initialSavedState?.publishCurrency ??
      ((initialDetail?.draft.currencyCode as "BRL" | "PYG" | "USD") ?? "BRL")
  );
  const [publishCountry, setPublishCountry] = useState<"BR" | "PY">(
    initialSavedState?.publishCountry ?? defaultCountry
  );
  const [publishCity, setPublishCity] = useState<string>(
    initialSavedState?.publishCity ?? (defaultCountry === "PY" ? "Asunción" : "São Paulo")
  );
  const [publishRegion, setPublishRegion] = useState<string>(
    initialSavedState?.publishRegion ?? (defaultCountry === "PY" ? "Villa Morra" : "Zona Sul")
  );
  const [publishDescription, setPublishDescription] = useState<string>(
    initialSavedState?.publishDescription ??
      "Veículo preparado no AutoStudio com fotos públicas anonimizadas e histórico transparente."
  );
  const [publishAcceptsExchange, setPublishAcceptsExchange] = useState<boolean>(
    initialSavedState?.publishAcceptsExchange ?? true
  );
  const [publishBranchId, setPublishBranchId] = useState<string>(
    initialSavedState?.publishBranchId ?? (initialStoreBranches[0]?.id ?? "")
  );
  const [publishSellerId, setPublishSellerId] = useState<string>(
    initialSavedState?.publishSellerId ??
      (initialStoreSellers.find((s) => s.status === "active")?.id ?? "")
  );
  const [publishBackupSellerId, setPublishBackupSellerId] = useState<string>(
    initialSavedState?.publishBackupSellerId ?? ""
  );
  const [publishStockCode, setPublishStockCode] = useState<string>(
    initialSavedState?.publishStockCode ?? ""
  );
  const [activeShareListingId, setActiveShareListingId] = useState<string | null>(null);
  const [publishedListingId, setPublishedListingId] = useState<string | null>(null);
  const [step4IdType, setStep4IdType] = useState<string>("vin_iso17");
  const [step4IdValue, setStep4IdValue] = useState<string>("");
  const [interiorColor, setInteriorColor] = useState<string>(
    initialSavedState?.interiorColor ?? ""
  );
  const [draftToDelete, setDraftToDelete] = useState<{ id: string; title: string } | null>(null);
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [autoSaveNote, setAutoSaveNote] = useState<string | null>(null);

  // Mesa de Negócios pós-publicação
  const [offersEnabled, setOffersEnabled] = useState<boolean>(true);
  const [thresholdMajorPrice, setThresholdMajorPrice] = useState<string>("");
  const [thresholdSaved, setThresholdSaved] = useState<boolean>(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const parsedDraftMinor = parseMajorToMinorCurrency(draftMajorPrice, draftCurrency);
  const parsedPublishMinor = parseMajorToMinorCurrency(publishMajorPrice, publishCurrency);

  const isCreatingNewVehicle = vehicles.length === 0 || showNewVehicleForm;

  const isInlineOdometerValid = useMemo(() => {
    const trimmed = vehOdometer.trim();
    if (!trimmed) return false;
    const num = Number(trimmed);
    return Number.isInteger(num) && num >= 0 && num <= 2_000_000;
  }, [vehOdometer]);

  const canAutoRegisterInlineVehicle =
    isCreatingNewVehicle &&
    Boolean(vehMfgYear.trim()) &&
    Boolean(vehModelYear.trim()) &&
    isInlineOdometerValid;

  const canSubmitDraft =
    Boolean(draftTitle.trim()) &&
    (isCreatingNewVehicle ? canAutoRegisterInlineVehicle : Boolean(selectedVehicleId));

  const draftBlockers = useMemo(() => {
    const reasons: string[] = [];
    if (!draftTitle.trim()) {
      reasons.push("Informe o título do anúncio.");
    }
    if (isCreatingNewVehicle) {
      if (!vehMfgYear.trim() || !vehModelYear.trim()) {
        reasons.push("Informe o ano de fabricação e o ano-modelo do veículo.");
      }
      if (!isInlineOdometerValid) {
        reasons.push("Informe o hodômetro em km na seção Unidade Física do Veículo.");
      }
    } else if (!selectedVehicleId) {
      reasons.push("Selecione uma unidade física salva da conta.");
    }
    return reasons;
  }, [
    draftTitle,
    isCreatingNewVehicle,
    selectedVehicleId,
    vehMfgYear,
    vehModelYear,
    isInlineOdometerValid
  ]);

  const activeDraftVehicle = useMemo(() => {
    if (!activeDetail) return null;
    return vehicles.find((v) => v.id === activeDetail.draft.vehicleId) ?? null;
  }, [activeDetail, vehicles]);

  const isActiveVehicleMissingIdentifier = Boolean(
    activeDraftVehicle &&
      (activeDraftVehicle.hasIdentifier === false ||
        activeDraftVehicle.validationStatus === "pending")
  );

  const publicVersions = useMemo(
    () =>
      (activeDetail?.assets ?? []).flatMap((a) =>
        a.versions.filter(
          (v) =>
            v.versionKind !== "original_private" &&
            (!v.isVirtualEnvironment || v.approvalStatus === "approved")
        )
      ),
    [activeDetail]
  );
  const regularPublicVersions = useMemo(
    () =>
      publicVersions.filter((ver) => {
        const parent = activeDetail?.assets.find((a) => a.id === ver.mediaAssetId);
        return parent?.captureStepCode !== "damages";
      }),
    [publicVersions, activeDetail]
  );
  const damagePublicVersions = useMemo(
    () =>
      publicVersions.filter((ver) => {
        const parent = activeDetail?.assets.find((a) => a.id === ver.mediaAssetId);
        return parent?.captureStepCode === "damages";
      }),
    [publicVersions, activeDetail]
  );
  const orderedLightboxVersions = useMemo(
    () => [...regularPublicVersions, ...damagePublicVersions],
    [regularPublicVersions, damagePublicVersions]
  );
  const reviewLightboxItems = useMemo<LightboxPhotoItem[]>(
    () =>
      orderedLightboxVersions.map((ver) => {
        const parentAsset = activeDetail?.assets.find((a) => a.id === ver.mediaAssetId);
        const stepMeta = captureSteps.find((s) => s.code === parentAsset?.captureStepCode);
        const isDamage = parentAsset?.captureStepCode === "damages";
        return {
          id: ver.id,
          url: `/api/autostudio/media/${encodeURIComponent(ver.id)}${mediaBust ? `?t=${mediaBust}` : ""}`,
          alt: ver.isVirtualEnvironment
            ? "Showroom virtual do veículo"
            : "Original anonimizada do veículo",
          title: stepMeta
            ? `${stepMeta.sortOrder}. ${isEs ? stepMeta.titleEs : stepMeta.titlePt}`
            : undefined,
          badgeLabel: isDamage
            ? `Avaria: ${getDamageTypeLabel(parentAsset?.damageType, isEs)}`
            : ver.isVirtualEnvironment
              ? "Ambiente virtual"
              : "Original anonimizada",
          badgeVariant: isDamage ? "warning" : ver.isVirtualEnvironment ? "accent" : "default",
          subtitle: isDamage ? parentAsset?.damageNotes ?? null : null,
          damageMarkers: isDamage ? parentAsset?.damageMarkers ?? [] : undefined
        };
      }),
    [orderedLightboxVersions, activeDetail, captureSteps, isEs, mediaBust]
  );
  const pendingApprovalIds = useMemo(
    () =>
      publicVersions
        .filter((v) => v.approvalStatus === "pending_approval")
        .map((v) => v.id),
    [publicVersions]
  );
  const approvedVersionsCount = useMemo(
    () => publicVersions.filter((v) => v.approvalStatus === "approved").length,
    [publicVersions]
  );
  const previewSellerMeta = useMemo(() => {
    const activeProProfile = identity.profiles.find(
      (p) => p.profileType === "independent_pro" && p.status === "active"
    );
    const activePrivateProfile = identity.profiles.find(
      (p) => p.profileType === "private_seller" && p.status === "active"
    );
    const chosenBranch =
      initialStoreBranches.find((b) => b.id === publishBranchId) ?? null;
    const chosenSeller =
      initialStoreSellers.find((s) => s.id === publishSellerId) ?? null;

    if (effectiveSeller === "dealer") {
      const branchVerified = publishBranchId
        ? initialSellerMeta.verifiedBranchIds.includes(publishBranchId) ||
          initialSellerMeta.dealerVerificationStatus === "verified"
        : initialSellerMeta.dealerAnyBranchVerified;
      return {
        displayName:
          initialSellerMeta.dealerName ??
          identity.organizations.find((o) => o.orgType === "dealer")?.name ??
          null,
        logoUrl: initialSellerMeta.dealerLogoUrl,
        physicalStoreVerified: branchVerified,
        identityVerified: initialSellerMeta.identityVerified,
        branchName: chosenBranch ? `${chosenBranch.name} (${chosenBranch.city})` : null,
        stockCode: publishStockCode.trim() || null,
        responsibleSeller: chosenSeller
          ? { displayName: chosenSeller.displayName, jobTitle: chosenSeller.jobTitle }
          : null
      };
    }

    if (effectiveSeller === "independent_pro") {
      return {
        displayName: activeProProfile?.displayName ?? identity.user.name,
        logoUrl: activeProProfile?.logoUrl ?? null,
        physicalStoreVerified: false,
        identityVerified: initialSellerMeta.identityVerified,
        branchName: null,
        stockCode: null,
        responsibleSeller: null
      };
    }

    return {
      displayName: activePrivateProfile?.displayName ?? identity.user.name,
      logoUrl: null,
      physicalStoreVerified: false,
      identityVerified: initialSellerMeta.identityVerified,
      branchName: null,
      stockCode: null,
      responsibleSeller: null
    };
  }, [
    effectiveSeller,
    identity,
    initialSellerMeta,
    initialStoreBranches,
    initialStoreSellers,
    publishBranchId,
    publishSellerId,
    publishStockCode
  ]);
  const openModerationCount = useMemo(
    () =>
      (activeDetail?.moderationCases ?? []).filter((mc) =>
        ["open", "split_suggested", "rejected"].includes(mc.status)
      ).length,
    [activeDetail]
  );
  const stepCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of activeDetail?.assets ?? []) {
      counts.set(a.captureStepCode, (counts.get(a.captureStepCode) ?? 0) + 1);
    }
    return counts;
  }, [activeDetail]);
  const uploadedStepCodes = useMemo(
    () => new Set(stepCounts.keys()),
    [stepCounts]
  );
  const selectedStepHasPhoto =
    captureStepCode !== "damages" && (stepCounts.get(captureStepCode) ?? 0) > 0;
  const activeStep = captureSteps.find((s) => s.code === captureStepCode) ?? captureSteps[0];

  const isProOrDealer =
    effectiveSeller === "independent_pro" || effectiveSeller === "dealer";
  const hasCommercialCoverage = isProOrDealer
    ? activeSubscriptions.length > 0
    : myListings.freePrivateQuotaRemaining > 0 || paidOrders.length > 0;

  async function refreshVehicles(selectId?: string) {
    const res = await fetch("/api/vehicles", { cache: "no-store" });
    if (res.ok) {
      const list = (await res.json()) as PhysicalVehicleItem[];
      setVehicles(list);
      if (selectId) {
        setSelectedVehicleId(selectId);
      } else if (!selectedVehicleId && list[0]) {
        setSelectedVehicleId(list[0].id);
      }
    }
  }

  async function refreshMyListings() {
    const res = await fetch("/api/marketplace/my-listings", { cache: "no-store" });
    if (res.ok) {
      const next = (await res.json()) as MyListingsPayload;
      setMyListings(next);
      if (next.freePrivateQuotaRemaining > 0 && !publishOrderId) {
        setPublishPackageCode("free_individual_active");
      }
    }
  }

  async function handleCloseListing(listingId: string, status: "sold" | "withdrawn") {
    setBusyAction(`close-${listingId}`);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/marketplace/listings/${encodeURIComponent(listingId)}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status })
      });
      if (!res.ok) {
        setErrorMessage("Não foi possível encerrar o anúncio.");
        return;
      }
      await refreshMyListings();
      setStatusMessage(
        status === "sold"
          ? "Anúncio marcado como vendido; quota gratuita liberada mantendo o histórico."
          : "Anúncio retirado; quota gratuita liberada."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function refreshCommercial() {
    const res = await fetch("/api/commercial/summary", { cache: "no-store" });
    if (res.ok) {
      const sum = (await res.json()) as CommercialSummaryPayload;
      setCommercialSummary(sum);
      const nextPaid = sum.publicationOrders.filter((o) => o.status === "paid_sandbox");
      if (nextPaid[0] && (!publishOrderId || !nextPaid.some((o) => o.id === publishOrderId))) {
        setPublishOrderId(nextPaid[0].id);
        setPublishPackageCode(nextPaid[0].packageCode);
      }
    }
  }

  async function refreshDraftState(draftId: string): Promise<boolean> {
    const [detailRes, creditsRes, draftsRes] = await Promise.all([
      fetch(`/api/autostudio/drafts/${encodeURIComponent(draftId)}`, { cache: "no-store" }),
      fetch("/api/autostudio/credits", { cache: "no-store" }),
      fetch("/api/autostudio/drafts", { cache: "no-store" })
    ]);
    let loaded = false;
    if (detailRes.ok) {
      const detail = (await detailRes.json()) as AutoStudioDraftDetail;
      setActiveDetail(detail);
      setDraftTitle(detail.draft.title);
      const cur = detail.draft.currencyCode as "BRL" | "PYG" | "USD";
      setDraftCurrency(cur);
      setDraftMajorPrice(
        detail.draft.askingPriceMinor && detail.draft.askingPriceMinor > 0
          ? formatMinorToMajorInput(detail.draft.askingPriceMinor, cur)
          : ""
      );
      if (detail.draft.selectedTemplateId) {
        setSelectedTemplateId(detail.draft.selectedTemplateId);
      }
      if (detail.draft.vehicleId) {
        setSelectedVehicleId(detail.draft.vehicleId);
      }
      if (detail.draft.askingPriceMinor && detail.draft.askingPriceMinor > 0) {
        setPublishCurrency(cur);
        setPublishMajorPrice(formatMinorToMajorInput(detail.draft.askingPriceMinor, cur));
      }
      loaded = true;
    } else {
      const errBody = (await detailRes.json().catch(() => null)) as {
        detail?: { message?: string } | string;
        error?: string;
      } | null;
      const errMsg =
        typeof errBody?.detail === "string"
          ? errBody.detail
          : errBody?.detail?.message ?? errBody?.error;
      setErrorMessage(
        errMsg ??
          "Não foi possível carregar o rascunho recém-salvo. Verifique se as migrations do banco estão aplicadas."
      );
    }
    if (creditsRes.ok) {
      setCredits((await creditsRes.json()) as AutoStudioCreditAccount);
    }
    if (draftsRes.ok) {
      setDrafts((await draftsRes.json()) as AutoStudioDraftSummary[]);
    }
    return loaded;
  }

  async function registerInlineVehicle(): Promise<string | null> {
    const trimmedOdo = vehOdometer.trim();
    const parsedOdo = Number(trimmedOdo);
    if (!trimmedOdo || !Number.isInteger(parsedOdo) || parsedOdo < 0 || parsedOdo > 2_000_000) {
      setErrorMessage("Informe um hodômetro válido em km (inteiro entre 0 e 2.000.000).");
      return null;
    }

    const res = await fetch("/api/vehicles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        configurationId: vehConfigId || null,
        organizationId: effectiveSeller === "dealer" ? dealerOrgId : null,
        manufactureYear: Number(vehMfgYear),
        modelYear: Number(vehModelYear),
        originMarketCode: vehOriginMarket,
        saleCountryCode: vehSaleCountry,
        steeringPosition: vehSteering,
        steeringConversionStatus: vehConversion,
        identifierType: vehIdType,
        identifierValue: vehIdValue.trim() || null,
        exteriorColor: vehColor.trim() || null,
        currentOdometerKm: parsedOdo
      })
    });
    const body = (await res.json().catch(() => null)) as {
      id?: string;
      detail?: { message?: string };
    } | null;
    if (!res.ok || !body?.id) {
      setErrorMessage(body?.detail?.message ?? "Erro ao registrar unidade física.");
      return null;
    }

    setVehIdValue("");
    setVehColor("");
    setVehOdometer("");
    setPublishCountry(vehSaleCountry === "PY" ? "PY" : "BR");
    setPublishCity(vehSaleCountry === "PY" ? "Asunción" : "São Paulo");
    await refreshVehicles(body.id);
    setShowNewVehicleForm(false);
    return body.id;
  }

  async function handleCreateDraftAndContinue(event: FormEvent) {
    event.preventDefault();
    if (!draftTitle.trim()) {
      setErrorMessage("Informe o título do anúncio.");
      return;
    }
    setBusyAction("create-draft");
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      let targetVehicleId = selectedVehicleId;
      if (isCreatingNewVehicle) {
        const createdId = await registerInlineVehicle();
        if (!createdId) return;
        targetVehicleId = createdId;
      }
      if (!targetVehicleId) {
        setErrorMessage("Selecione uma unidade física salva da conta.");
        return;
      }

      const askingMinor = parsedDraftMinor;
      const notesJson = serializeWizardState({
        lastStep: 2,
        interiorColor,
        publishCountry,
        publishCity,
        publishRegion,
        publishDescription,
        publishAcceptsExchange,
        publishPackageCode,
        publishOrderId,
        publishBranchId,
        publishSellerId,
        publishBackupSellerId,
        publishStockCode,
        publishMajorPrice:
          askingMinor && askingMinor > 0
            ? formatMinorToMajorInput(askingMinor, draftCurrency)
            : publishMajorPrice,
        publishCurrency: askingMinor && askingMinor > 0 ? draftCurrency : publishCurrency
      });

      // Se já existe um rascunho em aberto selecionado, atualiza em vez de duplicar
      if (activeDetail && activeDetail.draft.status !== "published") {
        const patchRes = await fetch(
          `/api/autostudio/drafts/${encodeURIComponent(activeDetail.draft.id)}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: draftTitle.trim(),
              askingPriceMinor: askingMinor,
              currencyCode: draftCurrency,
              selectedTemplateId,
              notes: notesJson
            })
          }
        );
        const patchBody = (await patchRes.json().catch(() => null)) as {
          detail?: { message?: string };
        } | null;
        if (!patchRes.ok) {
          setErrorMessage(
            patchBody?.detail?.message ?? "Erro ao atualizar rascunho no AutoStudio."
          );
          return;
        }
        if (askingMinor && askingMinor > 0) {
          setPublishCurrency(draftCurrency);
          setPublishMajorPrice(formatMinorToMajorInput(askingMinor, draftCurrency));
        }
        const loaded = await refreshDraftState(activeDetail.draft.id);
        if (!loaded) return;
        setCurrentStep(2);
        setStatusMessage("Alterações salvas no rascunho! Siga com as fotos do veículo.");
        return;
      }

      const res = await fetch("/api/autostudio/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId: targetVehicleId,
          title: draftTitle.trim(),
          askingPriceMinor: askingMinor,
          currencyCode: draftCurrency,
          selectedTemplateId,
          notes: notesJson
        })
      });
      const body = (await res.json().catch(() => null)) as {
        id?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !body?.id) {
        setErrorMessage(body?.detail?.message ?? "Erro ao criar rascunho no AutoStudio.");
        return;
      }

      if (askingMinor && askingMinor > 0) {
        setPublishCurrency(draftCurrency);
        setPublishMajorPrice(formatMinorToMajorInput(askingMinor, draftCurrency));
      }
      setPublishedListingId(null);
      const loaded = await refreshDraftState(body.id);
      if (!loaded) return;
      setCurrentStep(2);
      setStatusMessage("Rascunho salvo! Envie agora as fotos do veículo.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveStep4Identifier(event: FormEvent) {
    event.preventDefault();
    if (!activeDraftVehicle) return;
    const cleaned = step4IdValue.trim();
    if (cleaned.length < 6) {
      setErrorMessage("Informe um VIN / Chassi válido (mínimo de 6 caracteres).");
      return;
    }
    setBusyAction("save-identifier");
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/vehicles/${encodeURIComponent(activeDraftVehicle.id)}/identifier`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            identifierType: step4IdType,
            identifierValue: cleaned
          })
        }
      );
      const body = (await res.json().catch(() => null)) as {
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMessage(body?.detail?.message ?? "Não foi possível validar o VIN / Chassi.");
        return;
      }
      setStep4IdValue("");
      await refreshVehicles(activeDraftVehicle.id);
      setStatusMessage("VIN / Chassi validado com hash e máscara! Publicação liberada.");
    } finally {
      setBusyAction(null);
    }
  }

  async function persistDraftProgress(nextStep: WizardStep) {
    if (!activeDetail || activeDetail.draft.status === "published") return;
    try {
      const notesJson = serializeWizardState({
        lastStep: nextStep,
        interiorColor,
        publishCountry,
        publishCity,
        publishRegion,
        publishDescription,
        publishAcceptsExchange,
        publishPackageCode,
        publishOrderId,
        publishBranchId,
        publishSellerId,
        publishBackupSellerId,
        publishStockCode,
        publishMajorPrice,
        publishCurrency
      });
      const res = await fetch(
        `/api/autostudio/drafts/${encodeURIComponent(activeDetail.draft.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: draftTitle.trim() || activeDetail.draft.title,
            askingPriceMinor: parsedDraftMinor,
            currencyCode: draftCurrency,
            selectedTemplateId,
            notes: notesJson
          })
        }
      );
      if (res.ok) {
        setAutoSaveNote("Rascunho salvo automaticamente");
      }
    } catch {
      // Falha silenciosa de auto-save não bloqueia a navegação entre etapas
    }
  }

  function goToStep(nextStep: WizardStep) {
    setCurrentStep(nextStep);
    void persistDraftProgress(nextStep);
  }

  async function handleSelectExistingDraft(draftId: string) {
    setBusyAction("select-draft");
    setQuote(null);
    setPublishedListingId(null);
    setErrorMessage(null);
    try {
      const detailRes = await fetch(
        `/api/autostudio/drafts/${encodeURIComponent(draftId)}`,
        { cache: "no-store" }
      );
      await refreshDraftState(draftId);
      if (detailRes.ok) {
        const detail = (await detailRes.json()) as AutoStudioDraftDetail;
        const cur = detail.draft.currencyCode as "BRL" | "PYG" | "USD";
        setDraftTitle(detail.draft.title);
        setDraftCurrency(cur);
        setDraftMajorPrice(
          detail.draft.askingPriceMinor && detail.draft.askingPriceMinor > 0
            ? formatMinorToMajorInput(detail.draft.askingPriceMinor, cur)
            : ""
        );
        if (detail.draft.selectedTemplateId) {
          setSelectedTemplateId(detail.draft.selectedTemplateId);
        }
        if (detail.draft.vehicleId) {
          setSelectedVehicleId(detail.draft.vehicleId);
          setShowNewVehicleForm(false);
        }
        const saved = parseWizardState(detail.draft.notes);
        if (saved) {
          if (saved.interiorColor !== undefined) setInteriorColor(saved.interiorColor);
          if (saved.publishCountry) setPublishCountry(saved.publishCountry);
          if (saved.publishCity !== undefined) setPublishCity(saved.publishCity);
          if (saved.publishRegion !== undefined) setPublishRegion(saved.publishRegion);
          if (saved.publishDescription !== undefined) {
            setPublishDescription(saved.publishDescription);
          }
          if (saved.publishAcceptsExchange !== undefined) {
            setPublishAcceptsExchange(saved.publishAcceptsExchange);
          }
          if (saved.publishPackageCode) setPublishPackageCode(saved.publishPackageCode);
          if (saved.publishOrderId !== undefined) setPublishOrderId(saved.publishOrderId);
          if (saved.publishBranchId !== undefined) setPublishBranchId(saved.publishBranchId);
          if (saved.publishSellerId !== undefined) setPublishSellerId(saved.publishSellerId);
          if (saved.publishBackupSellerId !== undefined) {
            setPublishBackupSellerId(saved.publishBackupSellerId);
          }
          if (saved.publishStockCode !== undefined) setPublishStockCode(saved.publishStockCode);
          if (saved.publishMajorPrice !== undefined) {
            setPublishMajorPrice(saved.publishMajorPrice);
          }
          if (saved.publishCurrency) setPublishCurrency(saved.publishCurrency);
        } else {
          setInteriorColor("");
        }

        // Vai direto à etapa onde o rascunho parou (mantendo navegação livre pelo stepper)
        if (saved?.lastStep && [1, 2, 3, 4].includes(saved.lastStep)) {
          setCurrentStep(saved.lastStep);
        } else if (detail.draft.status === "ready") {
          setCurrentStep(3);
        } else {
          setCurrentStep(2);
        }
      }
      const selected = drafts.find((d) => d.id === draftId);
      if (selected?.vehicleId) {
        setSelectedVehicleId(selected.vehicleId);
      }
    } finally {
      setBusyAction(null);
    }
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (!file) return;
    if (
      captureStepCode !== "damages" &&
      (activeDetail?.assets ?? []).some((a) => a.captureStepCode === captureStepCode)
    ) {
      setPendingReplaceFile(file);
      setConfirmReplaceOpen(true);
      return;
    }
    void uploadFileImmediately(file, false);
  }

  async function runAutoDetectForAsset(asset: AutoStudioMediaAsset) {
    const rawVer = asset.versions.find((v) => v.versionKind === "original_private");
    if (!rawVer) return;
    const seq = ++adjustDetectSeqRef.current;
    setAdjustDetecting(true);
    setAdjustConfidence(null);
    setAdjustManual(false);
    try {
      const res = await detectLicensePlateInBrowser(
        `/api/autostudio/media/${encodeURIComponent(rawVer.id)}`
      );
      if (adjustDetectSeqRef.current !== seq) return;
      if (res.detected && res.bbox) {
        setAdjustPlateDetected(true);
        setAdjustBbox(res.bbox);
        setAdjustConfidence(res.confidence);
      } else {
        setAdjustPlateDetected(false);
        setAdjustBbox(null);
        setAdjustConfidence(0);
      }
    } catch {
      if (adjustDetectSeqRef.current !== seq) return;
      setAdjustPlateDetected(true);
      setAdjustBbox([...DEFAULT_MANUAL_PLATE_BBOX] as NormalizedBBox);
    } finally {
      if (adjustDetectSeqRef.current === seq) {
        setAdjustDetecting(false);
      }
    }
  }

  function handleSkipAdjustDetect() {
    adjustDetectSeqRef.current += 1;
    setAdjustDetecting(false);
    setAdjustPlateDetected(true);
    setAdjustBbox([...DEFAULT_MANUAL_PLATE_BBOX] as NormalizedBBox);
    setAdjustConfidence(0);
    setAdjustManual(true);
  }

  function handleCloseAdjustModal() {
    adjustDetectSeqRef.current += 1;
    setAdjustDetecting(false);
    setAdjustingAsset(null);
  }

  function handleOpenAdjustPlate(asset: AutoStudioMediaAsset) {
    adjustDetectSeqRef.current += 1;
    setAdjustDetecting(false);
    setAdjustingAsset(asset);
    setAdjustPlateDetected(asset.plateDetected);
    setAdjustConfidence(null);
    if (asset.plateBbox && asset.plateBbox.length === 4) {
      setAdjustBbox([
        asset.plateBbox[0] ?? 0.32,
        asset.plateBbox[1] ?? 0.56,
        asset.plateBbox[2] ?? 0.56,
        asset.plateBbox[3] ?? 0.66
      ]);
      setAdjustManual(true);
    } else {
      setAdjustBbox(null);
      setAdjustManual(false);
      void runAutoDetectForAsset(asset);
    }
  }

  async function handleSaveAdjustedPlate() {
    if (!activeDetail || !adjustingAsset) return;
    setBusyAction("adjust-plate");
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/autostudio/assets/${encodeURIComponent(adjustingAsset.id)}/plate`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            plateDetected: adjustPlateDetected,
            plateBbox: adjustPlateDetected && adjustBbox ? adjustBbox : null,
            autoApprove: true
          })
        }
      );
      const body = (await res.json().catch(() => null)) as {
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMessage(body?.detail?.message ?? "Falha ao atualizar tarja da placa.");
        return;
      }
      setAdjustingAsset(null);
      setMediaBust(Date.now());
      await refreshDraftState(activeDetail.draft.id);
      setStatusMessage("Tarja atualizada e foto anonimizada pronta para o anúncio.");
    } finally {
      setBusyAction(null);
    }
  }

  async function uploadFileImmediately(file: File, replaceExisting: boolean) {
    if (!activeDetail) return;
    const shouldDetectPlate = activeStep?.angleGroup === "exterior";
    setBusyAction("upload");
    setErrorMessage(null);
    setStatusMessage(
      shouldDetectPlate ? "Detectando placa e enviando foto..." : "Enviando foto..."
    );
    try {
      let detectedFlag = false;
      let detectedBbox: NormalizedBBox | null = null;
      if (shouldDetectPlate) {
        try {
          const det = await detectLicensePlateInBrowser(file);
          if (det.detected && det.bbox) {
            detectedFlag = true;
            detectedBbox = det.bbox;
          }
        } catch {
          detectedFlag = false;
          detectedBbox = null;
        }
      }

      const form = new FormData();
      form.append("file", file);
      form.append("draftId", activeDetail.draft.id);
      form.append("captureStepCode", captureStepCode);
      form.append("plateDetected", detectedFlag ? "true" : "false");
      if (detectedFlag && detectedBbox) {
        form.append("plateBboxJson", JSON.stringify(detectedBbox));
      }
      form.append("vehiclesOfferedForSale", "1");
      form.append("autoApprove", "true");
      if (replaceExisting) {
        form.append("replaceExisting", "true");
      }
      if (captureStepCode === "damages") {
        form.append("damageType", damageType);
        if (damageNotes.trim()) {
          form.append("damageNotes", damageNotes.trim());
        }
      }

      const res = await fetch("/api/autostudio/upload", {
        method: "POST",
        body: form
      });
      const body = (await res.json().catch(() => null)) as {
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMessage(body?.detail?.message ?? "Falha ao enviar foto validada.");
        return;
      }
      if (captureStepCode === "damages") {
        setDamageNotes("");
      } else {
        const coveredAfter = new Set([
          ...(activeDetail.assets ?? []).map((a) => a.captureStepCode),
          captureStepCode
        ]);
        const nextRequired = captureSteps.find(
          (s) => s.code !== "damages" && s.isRequired && !coveredAfter.has(s.code)
        );
        const nextOptional = captureSteps.find(
          (s) => s.code !== "damages" && !coveredAfter.has(s.code)
        );
        const nextStep = nextRequired ?? nextOptional;
        if (nextStep) {
          setCaptureStepCode(nextStep.code);
        }
      }
      await refreshDraftState(activeDetail.draft.id);
      setStatusMessage(
        replaceExisting
          ? "Foto substituída e pronta para o anúncio."
          : "Foto enviada e pronta para o anúncio."
      );
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setPendingReplaceFile(null);
      setConfirmReplaceOpen(false);
      setBusyAction(null);
    }
  }

  async function handleDeleteAsset(assetId: string) {
    if (!activeDetail) return;
    setBusyAction(`delete-asset-${assetId}`);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/autostudio/assets/${encodeURIComponent(assetId)}`, {
        method: "DELETE"
      });
      const body = (await res.json().catch(() => null)) as {
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMessage(body?.detail?.message ?? "Falha ao excluir foto.");
        return;
      }
      setQuote(null);
      await refreshDraftState(activeDetail.draft.id);
      setStatusMessage("Foto excluída com sucesso.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleQuoteShowroom() {
    const primaryAsset =
      activeDetail?.assets.find((a) => a.captureStepCode !== "damages") ?? activeDetail?.assets[0];
    if (!activeDetail || !primaryAsset) return;
    setBusyAction("quote");
    setErrorMessage(null);
    try {
      const res = await fetch("/api/autostudio/jobs/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: activeDetail.draft.id,
          mediaAssetId: primaryAsset.id,
          jobType: "showroom_compose",
          templateId: selectedTemplateId
        })
      });
      const body = (await res.json().catch(() => null)) as
        | (QuotePreview & { detail?: { message?: string } })
        | null;
      if (!res.ok || !body) {
        setErrorMessage(body?.detail?.message ?? "Erro ao consultar orçamento em créditos.");
        return;
      }
      setQuote(body);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRunShowroom() {
    const primaryAsset =
      activeDetail?.assets.find((a) => a.captureStepCode !== "damages") ?? activeDetail?.assets[0];
    if (!activeDetail || !primaryAsset) return;
    setBusyAction("run-showroom");
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const createRes = await fetch("/api/autostudio/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: activeDetail.draft.id,
          mediaAssetId: primaryAsset.id,
          jobType: "showroom_compose",
          templateId: selectedTemplateId,
          idempotencyKey: `sell-${activeDetail.draft.id}-${selectedTemplateId}-${Date.now()}`,
          simulateFailure: false
        })
      });
      const job = (await createRes.json().catch(() => null)) as {
        id?: string;
        detail?: { message?: string };
      } | null;
      if (!createRes.ok || !job?.id) {
        setErrorMessage(job?.detail?.message ?? "Não foi possível reservar créditos para o showroom.");
        return;
      }

      await fetch(`/api/autostudio/jobs/${encodeURIComponent(job.id)}/run`, {
        method: "POST"
      });
      await refreshDraftState(activeDetail.draft.id);
      setQuote(null);
      setStatusMessage("Showroom virtual gerado preservando 100% da carroceria real.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleAdvanceToStep3() {
    if (!activeDetail) return;
    if (pendingApprovalIds.length > 0) {
      const ok = await handleApprovalDecision(pendingApprovalIds, "approved");
      if (!ok) return;
    }
    goToStep(3);
  }

  async function handleApprovalDecision(
    versionIds: string[],
    decision: "approved" | "rejected"
  ): Promise<boolean> {
    if (!activeDetail || versionIds.length === 0) return false;
    setBusyAction(`approval-${decision}`);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/autostudio/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: activeDetail.draft.id,
          mediaVersionIds: versionIds,
          decision
        })
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as {
          detail?: { message?: string };
        } | null;
        setErrorMessage(err?.detail?.message ?? "Erro ao registrar aprovação.");
        return false;
      }
      await refreshDraftState(activeDetail.draft.id);
      setStatusMessage(
        decision === "approved"
          ? "Fotos liberadas! Rascunho pronto para contratação e publicação."
          : "Versão rejeitada pelo anunciante."
      );
      return true;
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGeneratePresaleReport() {
    if (!activeDetail) return;
    setBusyAction("presale");
    setErrorMessage(null);
    try {
      const res = await fetch(
        `/api/autostudio/presale/${encodeURIComponent(activeDetail.draft.id)}`,
        { method: "POST" }
      );
      if (!res.ok) {
        setErrorMessage("Não foi possível gerar o relatório pré-venda.");
        return;
      }
      await refreshDraftState(activeDetail.draft.id);
      setShowPresaleDrawer(true);
      setStatusMessage("Relatório pré-venda atualizado com amostra real e transparência.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUpdateRecommendation(recId: string, status: string) {
    if (!activeDetail) return;
    setBusyAction(`rec-${recId}`);
    try {
      const res = await fetch(
        `/api/autostudio/presale/recommendations/${encodeURIComponent(recId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status })
        }
      );
      if (res.ok) {
        await refreshDraftState(activeDetail.draft.id);
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSandboxCheckout(
    targetType: "subscription" | "publication_order" | "credit_topup",
    code: string
  ) {
    setBusyAction(`checkout-${code}`);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/commercial/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          code,
          idempotencyKey: `sell-${targetType}-${code}-${Date.now()}`,
          autoConfirmSandbox: true
        })
      });
      const data = (await res.json().catch(() => null)) as {
        targetId?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMessage(data?.detail?.message ?? "Falha ao ativar item sandbox.");
        return;
      }

      if (targetType === "publication_order" && data?.targetId) {
        setPublishOrderId(data.targetId);
        setPublishPackageCode(code);
      }
      await refreshCommercial();
      if (activeDetail) {
        await refreshDraftState(activeDetail.draft.id);
      }
      setStatusMessage(
        targetType === "publication_order"
          ? "Pacote sandbox ativado! A vigência começará somente quando você publicar."
          : "Assinatura / recarga sandbox confirmada."
      );
    } finally {
      setBusyAction(null);
    }
  }

  function handleOpenReviewPreview(event: FormEvent) {
    event.preventDefault();
    if (!activeDetail) return;
    if (isActiveVehicleMissingIdentifier) {
      setErrorMessage(
        "Informe e valide o VIN / Chassi da unidade física antes de concluir e publicar o anúncio."
      );
      return;
    }
    if (!parsedPublishMinor) {
      setErrorMessage("Informe um preço válido maior que zero.");
      return;
    }
    setErrorMessage(null);
    setPreviewOpen(true);
  }

  async function handleToggleNoDamages(checked: boolean) {
    if (!activeDetail) return;
    setBusyAction("no-damages");
    setErrorMessage(null);
    try {
      const res = await fetch(
        `/api/autostudio/drafts/${encodeURIComponent(activeDetail.draft.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ noDamagesDeclared: checked })
        }
      );
      const body = (await res.json().catch(() => null)) as {
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMessage(body?.detail?.message ?? "Falha ao atualizar declaração de avarias.");
        return;
      }
      await refreshDraftState(activeDetail.draft.id);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUpdateTireCondition(
    position: "front" | "rear",
    value: TireConditionCode | ""
  ) {
    if (!activeDetail) return;
    setBusyAction(`tires-${position}`);
    setErrorMessage(null);
    try {
      const payload =
        position === "front"
          ? { frontTiresCondition: value || null }
          : { rearTiresCondition: value || null };
      const res = await fetch(
        `/api/autostudio/drafts/${encodeURIComponent(activeDetail.draft.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        }
      );
      if (!res.ok) {
        setErrorMessage("Falha ao salvar estado dos pneus.");
        return;
      }
      await refreshDraftState(activeDetail.draft.id);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleUploadDamagePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (!file || !activeDetail) return;
    setBusyAction("upload-damage");
    setErrorMessage(null);
    setStatusMessage("Enviando foto de avaria...");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("draftId", activeDetail.draft.id);
      form.append("captureStepCode", "damages");
      // Sem detecção automática de placa em avarias (upload instantâneo)
      form.append("plateDetected", "false");
      form.append("vehiclesOfferedForSale", "1");
      form.append("autoApprove", "true");
      form.append("damageType", damageType);
      if (damageNotes.trim()) {
        form.append("damageNotes", damageNotes.trim().slice(0, MAX_DAMAGE_NOTES_LEN));
      }
      const res = await fetch("/api/autostudio/upload", {
        method: "POST",
        body: form
      });
      const body = (await res.json().catch(() => null)) as {
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMessage(body?.detail?.message ?? "Falha ao enviar foto de avaria.");
        return;
      }
      setDamageNotes("");
      await refreshDraftState(activeDetail.draft.id);
      setStatusMessage("Foto de avaria enviada na área de transparência.");
    } finally {
      if (damageFileInputRef.current) damageFileInputRef.current.value = "";
      setBusyAction(null);
    }
  }

  function handleOpenEditDamage(asset: AutoStudioMediaAsset) {
    setEditingDamageAsset(asset);
    setEditDamageType((asset.damageType as DamageTypeCode) || "scratch");
    setEditDamageNotes(asset.damageNotes ?? "");
    setEditDamageMarkers(asset.damageMarkers ? [...asset.damageMarkers] : []);
  }

  async function handleSaveEditedDamage() {
    if (!activeDetail || !editingDamageAsset) return;
    setBusyAction("save-damage");
    setErrorMessage(null);
    try {
      const res = await fetch(
        `/api/autostudio/assets/${encodeURIComponent(editingDamageAsset.id)}/damage`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            damageType: editDamageType,
            damageNotes: editDamageNotes.trim() || null,
            damageMarkers: editDamageMarkers
          })
        }
      );
      const body = (await res.json().catch(() => null)) as {
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMessage(body?.detail?.message ?? "Falha ao salvar nota e marcações da avaria.");
        return;
      }
      setEditingDamageAsset(null);
      await refreshDraftState(activeDetail.draft.id);
      setStatusMessage("Nota e marcações da avaria salvas.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleConfirmPublishFromPreview() {
    if (!activeDetail) return;
    if (isActiveVehicleMissingIdentifier) {
      setErrorMessage(
        "Informe e valide o VIN / Chassi da unidade física antes de concluir e publicar o anúncio."
      );
      return;
    }
    if (!parsedPublishMinor) {
      setErrorMessage("Informe um preço válido maior que zero.");
      return;
    }
    setBusyAction("publish");
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      if (pendingApprovalIds.length > 0) {
        const ok = await handleApprovalDecision(pendingApprovalIds, "approved");
        if (!ok) return;
      }
      const res = await fetch("/api/marketplace/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: activeDetail.draft.id,
          packageCode: publishPackageCode,
          publicationOrderId: publishOrderId || null,
          idempotencyKey: `pub-${activeDetail.draft.id}`,
          amountMinor: parsedPublishMinor,
          currencyCode: publishCurrency,
          countryCode: publishCountry,
          regionLabel: publishRegion.trim() || "Centro",
          city: publishCity.trim() || "São Paulo",
          description: publishDescription.trim(),
          acceptsExchange: publishAcceptsExchange,
          branchId: publishBranchId || null,
          responsibleSellerId: publishSellerId || null,
          backupSellerId: publishBackupSellerId || null,
          stockCode: publishStockCode.trim() || null,
          noDamagesDeclared: Boolean(activeDetail.draft.noDamagesDeclared),
          frontTiresCondition: activeDetail.draft.frontTiresCondition ?? null,
          rearTiresCondition: activeDetail.draft.rearTiresCondition ?? null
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
      await Promise.all([
        refreshDraftState(activeDetail.draft.id),
        refreshCommercial(),
        refreshMyListings()
      ]);
      setStatusMessage(tSell("publishedSuccess"));
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSaveThreshold(event: FormEvent) {
    event.preventDefault();
    if (!publishedListingId) return;
    setBusyAction("threshold");
    setErrorMessage(null);
    try {
      const thresholdMinor = thresholdMajorPrice.trim()
        ? parseMajorToMinorCurrency(thresholdMajorPrice, publishCurrency)
        : null;
      const res = await fetch(
        `/api/commercial/listings/${encodeURIComponent(publishedListingId)}/threshold`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            offersEnabled,
            minInterestingAmountMinor: thresholdMinor,
            currencyCode: publishCurrency
          })
        }
      );
      if (!res.ok) {
        setErrorMessage("Erro ao salvar limiar privado da Mesa de Negócios.");
        return;
      }
      setThresholdSaved(true);
      setStatusMessage("Limiar privado da Mesa de Negócios salvo (nunca exibido ao comprador).");
    } finally {
      setBusyAction(null);
    }
  }

  function handleResetForNewListing() {
    setActiveDetail(null);
    setPublishedListingId(null);
    setThresholdSaved(false);
    setQuote(null);
    setDraftTitle("Anúncio AutoPlatform");
    setDraftMajorPrice("");
    setInteriorColor("");
    setCurrentStep(1);
    setStatusMessage(null);
    setErrorMessage(null);
  }

  async function handleConfirmDeleteDraft() {
    if (!draftToDelete) return;
    setBusyAction("delete-draft");
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(
        `/api/autostudio/drafts/${encodeURIComponent(draftToDelete.id)}`,
        { method: "DELETE" }
      );
      const body = (await res.json().catch(() => null)) as {
        deletedVehicle?: boolean;
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMessage(body?.detail?.message ?? "Não foi possível apagar o rascunho.");
        return;
      }
      const deletedId = draftToDelete.id;
      setDraftToDelete(null);

      const draftsRes = await fetch("/api/autostudio/drafts", { cache: "no-store" });
      const nextDrafts = draftsRes.ok
        ? ((await draftsRes.json()) as AutoStudioDraftSummary[])
        : drafts.filter((d) => d.id !== deletedId);
      setDrafts(nextDrafts);
      await refreshVehicles();

      if (activeDetail?.draft.id === deletedId) {
        handleResetForNewListing();
      }
      setStatusMessage(
        body?.deletedVehicle
          ? "Rascunho, fotos e veículo sem outro anúncio foram apagados."
          : "Rascunho e fotos apagados (o veículo foi mantido pois possui outro vínculo)."
      );
    } finally {
      setBusyAction(null);
    }
  }

  const step1Done = Boolean(effectiveSeller && activeDetail);
  const step2Done =
    step1Done &&
    (activeDetail?.draft.status === "ready" || activeDetail?.draft.status === "published");
  const step3Done =
    step2Done && (hasCommercialCoverage || activeDetail?.draft.status === "published");
  const step4Done =
    step3Done && (Boolean(publishedListingId) || activeDetail?.draft.status === "published");

  const stepsMeta: Array<{
    step: WizardStep;
    label: string;
    completed: boolean;
  }> = [
    { step: 1, label: tSell("step1Title"), completed: step1Done },
    { step: 2, label: tSell("step2Title"), completed: step2Done },
    { step: 3, label: tSell("step3Title"), completed: step3Done },
    { step: 4, label: tSell("step4Title"), completed: step4Done }
  ];

  const compatiblePlans = useMemo(() => {
    if (!isProOrDealer) return [];
    const target = effectiveSeller === "dealer" ? "dealer" : "independent_pro";
    return catalog.plans.filter((p) => p.targetProfileType === target);
  }, [catalog.plans, effectiveSeller, isProOrDealer]);

  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      {/* Cabeçalho e Stepper */}
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-3xl space-y-2">
            <Badge variant="accent">{tSell("badge")}</Badge>
            <h1 className="text-2xl font-bold text-[#F4F5F7]">{tSell("title")}</h1>
            <p className="text-sm text-[#969DA6]">{tSell("subtitle")}</p>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span
                data-testid="sell-active-profile-pill"
                className="text-[#969DA6]"
              >
                Anunciando como:{" "}
                <strong className="text-[#F4F5F7]">
                  {(() => {
                    const opt = SELLER_PROFILE_OPTIONS.find(
                      (o) => o.type === (effectiveSeller ?? "private_seller")
                    );
                    return isEs ? opt?.titleEs : opt?.titlePt;
                  })()}
                </strong>
              </span>
              <span className="text-[#363B42]">|</span>
              <Link href="/app" className="text-[#FF9140] hover:underline">
                Gerenciar perfis em Minha Conta →
              </Link>
              <span className="text-[#363B42]">|</span>
              <Link href="/app/autostudio" className="text-[#FF9140] hover:underline">
                {tSell("advancedStudioLink")}
              </Link>
              <span className="text-[#363B42]">|</span>
              <Link href="/app/commercial" className="text-[#FF9140] hover:underline">
                {tSell("commercialHubLink")}
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {credits ? (
                <div
                  data-testid="sell-credits-pill"
                  className="flex items-center gap-2 rounded-lg border border-[#363B42] bg-[#282C31] px-3 py-1.5 text-xs tabular-nums"
                >
                  <Coins className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                  <span className="text-[#969DA6]">Créditos IA:</span>
                  <strong className="text-[#F4F5F7]">{credits.availableCredits} disp.</strong>
                </div>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResetForNewListing}
                data-testid="sell-new-listing-btn"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {tSell("newListingBtn")}
              </Button>
              {activeDetail && activeDetail.draft.status !== "published" ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setDraftToDelete({
                      id: activeDetail.draft.id,
                      title: activeDetail.draft.title
                    })
                  }
                  data-testid="sell-delete-active-draft-btn"
                  className="border-rose-500/40 text-rose-300 hover:border-rose-400 hover:text-rose-200"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Apagar rascunho
                </Button>
              ) : null}
            </div>
          </div>
        </div>

        {/* Seletor rápido para retomar rascunho existente */}
        {drafts.length > 0 ? (
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#363B42] pt-4 text-xs">
            <span className="font-medium text-[#969DA6]">Retomar rascunho:</span>
            {drafts.slice(0, 5).map((d) => {
              const isActive = activeDetail?.draft.id === d.id;
              return (
                <div
                  key={d.id}
                  className={`inline-flex items-center gap-1 rounded-full border pl-3 pr-1.5 py-1 transition ${
                    isActive
                      ? "border-[#FF6B00] bg-[#FF6B00]/15 text-[#FF9140]"
                      : "border-[#363B42] bg-[#282C31] text-[#F4F5F7] hover:border-[#969DA6]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void handleSelectExistingDraft(d.id)}
                    data-testid={`sell-draft-chip-${d.id}`}
                    className="inline-flex items-center gap-1.5 pr-1 focus-visible:outline-none"
                  >
                    <span className="max-w-[160px] truncate">{d.title}</span>
                    <span className="text-[10px] opacity-80">({d.status})</span>
                  </button>
                  {d.status !== "published" ? (
                    <button
                      type="button"
                      onClick={() => setDraftToDelete({ id: d.id, title: d.title })}
                      aria-label={`Apagar rascunho ${d.title}`}
                      title={`Apagar rascunho ${d.title}`}
                      data-testid={`sell-delete-draft-chip-${d.id}`}
                      className="flex h-4 w-4 items-center justify-center rounded-full text-current opacity-70 transition hover:bg-rose-500/20 hover:text-rose-300 hover:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rose-400"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Stepper visual de 4 passos */}
        <nav aria-label="Etapas do anúncio" className="mt-5 grid grid-cols-2 gap-2 lg:grid-cols-4">
          {stepsMeta.map((item) => {
            const isCurrent = currentStep === item.step;
            return (
              <button
                key={item.step}
                type="button"
                onClick={() => goToStep(item.step)}
                data-testid={`sell-step-${item.step}`}
                aria-current={isCurrent ? "step" : undefined}
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] ${
                  isCurrent
                    ? "border-[#FF6B00] bg-[#FF6B00]/15 text-[#FF9140]"
                    : item.completed
                      ? "border-emerald-500/40 bg-emerald-950/20 text-emerald-200"
                      : "border-[#363B42] bg-[#282C31] text-[#969DA6] hover:text-[#F4F5F7]"
                }`}
              >
                <span className="truncate">{item.label}</span>
                {item.completed ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0 opacity-60" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </nav>

        {statusMessage ? (
          <p
            role="status"
            data-testid="sell-status-msg"
            className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200"
          >
            {statusMessage}
          </p>
        ) : null}
        {errorMessage ? (
          <p
            role="alert"
            data-testid="sell-error-msg"
            className="mt-4 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
          >
            {errorMessage}
          </p>
        ) : null}
      </section>

      {/* PASSO 1 — Veículo Físico e Rascunho */}
      {currentStep === 1 ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <CarFront className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                      Unidade Física do Veículo
                    </CardTitle>
                    <CardDescription>
                      Veículo físico permanente (separado do anúncio; VIN/chassi protegido).
                    </CardDescription>
                  </div>
                  {vehicles.length > 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setShowNewVehicleForm((prev) => !prev)}
                      data-testid="sell-toggle-new-vehicle"
                    >
                      {showNewVehicleForm ? "Usar veículo salvo" : "+ Cadastrar novo"}
                    </Button>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {vehicles.length > 0 && !showNewVehicleForm ? (
                  <div className="space-y-4">
                    <Select
                      label="Selecione uma unidade física da conta"
                      value={selectedVehicleId}
                      onChange={(e) => setSelectedVehicleId(e.target.value)}
                      data-testid="sell-vehicle-select"
                      options={vehicles.map((v) => ({
                        value: v.id,
                        label: `${v.configurationSummary ?? "Unidade"} · ${v.modelYear} · ${v.maskedIdentifier}`
                      }))}
                    />
                    <InteriorColorSelector
                      label={isEs ? "Color del interior" : "Cor do interior"}
                      value={interiorColor}
                      onChange={setInteriorColor}
                      locale={locale}
                      testId="sell-veh-interior-color-select"
                    />
                  </div>
                ) : (
                  <div className="space-y-3">
                    <Select
                      label={tVeh("configLabel")}
                      value={vehConfigId}
                      onChange={(e) => setVehConfigId(e.target.value)}
                      data-testid="sell-veh-config-select"
                      options={[
                        { value: "", label: tVeh("noConfigOption") },
                        ...configurations.map((c) => ({
                          value: c.id,
                          label: `${c.makeName} ${c.modelName} ${c.trimName} (${c.marketCode} · ${c.modelYear})`
                        }))
                      ]}
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        label={tVeh("manufactureYearLabel")}
                        type="number"
                        required
                        value={vehMfgYear}
                        onChange={(e) => setVehMfgYear(e.target.value)}
                      />
                      <Input
                        label={tVeh("modelYearLabel")}
                        type="number"
                        required
                        value={vehModelYear}
                        onChange={(e) => setVehModelYear(e.target.value)}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <Select
                        label={tVeh("originMarketLabel")}
                        value={vehOriginMarket}
                        onChange={(e) => setVehOriginMarket(e.target.value)}
                        options={[
                          { value: "BR", label: "Brasil (BR)" },
                          { value: "PY", label: "Paraguay (PY)" },
                          { value: "JP", label: "Japan JDM (JP)" }
                        ]}
                      />
                      <Select
                        label={tVeh("saleCountryLabel")}
                        value={vehSaleCountry}
                        onChange={(e) => setVehSaleCountry(e.target.value)}
                        options={[
                          { value: "BR", label: "Brasil (BR)" },
                          { value: "PY", label: "Paraguay (PY)" }
                        ]}
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <Select
                        label={tVeh("steeringLabel")}
                        value={vehSteering}
                        onChange={(e) => setVehSteering(e.target.value)}
                        options={[
                          { value: "LHD", label: "LHD (Esquerda)" },
                          { value: "RHD", label: "RHD (Direita)" }
                        ]}
                      />
                      <Select
                        label={tVeh("conversionLabel")}
                        value={vehConversion}
                        onChange={(e) => setVehConversion(e.target.value)}
                        options={[
                          { value: "original", label: tVeh("conversionOriginal") },
                          { value: "converted_documented", label: tVeh("conversionDocumented") },
                          { value: "converted_unverified", label: tVeh("conversionUnverified") }
                        ]}
                      />
                    </div>
                    <Select
                      label={tVeh("identifierTypeLabel")}
                      value={vehIdType}
                      onChange={(e) => setVehIdType(e.target.value)}
                      data-testid="sell-veh-id-type-select"
                      options={[
                        { value: "vin_iso17", label: "VIN ISO-17 (17 chars)" },
                        { value: "chassis_jdm", label: "Chassi JDM (ex.: NZE161-7012345)" },
                        { value: "chassis_non_standard", label: "Chassi não padronizado" }
                      ]}
                    />
                    <div className="space-y-1">
                      <Input
                        label={tVeh("identifierValueLabel")}
                        placeholder="9BWZZZ377VT004251"
                        value={vehIdValue}
                        onChange={(e) => setVehIdValue(e.target.value)}
                        data-testid="sell-veh-id-value-input"
                      />
                      <p className="text-[11px] text-[#969DA6]">
                        {tVeh("identifierOptionalHint")}
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <ExteriorColorSelector
                        label={tVeh("colorLabel")}
                        value={vehColor}
                        onChange={setVehColor}
                        locale={locale}
                        testId="sell-veh-color-select"
                      />
                      <Input
                        label={tVeh("odometerLabel")}
                        type="number"
                        required
                        min={0}
                        max={2000000}
                        step={1}
                        placeholder="Ex.: 45000"
                        value={vehOdometer}
                        onChange={(e) => setVehOdometer(e.target.value)}
                        data-testid="sell-veh-odometer-input"
                      />
                    </div>
                    <InteriorColorSelector
                      label={isEs ? "Color del interior" : "Cor do interior"}
                      value={interiorColor}
                      onChange={setInteriorColor}
                      locale={locale}
                      testId="sell-veh-interior-color-select"
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Dados do Rascunho */}
          <Card className="self-start">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                Dados Iniciais do Anúncio (Rascunho AutoStudio)
              </CardTitle>
              <CardDescription>
                Informe um título comercial e o preço pretendido em valor normal (sem precisar
                converter para centavos).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleCreateDraftAndContinue} className="space-y-4">
                <Input
                  label="Título do anúncio"
                  required
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  data-testid="sell-draft-title-input"
                />

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label="Preço pretendido"
                    type="text"
                    inputMode="decimal"
                    placeholder={draftCurrency === "PYG" ? "115000000" : "148000"}
                    value={draftMajorPrice}
                    onChange={(e) => setDraftMajorPrice(e.target.value)}
                    data-testid="sell-draft-price-input"
                  />
                  <Select
                    label="Moeda original"
                    value={draftCurrency}
                    onChange={(e) =>
                      setDraftCurrency(e.target.value as "BRL" | "PYG" | "USD")
                    }
                    data-testid="sell-draft-currency-select"
                    options={[
                      { value: "BRL", label: "BRL (R$)" },
                      { value: "PYG", label: "PYG (₲)" },
                      { value: "USD", label: "USD ($)" }
                    ]}
                  />
                </div>

                {parsedDraftMinor ? (
                  <p className="text-xs text-[#969DA6] tabular-nums">
                    Valor formatado:{" "}
                    <strong className="text-[#FF9140]">
                      {formatMinorCurrency(parsedDraftMinor, draftCurrency, locale)}
                    </strong>
                  </p>
                ) : null}

                {errorMessage && currentStep === 1 ? (
                  <p
                    role="alert"
                    className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
                  >
                    {errorMessage}
                  </p>
                ) : null}

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  disabled={!canSubmitDraft}
                  loading={busyAction === "create-draft"}
                  data-testid="sell-create-draft-btn"
                >
                  {activeDetail && activeDetail.draft.status !== "published"
                    ? "Salvar alterações e ir para Fotos →"
                    : "Criar rascunho e ir para Fotos →"}
                </Button>

                {draftBlockers.length > 0 ? (
                  <div
                    data-testid="sell-draft-blocker-hint"
                    className="rounded-lg border border-amber-500/40 bg-amber-950/20 px-3 py-2 text-xs text-amber-200"
                  >
                    <p className="font-semibold">Para avançar, falta:</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {draftBlockers.map((reason) => (
                        <li key={reason}>{reason}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* PASSO 2 — Fotos Guiadas, Showroom Virtual, Aprovação & Pré-Venda */}
      {currentStep === 2 ? (
        <div className="space-y-6">
          {!activeDetail ? (
            <Card>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 py-6 text-xs">
                <span className="text-[#969DA6]">
                  Selecione ou crie um rascunho no Passo 1 para iniciar o envio de fotos.
                </span>
                <Button type="button" variant="primary" size="sm" onClick={() => goToStep(1)}>
                  Voltar ao Passo 1
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* Upload Guiado */}
              <Card className="self-start">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Camera className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                    {tStudio("captureTitle")}
                  </CardTitle>
                  <CardDescription>
                    {vehicleCaptureSteps.filter((s) => uploadedStepCodes.has(s.code)).length} /{" "}
                    {vehicleCaptureSteps.length} ângulos registrados · carroceria 100% preservada
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="space-y-3">
                    <Select
                      label={tStudio("stepLabel")}
                      value={captureStepCode}
                      onChange={(e) => setCaptureStepCode(e.target.value)}
                      data-testid="sell-capture-step-select"
                      options={vehicleCaptureSteps.map((step) => {
                        const count = stepCounts.get(step.code) ?? 0;
                        const prefix = count > 0 ? "✓ " : "";
                        const suffix = step.isRequired ? "*" : "(opc.)";
                        return {
                          value: step.code,
                          label: `${prefix}${step.sortOrder}. ${isEs ? step.titleEs : step.titlePt} ${suffix}`
                        };
                      })}
                    />
                    {activeStep ? (
                      <p className="rounded-lg border border-[#363B42] bg-[#1C1F23] p-2.5 text-xs text-[#969DA6]">
                        {isEs ? activeStep.guideEs : activeStep.guidePt}
                      </p>
                    ) : null}
                    {selectedStepHasPhoto ? (
                      <p className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Este ângulo já possui foto enviada. Ao enviar uma nova imagem, será pedida
                          confirmação para substituir a anterior.
                        </span>
                      </p>
                    ) : null}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="sell-file-input"
                        className="block text-xs font-medium text-[#F4F5F7]"
                      >
                        Arquivo de foto (JPEG / PNG / WEBP)
                      </label>
                      <input
                        ref={fileInputRef}
                        id="sell-file-input"
                        data-testid="sell-file-input"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={busyAction === "upload"}
                        onChange={handleFileChange}
                        className="block w-full max-w-full min-w-0 rounded-lg border border-[#363B42] bg-[#1C1F23] px-3 py-2 text-xs text-[#F4F5F7] file:mr-3 file:rounded file:border-0 file:bg-[#FF6B00] file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-[#121416] disabled:opacity-50"
                      />
                    </div>
                    <p className="text-[11px] leading-relaxed text-[#969DA6]">
                      {busyAction === "upload"
                        ? "Processando e enviando foto..."
                        : activeStep?.angleGroup === "exterior"
                          ? "Envio imediato ao selecionar a foto: a placa é detectada automaticamente e você pode ajustar a tarja depois no card."
                          : "Envio imediato ao selecionar a foto (sem detecção de placa para ângulos internos, detalhes e avarias)."}
                    </p>
                  </div>
                </CardContent>
              </Card>

              {/* Showroom + Aprovação Antes/Depois */}
              <div className="space-y-6 lg:col-span-2">
                <Card>
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <CardTitle className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                        Cenário Virtual (Opcional)
                      </CardTitle>
                      <Badge variant="warning">Em breve</Badge>
                    </div>
                    <CardDescription>
                      Novo motor neural de Estúdio Virtual em atualização. Os 9 cenários abaixo
                      voltarão em breve; publique normalmente usando suas fotos originais
                      anonimizadas.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                      {templates.map((tpl) => {
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            disabled
                            aria-disabled="true"
                            data-testid={`sell-template-${tpl.slug}`}
                            className="cursor-not-allowed select-none rounded-lg border border-[#363B42] bg-[#1C1F23] p-2.5 text-left opacity-45"
                          >
                            <div
                              className="mb-1.5 h-7 w-full rounded"
                              style={{
                                background: `linear-gradient(180deg, ${tpl.paletteTopHex} 0%, ${tpl.paletteBottomHex} 62%, ${tpl.floorHex} 100%)`
                              }}
                            />
                            <p className="text-xs font-semibold text-[#F4F5F7]">
                              {isEs ? tpl.nameEs : tpl.namePt}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-[#363B42] pt-3">
                      <Button
                        type="button"
                        variant="secondary"
                        disabled
                        data-testid="sell-quote-btn"
                      >
                        {tStudio("quoteBtn")}
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        disabled
                        data-testid="sell-run-showroom-btn"
                      >
                        {tStudio("runShowroomBtn")}
                      </Button>
                    </div>

                    {quote ? (
                      <div
                        data-testid="sell-quote-panel"
                        className="rounded-lg border border-[#FF6B00]/50 bg-[#1C1F23] p-3 text-xs"
                      >
                        <p className="font-semibold text-[#F4F5F7]">{quote.notice}</p>
                        <p className="mt-1 text-[#969DA6] tabular-nums">
                          Custo:{" "}
                          <strong className="text-[#FF9140]">
                            {quote.quotedCredits} crédito(s)
                          </strong>{" "}
                          · Disponível agora: {quote.availableCredits}
                        </p>
                      </div>
                    ) : null}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <ImageIcon className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                        Fotos Públicas do Anúncio
                      </CardTitle>
                      <CardDescription>
                        As fotos enviadas já ficam prontas para publicação. Use &ldquo;Ajustar
                        tarja&rdquo; caso precise corrigir a ocultação da placa.
                      </CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {regularPublicVersions.length === 0 ? (
                      <p className="text-xs text-[#969DA6]">
                        Envie uma foto ao lado para visualizar a versão pública anonimizada.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {regularPublicVersions.map((ver, idx) => {
                          const parentAsset = activeDetail?.assets.find(
                            (a) => a.id === ver.mediaAssetId
                          );
                          const stepMeta = captureSteps.find(
                            (s) => s.code === parentAsset?.captureStepCode
                          );
                          const isDamage = parentAsset?.captureStepCode === "damages";
                          return (
                          <div
                            key={ver.id}
                            className={`space-y-2 rounded-lg border bg-[#1C1F23] p-3 ${
                              isDamage ? "border-amber-500/40" : "border-[#363B42]"
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant={ver.isVirtualEnvironment ? "accent" : "default"}>
                                {ver.isVirtualEnvironment
                                  ? "Ambiente virtual"
                                  : "Original anonimizada"}
                              </Badge>
                              {isDamage ? (
                                <Badge variant="warning">
                                  Avaria: {getDamageTypeLabel(parentAsset?.damageType, isEs)}
                                </Badge>
                              ) : null}
                            </div>
                            {stepMeta ? (
                              <p className="text-[11px] font-medium text-[#F4F5F7]">
                                {stepMeta.sortOrder}. {isEs ? stepMeta.titleEs : stepMeta.titlePt}
                              </p>
                            ) : null}
                            <div className="group relative aspect-[16/10] w-full overflow-hidden rounded-md bg-[#121416]">
                              <Image
                                src={`/api/autostudio/media/${encodeURIComponent(ver.id)}${mediaBust ? `?t=${mediaBust}` : ""}`}
                                alt={
                                  ver.isVirtualEnvironment
                                    ? "Showroom virtual do veículo"
                                    : "Original anonimizada do veículo"
                                }
                                fill
                                unoptimized
                                onClick={() => setLightboxIndex(idx)}
                                className="cursor-zoom-in object-contain"
                              />
                              <button
                                type="button"
                                onClick={() => setLightboxIndex(idx)}
                                aria-label="Ver foto em tamanho real"
                                title="Ver em tamanho real"
                                data-testid={`sell-expand-photo-${ver.id}`}
                                className="absolute right-2 top-2 inline-flex min-h-8 min-w-8 items-center justify-center rounded-md border border-white/15 bg-black/70 text-[#F4F5F7] transition hover:border-[#FF9140] hover:text-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
                              >
                                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                            {isDamage && parentAsset?.damageNotes ? (
                              <p className="rounded bg-[#282C31] px-2.5 py-1.5 text-[11px] text-amber-200">
                                {parentAsset.damageNotes}
                              </p>
                            ) : null}
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#969DA6] tabular-nums">
                              <span>
                                Preservação:{" "}
                                <strong className="text-[#F4F5F7]">
                                  {(ver.vehiclePreservationScore / 100).toFixed(2)}%
                                </strong>
                              </span>
                              <span>
                                Placa oculta:{" "}
                                <strong className="text-[#F4F5F7]">
                                  {ver.plateAnonymized ? "Sim" : "Não"}
                                </strong>
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {parentAsset ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleOpenAdjustPlate(parentAsset)}
                                  data-testid={
                                    ver.isVirtualEnvironment
                                      ? `sell-adjust-plate-showroom-${ver.mediaAssetId}`
                                      : `sell-adjust-plate-${ver.mediaAssetId}`
                                  }
                                >
                                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                                  Ajustar tarja
                                </Button>
                              ) : null}
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                loading={busyAction === `delete-asset-${ver.mediaAssetId}`}
                                onClick={() => void handleDeleteAsset(ver.mediaAssetId)}
                                data-testid={`sell-delete-asset-${ver.mediaAssetId}`}
                                className="text-red-400 hover:text-red-300"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Excluir foto
                              </Button>
                            </div>
                          </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Relatório Pré-Venda opcional & Moderação */}
                    <div className="rounded-lg border border-[#363B42] bg-[#1C1F23] p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-2 font-semibold text-[#F4F5F7]">
                          <FileCheck2 className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                          Relatório Pré-Venda F1 (Opcional)
                        </span>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            loading={busyAction === "presale"}
                            onClick={() => void handleGeneratePresaleReport()}
                            data-testid="sell-presale-btn"
                          >
                            {activeDetail.latestPresaleReport
                              ? "Atualizar relatório"
                              : tStudio("generateReportBtn")}
                          </Button>
                          {activeDetail.latestPresaleReport ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setShowPresaleDrawer((prev) => !prev)}
                            >
                              {showPresaleDrawer ? "Ocultar" : "Ver relatório"}
                            </Button>
                          ) : null}
                        </div>
                      </div>

                      {showPresaleDrawer && activeDetail.latestPresaleReport ? (
                        <div className="mt-3 space-y-2 border-t border-[#363B42] pt-3">
                          <p className="text-[#969DA6]">
                            Completude:{" "}
                            <strong className="text-[#F4F5F7]">
                              {activeDetail.latestPresaleReport.completenessScore}/100
                            </strong>{" "}
                            · Cobertura fotos:{" "}
                            <strong className="text-[#F4F5F7]">
                              {activeDetail.latestPresaleReport.photoCoveragePct}%
                            </strong>
                          </p>
                          <p className="text-[11px] text-[#969DA6]">
                            {activeDetail.latestPresaleReport.disclaimerText}
                          </p>
                          {activeDetail.latestPresaleReport.recommendations.map((rec) => (
                            <div
                              key={rec.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#363B42] bg-[#282C31] px-2.5 py-1.5"
                            >
                              <span>{rec.title}</span>
                              <button
                                type="button"
                                onClick={() => void handleUpdateRecommendation(rec.id, "dismissed")}
                                className="text-[11px] text-[#FF9140] hover:underline"
                              >
                                {rec.status === "dismissed" ? "Dispensada" : "Dispensar opcional"}
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    {openModerationCount > 0 ? (
                      <div className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/20 p-3 text-xs text-amber-200">
                        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        Existem {openModerationCount} pendência(s) de moderação neste rascunho.
                        Resolva no{" "}
                        <Link href="/app/autostudio" className="underline">
                          AutoStudio avançado
                        </Link>
                        .
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#363B42] pt-3">
                      <Button type="button" variant="outline" onClick={() => goToStep(1)}>
                        ← Voltar ao Passo 1
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        loading={busyAction === "approval-approved"}
                        disabled={
                          (activeDetail.draft.status !== "ready" &&
                            activeDetail.draft.status !== "published" &&
                            publicVersions.length === 0) ||
                          openModerationCount > 0
                        }
                        onClick={() => void handleAdvanceToStep3()}
                        data-testid="sell-goto-step-3"
                      >
                        Avançar para Pacote / Assinatura →
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                {/* Seção dedicada de Avarias, Retoques & Transparência */}
                <Card className="border-amber-500/30" data-testid="sell-damages-card">
                  <CardHeader>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="flex items-center gap-2 text-amber-300">
                          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                          Avarias, Retoques &amp; Transparência
                        </CardTitle>
                        <CardDescription>
                          Envie fotos de riscos, amassados ou retoques realizados (até{" "}
                          {MAX_DAMAGE_PHOTOS_PER_DRAFT} fotos) ou declare ausência de defeitos.
                        </CardDescription>
                      </div>
                      <Badge variant="default">
                        {damagePublicVersions.length}/{MAX_DAMAGE_PHOTOS_PER_DRAFT}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4 text-xs">
                    <div className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3">
                      <Checkbox
                        id="sell-no-damages-check"
                        label="Declarar: Sem defeitos a serem expostos"
                        disabled={
                          damagePublicVersions.length > 0 || busyAction === "no-damages"
                        }
                        checked={Boolean(activeDetail.draft.noDamagesDeclared)}
                        onChange={(e) => void handleToggleNoDamages(e.target.checked)}
                        data-testid="sell-no-damages-checkbox"
                      />
                      {damagePublicVersions.length > 0 ? (
                        <p className="text-[11px] text-[#969DA6]">
                          Existem fotos de avarias enviadas — a declaração é desmarcada
                          automaticamente.
                        </p>
                      ) : activeDetail.draft.noDamagesDeclared ? (
                        <p className="text-[11px] text-emerald-300">
                          Será exibido no anúncio: <strong>Vendedor informa ausência de problemas a serem mostrados</strong>.
                        </p>
                      ) : null}
                    </div>

                    {damagePublicVersions.length < MAX_DAMAGE_PHOTOS_PER_DRAFT ? (
                      <div className="grid grid-cols-1 gap-3 rounded-lg border border-amber-500/30 bg-[#1C1F23] p-3 sm:grid-cols-2">
                        <Select
                          label="Tipo de avaria / detalhe"
                          value={damageType}
                          onChange={(e) => setDamageType(e.target.value as DamageTypeCode)}
                          data-testid="sell-damage-type-select"
                          options={DAMAGE_TYPE_OPTIONS.map((opt) => ({
                            value: opt.value,
                            label: isEs ? opt.labelEs : opt.labelPt
                          }))}
                        />
                        <div className="space-y-1">
                          <label
                            htmlFor="sell-damage-file-input"
                            className="block text-xs font-medium text-[#F4F5F7]"
                          >
                            Adicionar foto (envio imediato)
                          </label>
                          <input
                            ref={damageFileInputRef}
                            id="sell-damage-file-input"
                            data-testid="sell-damage-file-input"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            disabled={busyAction === "upload-damage"}
                            onChange={(e) => void handleUploadDamagePhoto(e)}
                            className="block w-full rounded-lg border border-[#363B42] bg-[#121416] px-3 py-1.5 text-xs text-[#F4F5F7] file:mr-2 file:rounded file:border-0 file:bg-[#FF6B00] file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-[#121416] disabled:opacity-50"
                          />
                        </div>
                        <div className="space-y-1 sm:col-span-2">
                          <div className="flex items-center justify-between">
                            <label
                              htmlFor="sell-damage-notes"
                              className="font-medium text-[#F4F5F7]"
                            >
                              Nota explicativa (opcional — também editável depois no card)
                            </label>
                            <span className="text-[11px] text-[#969DA6] tabular-nums">
                              {damageNotes.length}/{MAX_DAMAGE_NOTES_LEN}
                            </span>
                          </div>
                          <textarea
                            id="sell-damage-notes"
                            rows={2}
                            maxLength={MAX_DAMAGE_NOTES_LEN}
                            value={damageNotes}
                            onChange={(e) =>
                              setDamageNotes(e.target.value.slice(0, MAX_DAMAGE_NOTES_LEN))
                            }
                            placeholder="Ex.: Para-choque com pintura feita, não houve choque e somente ralado."
                            data-testid="sell-damage-notes-input"
                            className="w-full rounded-lg border border-[#363B42] bg-[#121416] px-3 py-2 text-xs text-[#F4F5F7]"
                          />
                        </div>
                        <p className="text-[11px] text-[#969DA6] sm:col-span-2">
                          Sem detecção automática de placa em avarias (envio instantâneo). Se a
                          foto mostrar a placa, use &ldquo;Ajustar tarja&rdquo; no card abaixo.
                        </p>
                      </div>
                    ) : null}

                    {damagePublicVersions.length > 0 ? (
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                        {damagePublicVersions.map((ver, dmgIdx) => {
                          const parentAsset = activeDetail?.assets.find(
                            (a) => a.id === ver.mediaAssetId
                          );
                          const lbIdx = regularPublicVersions.length + dmgIdx;
                          return (
                            <div
                              key={ver.id}
                              className="space-y-2 rounded-lg border border-amber-500/40 bg-[#1C1F23] p-3"
                            >
                              <Badge variant="warning">
                                {getDamageTypeLabel(parentAsset?.damageType, isEs)}
                              </Badge>
                              <DamagePhotoOverlay
                                src={`/api/autostudio/media/${encodeURIComponent(ver.id)}${mediaBust ? `?t=${mediaBust}` : ""}`}
                                alt={`Avaria: ${getDamageTypeLabel(parentAsset?.damageType, isEs)}`}
                                markers={parentAsset?.damageMarkers ?? []}
                                onExpand={() => setLightboxIndex(lbIdx)}
                                expandTestId={`sell-expand-photo-${ver.id}`}
                              />
                              {parentAsset?.damageNotes ? (
                                <p className="rounded bg-[#282C31] px-2.5 py-1.5 text-[11px] text-amber-200">
                                  {parentAsset.damageNotes}
                                </p>
                              ) : (
                                <p className="text-[11px] italic text-[#969DA6]">
                                  Sem nota — clique em &ldquo;Editar nota e marcação&rdquo; para
                                  descrever.
                                </p>
                              )}
                              <div className="flex flex-wrap items-center gap-2">
                                {parentAsset ? (
                                  <>
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      size="sm"
                                      onClick={() => handleOpenEditDamage(parentAsset)}
                                      data-testid={`sell-edit-damage-${ver.mediaAssetId}`}
                                    >
                                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                      Editar nota e marcação
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => handleOpenAdjustPlate(parentAsset)}
                                      data-testid={`sell-adjust-plate-${ver.mediaAssetId}`}
                                    >
                                      <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                                      Ajustar tarja
                                    </Button>
                                  </>
                                ) : null}
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  loading={busyAction === `delete-asset-${ver.mediaAssetId}`}
                                  onClick={() => void handleDeleteAsset(ver.mediaAssetId)}
                                  data-testid={`sell-delete-asset-${ver.mediaAssetId}`}
                                  className="text-red-400 hover:text-red-300"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  Excluir foto
                                </Button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>

                {/* Estado dos Pneus (Dianteiros / Traseiros) */}
                <Card data-testid="sell-tires-card">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Disc className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                      Estado dos Pneus (Opcional)
                    </CardTitle>
                    <CardDescription>
                      Indique a vida útil estimada dos pneus dianteiros e traseiros em %.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Select
                        label="Pneus dianteiros"
                        value={activeDetail.draft.frontTiresCondition ?? ""}
                        disabled={busyAction === "tires-front"}
                        data-testid="sell-front-tires-select"
                        onChange={(e) =>
                          void handleUpdateTireCondition(
                            "front",
                            e.target.value as TireConditionCode | ""
                          )
                        }
                        options={[
                          { value: "", label: "Não informado" },
                          ...TIRE_CONDITION_OPTIONS.map((opt) => ({
                            value: opt.value,
                            label: isEs ? opt.labelEs : opt.labelPt
                          }))
                        ]}
                      />
                      <Select
                        label="Pneus traseiros"
                        value={activeDetail.draft.rearTiresCondition ?? ""}
                        disabled={busyAction === "tires-rear"}
                        data-testid="sell-rear-tires-select"
                        onChange={(e) =>
                          void handleUpdateTireCondition(
                            "rear",
                            e.target.value as TireConditionCode | ""
                          )
                        }
                        options={[
                          { value: "", label: "Não informado" },
                          ...TIRE_CONDITION_OPTIONS.map((opt) => ({
                            value: opt.value,
                            label: isEs ? opt.labelEs : opt.labelPt
                          }))
                        ]}
                      />
                    </div>
                    <TireConditionDisplay
                      frontTiresCondition={activeDetail.draft.frontTiresCondition}
                      rearTiresCondition={activeDetail.draft.rearTiresCondition}
                      isEs={isEs}
                    />
                  </CardContent>
                </Card>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* PASSO 3 — Pacote de Publicação ou Assinatura (Sandbox) */}
      {currentStep === 3 ? (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                {isProOrDealer
                  ? "Assinatura Profissional / Loja (Sandbox)"
                  : "Pacote de Publicação Particular (Sandbox)"}
              </CardTitle>
              <CardDescription>{catalog.pricingNotice}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {isProOrDealer ? (
                <div className="space-y-4">
                  {activeSubscriptions.length > 0 ? (
                    <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/20 p-4 text-xs">
                      <p className="font-semibold text-emerald-200">
                        Assinatura ativa: {activeSubscriptions[0]?.planName}
                      </p>
                      <p className="mt-1 text-[#969DA6]">
                        Anúncios ilimitados durante a vigência (até{" "}
                        {activeSubscriptions[0]?.expiresAt.slice(0, 10)}) · Créditos IA
                        disponíveis: {credits?.availableCredits ?? 0}.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {compatiblePlans.map((plan) => (
                        <div
                          key={plan.code}
                          className="flex flex-col justify-between gap-3 rounded-lg border border-[#363B42] bg-[#1C1F23] p-4"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-[#F4F5F7]">
                                {plan.name}
                              </span>
                              <Badge variant="accent">Sandbox</Badge>
                            </div>
                            <p className="text-lg font-bold text-[#FF9140] tabular-nums">
                              {formatMinorCurrency(plan.amountMinor, plan.currencyCode, locale)}
                            </p>
                            <p className="text-xs text-[#969DA6]">
                              Anúncios ilimitados + {plan.aiCreditsMonthlyAllowance} créditos IA/mês
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            loading={busyAction === `checkout-${plan.code}`}
                            onClick={() => void handleSandboxCheckout("subscription", plan.code)}
                            data-testid={`sell-buy-plan-${plan.code}`}
                          >
                            Ativar assinatura (Sandbox)
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}

                  {myListings.items.length > 0 ? (
                    <div
                      data-testid="sell-my-listings-card"
                      className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-4 text-xs"
                    >
                      <p className="font-semibold text-[#F4F5F7]">
                        Meus Anúncios & Kits QR ({myListings.items.length})
                      </p>
                      {myListings.items.map((item) => (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#363B42] bg-[#282C31] p-2.5"
                        >
                          <div>
                            <p className="font-semibold text-[#F4F5F7]">
                              {item.title} {item.publicId ? `(${item.publicId})` : ""}
                            </p>
                            <p className="text-[11px] text-[#969DA6]">
                              Status: <strong>{item.status}</strong> ·{" "}
                              {formatMinorCurrency(item.amountMinor, item.currencyCode, locale)}
                              {item.responsibleSeller
                                ? ` · Vendedor: ${item.responsibleSeller.displayName}`
                                : ""}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setActiveShareListingId((prev) =>
                                  prev === item.id ? null : item.id
                                )
                              }
                            >
                              QR & Ficha
                            </Button>
                            {item.status === "published" ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                loading={busyAction === `close-${item.id}`}
                                onClick={() => void handleCloseListing(item.id, "sold")}
                              >
                                Marcar vendido
                              </Button>
                            ) : null}
                          </div>
                        </div>
                      ))}
                      {activeShareListingId ? (
                        <div className="pt-2">
                          <ListingSharePanel listingId={activeShareListingId} />
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-4">
                  {myListings.freePrivateQuotaRemaining > 0 ? (
                    <div
                      data-testid="sell-free-quota-banner"
                      className="rounded-lg border border-emerald-500/40 bg-emerald-950/20 p-4 text-xs"
                    >
                      <p className="font-semibold text-emerald-200">{tCad("freeQuotaTitle")}</p>
                      <p className="mt-1 text-[#969DA6]">{tCad("freeQuotaDesc")}</p>
                    </div>
                  ) : (
                    <div
                      data-testid="sell-quota-exhausted-banner"
                      className="rounded-lg border border-amber-500/40 bg-amber-950/20 p-4 text-xs text-amber-200"
                    >
                      <p className="font-semibold">
                        Você já possui {myListings.activePrivateCount} anúncio particular ativo
                        (limite gratuito: 1 por conta).
                      </p>
                      <p className="mt-1 text-[#969DA6]">
                        Para publicar outro anúncio, encerre ou marque o atual como vendido abaixo
                        (liberando a quota gratuita) ou adquira um pacote avulso adicional.
                      </p>
                    </div>
                  )}

                  {myListings.items.length > 0 ? (
                    <div
                      data-testid="sell-my-listings-card"
                      className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-4 text-xs"
                    >
                      <p className="font-semibold text-[#F4F5F7]">
                        Meus Anúncios na Conta ({myListings.items.length})
                      </p>
                      {myListings.items.map((item) => (
                        <div
                          key={item.id}
                          data-testid={`my-listing-${item.id}`}
                          className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#363B42] bg-[#282C31] p-2.5"
                        >
                          <div>
                            <p className="font-semibold text-[#F4F5F7]">{item.title}</p>
                            <p className="text-[11px] text-[#969DA6]">
                              Status: <strong>{item.status}</strong> ·{" "}
                              {formatMinorCurrency(item.amountMinor, item.currencyCode, locale)}
                            </p>
                          </div>
                          {item.status === "published" ? (
                            <div className="flex flex-wrap gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                loading={busyAction === `close-${item.id}`}
                                onClick={() => void handleCloseListing(item.id, "sold")}
                                data-testid={`close-listing-sold-${item.id}`}
                              >
                                Marcar vendido
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                loading={busyAction === `close-${item.id}`}
                                onClick={() => void handleCloseListing(item.id, "withdrawn")}
                                data-testid={`close-listing-withdrawn-${item.id}`}
                              >
                                Retirar
                              </Button>
                            </div>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {catalog.packages
                      .filter((pkg) => pkg.code !== "free_individual_active")
                      .map((pkg) => {
                      const hasOrderForPkg = paidOrders.some((o) => o.packageCode === pkg.code);
                      return (
                        <div
                          key={pkg.code}
                          className="flex flex-col justify-between gap-3 rounded-lg border border-[#363B42] bg-[#1C1F23] p-4"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-[#F4F5F7]">
                                {isEs ? pkg.nameEs : pkg.namePt}
                              </span>
                              <Badge variant="accent">{pkg.durationDays} dias</Badge>
                            </div>
                            <p className="text-lg font-bold text-[#FF9140] tabular-nums">
                              {formatMinorCurrency(pkg.amountMinor, pkg.currencyCode, locale)}
                            </p>
                            <p className="text-xs text-[#969DA6]">
                              O prazo de {pkg.durationDays} dias só começa na publicação do anúncio.
                            </p>
                          </div>
                          <Button
                            type="button"
                            variant={hasOrderForPkg ? "secondary" : "primary"}
                            size="sm"
                            loading={busyAction === `checkout-${pkg.code}`}
                            onClick={() =>
                              void handleSandboxCheckout("publication_order", pkg.code)
                            }
                            data-testid={`sell-buy-pkg-${pkg.code}`}
                          >
                            {hasOrderForPkg
                              ? "Comprar mais um pacote (Sandbox)"
                              : "Ativar pacote (Sandbox)"}
                          </Button>
                        </div>
                      );
                    })}
                  </div>

                  {paidOrders.length > 0 ? (
                    <div
                      data-testid="sell-paid-orders-box"
                      className="rounded-lg border border-emerald-500/40 bg-emerald-950/20 p-4 text-xs"
                    >
                      <Select
                        label="Ordem paga pronta para usar na publicação (prazo inicia ao publicar)"
                        value={publishOrderId}
                        onChange={(e) => {
                          setPublishOrderId(e.target.value);
                          const ord = paidOrders.find((o) => o.id === e.target.value);
                          if (ord) setPublishPackageCode(ord.packageCode);
                        }}
                        data-testid="sell-order-select"
                        options={[
                          ...paidOrders.map((ord) => ({
                            value: ord.id,
                            label: `${ord.packageCode} · ${ord.id.slice(0, 8)} (paid_sandbox)`
                          })),
                          { value: "", label: "Publicação direta sandbox (sem ordem)" }
                        ]}
                      />
                    </div>
                  ) : null}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#363B42] pt-3">
                <Button type="button" variant="outline" onClick={() => goToStep(2)}>
                  ← Voltar para Fotos
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => goToStep(4)}
                  data-testid="sell-goto-step-4"
                >
                  Avançar para Revisão e Publicação →
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* PASSO 4 — Revisão Final, Publicação e Mesa de Negócios */}
      {currentStep === 4 ? (
        <div className="space-y-6">
          {publishedListingId ? (
            <div className="space-y-6">
              <ListingSharePanel listingId={publishedListingId} showPublishConfirmation />
              <Card className="border-emerald-500/40 bg-emerald-950/15">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <Badge variant="ok">
                      <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                      Publicado no Marketplace
                    </Badge>
                    <CardTitle>{tSell("publishedSuccess")}</CardTitle>
                    <CardDescription>
                      Seu anúncio já está visível com fotos anonimizadas e ficha técnica vinculada.
                    </CardDescription>
                  </div>
                  <Link
                    href={`/marketplace/${publishedListingId}`}
                    data-testid="sell-view-listing-link"
                    className="inline-flex h-10 items-center rounded-lg bg-[#FF6B00] px-4 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
                  >
                    {tSell("viewListingBtn")} →
                  </Link>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div
                  data-testid="sell-publish-success"
                  className="rounded-lg border border-[#363B42] bg-[#1C1F23] p-4"
                >
                  <p className="flex items-center gap-2 text-sm font-semibold text-[#F4F5F7]">
                    <Handshake className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                    Configurar Mesa de Negócios (Opcional)
                  </p>
                  <p className="mt-1 text-xs text-[#969DA6]">
                    Receba ofertas simples dos compradores e defina um valor mínimo privado para ser
                    notificado imediatamente. Esse limiar nunca é revelado ao comprador.
                  </p>
                  <form onSubmit={handleSaveThreshold} className="mt-3 space-y-3">
                    <Checkbox
                      id="sell-offers-enabled"
                      label="Permitir recebimento de ofertas simples neste anúncio"
                      checked={offersEnabled}
                      onChange={(e) => setOffersEnabled(e.target.checked)}
                    />
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Input
                        label={`Limiar privado de oferta (${publishCurrency})`}
                        type="text"
                        inputMode="decimal"
                        placeholder={publishCurrency === "PYG" ? "110000000" : "140000"}
                        value={thresholdMajorPrice}
                        onChange={(e) => setThresholdMajorPrice(e.target.value)}
                        data-testid="sell-threshold-input"
                      />
                      <div className="flex items-end">
                        <Button
                          type="submit"
                          variant="secondary"
                          loading={busyAction === "threshold"}
                          data-testid="sell-threshold-save-btn"
                        >
                          {thresholdSaved ? "Limiar salvo ✓" : "Salvar limiar privado"}
                        </Button>
                      </div>
                    </div>
                  </form>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href="/app/commercial"
                    className="inline-flex h-9 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-4 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
                  >
                    Abrir Central Comercial (Ofertas, Permutas e Chat)
                  </Link>
                  <Button type="button" variant="outline" onClick={handleResetForNewListing}>
                    Anunciar outro veículo
                  </Button>
                </div>
              </CardContent>
              </Card>
            </div>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                  Revisão Final e Publicação no Marketplace
                </CardTitle>
                <CardDescription>{tSell("privacyNote")}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {!activeDetail ? (
                  <p className="text-xs text-[#969DA6]">
                    Crie um rascunho no Passo 1 antes de publicar.
                  </p>
                ) : activeDetail.draft.status === "published" ? (
                  <p className="text-xs text-emerald-300">
                    Este rascunho já foi publicado no Marketplace.
                  </p>
                ) : activeDetail.draft.status !== "ready" && approvedVersionsCount === 0 && publicVersions.length === 0 ? (
                  <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-950/20 p-4 text-xs text-amber-200">
                    <p>
                      Para publicar, envie ao menos 1 foto pública no Passo 2 (status atual:{" "}
                      <strong>{activeDetail.draft.status}</strong>).
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => goToStep(2)}
                    >
                      Ir para Passo 2 (Enviar fotos)
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {isActiveVehicleMissingIdentifier && activeDraftVehicle ? (
                      <div
                        data-testid="sell-publish-vin-blocker"
                        className="space-y-3 rounded-lg border border-amber-500/50 bg-amber-950/25 p-4 text-xs"
                      >
                        <div className="space-y-1">
                          <p className="flex items-center gap-2 font-semibold text-amber-200">
                            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                            VIN / Chassi obrigatório para concluir e publicar
                          </p>
                          <p className="text-amber-100/80">
                            Você avançou sem informar o VIN / Chassi. Antes de publicar o anúncio no
                            Marketplace, registre o identificador da unidade física abaixo (salvo
                            apenas com hash e máscara).
                          </p>
                        </div>

                        {errorMessage ? (
                          <p
                            role="alert"
                            className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
                          >
                            {errorMessage}
                          </p>
                        ) : null}

                        <form
                          onSubmit={handleSaveStep4Identifier}
                          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
                        >
                          <Select
                            label={tVeh("identifierTypeLabel")}
                            value={step4IdType}
                            onChange={(e) => setStep4IdType(e.target.value)}
                            data-testid="sell-step4-id-type-select"
                            options={[
                              { value: "vin_iso17", label: "VIN ISO-17 (17 chars)" },
                              { value: "chassis_jdm", label: "Chassi JDM (ex.: NZE161-7012345)" },
                              { value: "chassis_non_standard", label: "Chassi não padronizado" }
                            ]}
                          />
                          <Input
                            label={tVeh("identifierValueLabel")}
                            required
                            placeholder="9BWZZZ377VT004251"
                            value={step4IdValue}
                            onChange={(e) => setStep4IdValue(e.target.value)}
                            data-testid="sell-step4-id-value-input"
                          />
                          <div className="flex items-end">
                            <Button
                              type="submit"
                              variant="secondary"
                              className="w-full"
                              loading={busyAction === "save-identifier"}
                              data-testid="sell-step4-save-id-btn"
                            >
                              Validar e liberar publicação
                            </Button>
                          </div>
                        </form>
                      </div>
                    ) : null}

                    <form onSubmit={handleOpenReviewPreview} className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Input
                        label="Preço anunciado (valor normal)"
                        type="text"
                        inputMode="decimal"
                        required
                        value={publishMajorPrice}
                        onChange={(e) => setPublishMajorPrice(e.target.value)}
                        data-testid="sell-publish-price-input"
                      />
                      <Select
                        label="Moeda"
                        value={publishCurrency}
                        onChange={(e) =>
                          setPublishCurrency(e.target.value as "BRL" | "PYG" | "USD")
                        }
                        options={[
                          { value: "BRL", label: "BRL (R$)" },
                          { value: "PYG", label: "PYG (₲)" },
                          { value: "USD", label: "USD ($)" }
                        ]}
                      />
                      <Select
                        label="País de venda"
                        value={publishCountry}
                        onChange={(e) => setPublishCountry(e.target.value as "BR" | "PY")}
                        options={[
                          { value: "BR", label: "Brasil (BR)" },
                          { value: "PY", label: "Paraguay (PY)" }
                        ]}
                      />
                      <Input
                        label="Cidade"
                        required
                        value={publishCity}
                        onChange={(e) => setPublishCity(e.target.value)}
                        data-testid="sell-publish-city-input"
                      />
                      <Input
                        label="Região aproximada (sem endereço residencial)"
                        required
                        value={publishRegion}
                        onChange={(e) => setPublishRegion(e.target.value)}
                        data-testid="sell-publish-region-input"
                      />
                      <div className="flex flex-col justify-center rounded-lg border border-[#363B42] bg-[#1C1F23] px-3 py-2 text-xs">
                        <span className="text-[#969DA6]">Pacote / Modalidade:</span>
                        <strong className="text-[#F4F5F7]">
                          {publishOrderId
                            ? `${publishPackageCode} (ordem ${publishOrderId.slice(0, 8)})`
                            : isProOrDealer
                              ? `Assinatura ${effectiveSeller}`
                              : publishPackageCode}
                        </strong>
                      </div>
                    </div>

                    {parsedPublishMinor ? (
                      <p className="text-xs text-[#969DA6] tabular-nums">
                        Preço exibido aos compradores:{" "}
                        <strong className="text-[#FF9140]">
                          {formatMinorCurrency(parsedPublishMinor, publishCurrency, locale)}
                        </strong>
                      </p>
                    ) : null}

                    {effectiveSeller === "dealer" ? (
                      <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#363B42] bg-[#282C31] p-3 sm:grid-cols-2">
                        <Select
                          label="Vendedor responsável pelo anúncio"
                          value={publishSellerId}
                          onChange={(e) => setPublishSellerId(e.target.value)}
                          data-testid="sell-responsible-seller-select"
                          options={[
                            { value: "", label: "Usar padrão da loja / WhatsApp comercial" },
                            ...initialStoreSellers
                              .filter((s) => s.status === "active")
                              .map((s) => ({
                                value: s.id,
                                label: `${s.displayName} (${s.jobTitle})`
                              }))
                          ]}
                        />
                        <Select
                          label="Vendedor substituto (opcional)"
                          value={publishBackupSellerId}
                          onChange={(e) => setPublishBackupSellerId(e.target.value)}
                          data-testid="sell-backup-seller-select"
                          options={[
                            { value: "", label: "Nenhum substituto" },
                            ...initialStoreSellers
                              .filter((s) => s.status === "active" && s.id !== publishSellerId)
                              .map((s) => ({
                                value: s.id,
                                label: `${s.displayName}`
                              }))
                          ]}
                        />
                        <Select
                          label="Filial do anúncio"
                          value={publishBranchId}
                          onChange={(e) => setPublishBranchId(e.target.value)}
                          options={[
                            { value: "", label: "Matriz / Padrão" },
                            ...initialStoreBranches.map((b) => ({
                              value: b.id,
                              label: `${b.name} (${b.city})`
                            }))
                          ]}
                        />
                        <Input
                          label="Código interno em estoque (opcional)"
                          value={publishStockCode}
                          onChange={(e) => setPublishStockCode(e.target.value)}
                          placeholder="Ex: EST-2026-01"
                          data-testid="sell-stock-code-input"
                        />
                      </div>
                    ) : (
                      <p className="rounded-lg border border-[#363B42] bg-[#282C31] px-3 py-2 text-xs text-[#969DA6]">
                        Anúncio particular: você mesmo será o responsável comercial direto, com
                        QR Code e link permanente gerados automaticamente na publicação.
                      </p>
                    )}

                    <Input
                      label="Descrição comercial transparente"
                      required
                      value={publishDescription}
                      onChange={(e) => setPublishDescription(e.target.value)}
                      data-testid="sell-publish-description-input"
                    />

                    <Checkbox
                      id="sell-accepts-exchange"
                      label="Aceita permuta / troca"
                      checked={publishAcceptsExchange}
                      onChange={(e) => setPublishAcceptsExchange(e.target.checked)}
                    />

                    <div
                      data-testid="sell-draft-expiry-notice"
                      className="flex flex-wrap items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-950/20 px-3 py-2.5 text-xs text-amber-200"
                    >
                      <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <div className="space-y-0.5">
                        <p>
                          <strong>Atenção:</strong> rascunhos não publicados são eliminados
                          automaticamente após <strong>48 horas (2 dias)</strong> da criação,
                          incluindo fotos e dados do veículo sem outro anúncio.
                        </p>
                        {activeDetail.draft.expiresAt ? (
                          <p className="text-[11px] text-amber-100/80">
                            Prazo deste rascunho:{" "}
                            {new Date(activeDetail.draft.expiresAt).toLocaleString(
                              isEs ? "es-PY" : "pt-BR"
                            )}
                            {autoSaveNote ? ` · ${autoSaveNote}` : ""}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="space-y-2 border-t border-[#363B42] pt-3">
                      {isActiveVehicleMissingIdentifier ? (
                        <p className="text-xs text-amber-200">
                          Publicação bloqueada até que o VIN / Chassi da unidade física seja
                          validado acima.
                        </p>
                      ) : null}
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <Button type="button" variant="outline" onClick={() => goToStep(3)}>
                          ← Voltar ao Pacote / Assinatura
                        </Button>
                        <Button
                          type="submit"
                          variant="primary"
                          disabled={isActiveVehicleMissingIdentifier}
                          iconLeft={<Eye className="h-4 w-4" aria-hidden="true" />}
                          data-testid="sell-preview-btn"
                        >
                          Ver anúncio
                        </Button>
                      </div>
                    </div>
                  </form>
                  <ListingPreviewModal
                    open={previewOpen}
                    onClose={() => setPreviewOpen(false)}
                    locale={locale}
                    title={draftTitle.trim() || activeDetail.draft.title}
                    amountMinor={parsedPublishMinor}
                    currencyCode={publishCurrency}
                    countryCode={publishCountry}
                    city={publishCity}
                    regionLabel={publishRegion}
                    description={publishDescription}
                    acceptsExchange={publishAcceptsExchange}
                    sellerType={effectiveSeller}
                    sellerDisplayName={previewSellerMeta.displayName}
                    sellerLogoUrl={previewSellerMeta.logoUrl}
                    physicalStoreVerified={previewSellerMeta.physicalStoreVerified}
                    identityVerified={previewSellerMeta.identityVerified}
                    branchName={previewSellerMeta.branchName}
                    stockCode={previewSellerMeta.stockCode}
                    responsibleSeller={previewSellerMeta.responsibleSeller}
                    vehicle={activeDraftVehicle}
                    configurationId={activeDraftVehicle?.configurationId ?? null}
                    noDamagesDeclared={Boolean(activeDetail.draft.noDamagesDeclared)}
                    frontTiresCondition={activeDetail.draft.frontTiresCondition ?? null}
                    rearTiresCondition={activeDetail.draft.rearTiresCondition ?? null}
                    approvedMediaVersions={publicVersions.map((v) => {
                      const parent = activeDetail?.assets.find((a) => a.id === v.mediaAssetId);
                      return {
                        id: v.id,
                        versionKind: v.versionKind,
                        isVirtualEnvironment: v.isVirtualEnvironment,
                        plateAnonymized: v.plateAnonymized,
                        captureStepCode: parent?.captureStepCode ?? null,
                        damageType: parent?.damageType ?? null,
                        damageNotes: parent?.damageNotes ?? null,
                        damageMarkers: parent?.damageMarkers ?? []
                      };
                    })}
                    expiresAt={activeDetail.draft.expiresAt}
                    interiorColor={interiorColor}
                    onConfirmPublish={() => void handleConfirmPublishFromPreview()}
                    publishing={busyAction === "publish" || busyAction === "approval-approved"}
                    publishDisabled={isActiveVehicleMissingIdentifier}
                  />
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      ) : null}

      <Dialog
        open={Boolean(draftToDelete)}
        onClose={() => {
          if (busyAction !== "delete-draft") setDraftToDelete(null);
        }}
        title="Apagar rascunho?"
        description={
          draftToDelete
            ? `Tem certeza que deseja apagar "${draftToDelete.title}"? As fotos e jobs do rascunho serão removidos, e o veículo físico também será excluído caso não possua outro anúncio ou vínculo.`
            : undefined
        }
      >
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busyAction === "delete-draft"}
            onClick={() => setDraftToDelete(null)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="danger"
            size="sm"
            loading={busyAction === "delete-draft"}
            onClick={() => void handleConfirmDeleteDraft()}
            data-testid="sell-confirm-delete-draft-btn"
          >
            Confirmar exclusão
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={confirmReplaceOpen}
        onClose={() => {
          if (busyAction !== "upload") {
            setConfirmReplaceOpen(false);
            setPendingReplaceFile(null);
            if (fileInputRef.current) fileInputRef.current.value = "";
          }
        }}
        title="Substituir foto deste ângulo?"
        description={
          activeStep
            ? `Já existe uma foto enviada para "${activeStep.sortOrder}. ${isEs ? activeStep.titleEs : activeStep.titlePt}". Deseja substituí-la pela nova imagem? A versão anterior será removida.`
            : "Já existe uma foto enviada para este ângulo. Deseja substituí-la?"
        }
        closeLabel="Fechar"
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busyAction === "upload"}
            onClick={() => {
              setConfirmReplaceOpen(false);
              setPendingReplaceFile(null);
              if (fileInputRef.current) fileInputRef.current.value = "";
            }}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            loading={busyAction === "upload"}
            onClick={() => {
              if (pendingReplaceFile) {
                void uploadFileImmediately(pendingReplaceFile, true);
              }
            }}
            data-testid="sell-confirm-replace-photo-btn"
          >
            Confirmar substituição
          </Button>
        </div>
      </Dialog>
      <Dialog
        open={Boolean(adjustingAsset)}
        onClose={handleCloseAdjustModal}
        title="Ajustar tarja da placa"
        description="Arraste ou redimensione a tarja sobre a foto original privada e clique em salvar para regenerar a versão pública e eventuais ambientes virtuais."
        closeLabel="Fechar"
      >
        {adjustingAsset ? (() => {
          const rawVer = adjustingAsset.versions.find(
            (v) => v.versionKind === "original_private"
          );
          if (!rawVer) {
            return (
              <p className="text-xs text-[#969DA6]">
                Original privada não encontrada para este ativo.
              </p>
            );
          }
          return (
            <div className="space-y-4">
              <PlateMaskEditor
                imageUrl={`/api/autostudio/media/${encodeURIComponent(rawVer.id)}`}
                plateDetected={adjustPlateDetected}
                bbox={adjustBbox}
                detecting={adjustDetecting}
                confidence={adjustConfidence}
                manuallyAdjusted={adjustManual}
                onChange={(next) => {
                  setAdjustPlateDetected(next.plateDetected);
                  setAdjustBbox(next.bbox);
                  setAdjustManual(next.manual);
                }}
                onRunAutoDetect={() => void runAutoDetectForAsset(adjustingAsset)}
                onSkipDetect={handleSkipAdjustDetect}
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCloseAdjustModal}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={adjustDetecting}
                  loading={busyAction === "adjust-plate"}
                  onClick={() => void handleSaveAdjustedPlate()}
                  data-testid="sell-save-adjusted-plate-btn"
                >
                  Salvar e re-gerar foto
                </Button>
              </div>
            </div>
          );
        })() : null}
      </Dialog>
      <Dialog
        open={Boolean(editingDamageAsset)}
        onClose={() => {
          if (busyAction !== "save-damage") setEditingDamageAsset(null);
        }}
        title="Editar nota e marcação da avaria"
        description="Adicione um ou mais círculos indicando o local do detalhe e descreva em uma única nota explicativa."
        maxWidthClass="max-w-3xl max-h-[90vh] overflow-y-auto"
        closeLabel="Fechar"
      >
        {editingDamageAsset ? (() => {
          const pubVer = editingDamageAsset.versions.find(
            (v) => v.versionKind === "public_original_anonymized"
          );
          if (!pubVer) return null;
          return (
            <div className="space-y-4">
              <DamageMarkerEditor
                imageUrl={`/api/autostudio/media/${encodeURIComponent(pubVer.id)}${mediaBust ? `?t=${mediaBust}` : ""}`}
                damageType={editDamageType}
                damageNotes={editDamageNotes}
                markers={editDamageMarkers}
                isEs={isEs}
                onChange={(next) => {
                  setEditDamageType(next.damageType);
                  setEditDamageNotes(next.damageNotes);
                  setEditDamageMarkers(next.markers);
                }}
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busyAction === "save-damage"}
                  onClick={() => setEditingDamageAsset(null)}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={busyAction === "save-damage"}
                  onClick={() => void handleSaveEditedDamage()}
                  data-testid="sell-save-damage-details-btn"
                >
                  Salvar alterações
                </Button>
              </div>
            </div>
          );
        })() : null}
      </Dialog>
      <PhotoLightbox
        items={reviewLightboxItems}
        activeIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
      />
    </div>
  );
}
