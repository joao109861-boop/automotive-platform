"use client";

import Image from "next/image";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Coins,
  Disc,
  FileCheck2,
  Image as ImageIcon,
  Maximize2,
  Pencil,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UploadCloud
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { DEFAULT_MANUAL_PLATE_BBOX } from "@automotive-platform/validation";
import { DamageMarkerEditor } from "@/components/autostudio/damage-marker-editor";
import { PlateMaskEditor } from "@/components/autostudio/plate-mask-editor";
import { DamagePhotoOverlay } from "@/components/marketplace/damage-photo-overlay";
import { TireConditionDisplay } from "@/components/marketplace/tire-condition-display";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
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
import {
  detectLicensePlateInBrowser,
  type NormalizedBBox
} from "@/lib/plate-detector";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PhotoLightbox, type LightboxPhotoItem } from "@/components/ui/photo-lightbox";
import { Select } from "@/components/ui/select";

export interface AutoStudioListingPackage {
  id: string;
  code: string;
  sellerScope: string;
  namePt: string;
  nameEs: string;
  durationDays: number;
  isSandbox: boolean;
  pricingNotice: string;
}

export interface AutoStudioTemplate {
  id: string;
  slug: string;
  namePt: string;
  nameEs: string;
  categoryTags: string[];
  supportedAngles: string[];
  paletteTopHex: string;
  paletteBottomHex: string;
  floorHex: string;
  accentHex: string;
  licenseStatus: string;
  isRecommended: boolean;
}

export interface AutoStudioCaptureStep {
  code: string;
  sortOrder: number;
  isRequired: boolean;
  angleGroup: string;
  titlePt: string;
  titleEs: string;
  guidePt: string;
  guideEs: string;
  silhouetteKey: string;
}

export interface AutoStudioCreditAccount {
  id: string;
  ownerType: string;
  ownerId: string;
  availableCredits: number;
  reservedCredits: number;
  isSandbox: boolean;
  recentLedger: Array<{
    id: string;
    entryType: string;
    deltaAvailable: number;
    deltaReserved: number;
    balanceAvailableAfter: number;
    balanceReservedAfter: number;
    description: string;
    createdAt: string;
  }>;
}

export interface DraftVehicleSummary {
  id: string;
  status: string;
  configurationId: string | null;
  configurationSummary: string | null;
  manufactureYear: number;
  modelYear: number;
  originMarketCode: string;
  saleCountryCode: string;
  steeringPosition: string;
  steeringConversionStatus: string;
  exteriorColor: string | null;
  interiorColor: string | null;
  currentOdometerKm: number | null;
  odometerUnit: "km" | "mi";
  identifierType: string | null;
  hasIdentifier: boolean;
  maskedIdentifier: string;
  maskedPlate: string | null;
}

export interface AutoStudioDraftSummary {
  id: string;
  vehicleId: string;
  ownerUserId: string;
  organizationId: string | null;
  title: string;
  status: string;
  askingPriceMinor: number | null;
  currencyCode: "BRL" | "PYG" | "USD";
  selectedTemplateId: string | null;
  notes: string | null;
  noDamagesDeclared?: boolean;
  frontTiresCondition?: string | null;
  rearTiresCondition?: string | null;
  wizardStep?: number;
  revision?: number;
  wizardPayload?: Record<string, unknown> | null;
  identityResolutionStatus?: string;
  identityMismatch?: {
    mismatchedFields?: string[];
    draftSummary?: {
      configurationId?: string | null;
      configurationSummary?: string | null;
      manufactureYear?: number;
      modelYear?: number;
    };
    canonicalSummary?: {
      configurationId?: string | null;
      configurationSummary?: string | null;
      manufactureYear?: number;
      modelYear?: number;
    };
  } | null;
  coverThumbnailUrl?: string | null;
  vehicleSummary?: DraftVehicleSummary | null;
  autoSavedAt: string;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
}

export interface AutoStudioMediaVersion {
  id: string;
  mediaAssetId: string;
  versionKind: string;
  templateId: string | null;
  jobId: string | null;
  storageScope: string;
  mimeType: string;
  byteSize: number;
  widthPx: number;
  heightPx: number;
  isVirtualEnvironment: boolean;
  plateAnonymized: boolean;
  vehiclePreservationScore: number;
  approvalStatus: string;
  contentUrl: string;
  createdAt: string;
}

export interface AutoStudioMediaAsset {
  id: string;
  draftId: string;
  vehicleId: string;
  captureStepCode: string;
  storageScope: string;
  storageBackend: string;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  widthPx: number;
  heightPx: number;
  exifStripped: boolean;
  uploadStatus: string;
  moderationStatus: string;
  detectedVehicleCount: number;
  plateDetected: boolean;
  plateBbox?: number[] | null;
  damageType?: string | null;
  damageNotes?: string | null;
  damageMarkers?: DamageMarkerPoint[];
  damageRepaired?: boolean;
  damagePhotoStage?: string | null;
  damageGroupId?: string | null;
  versions: AutoStudioMediaVersion[];
  createdAt: string;
}

export interface AutoStudioPresaleReport {
  id: string;
  draftId: string;
  versionNumber: number;
  completenessScore: number;
  photoCoveragePct: number;
  priceGuidanceStatus: string;
  priceMinMinor: number | null;
  priceMaxMinor: number | null;
  priceAvgMinor: number | null;
  priceMedianMinor: number | null;
  priceSampleSize: number;
  priceCurrencyCode: string;
  priceRegionLabel: string;
  priceObservedAt: string;
  disclaimerText: string;
  recommendations: Array<{
    id: string;
    reportId: string;
    category: string;
    priority: string;
    title: string;
    description: string;
    evidenceRef: string;
    serviceLinkType: string;
    isOptional: boolean;
    status: string;
    updatedAt: string;
  }>;
  createdAt: string;
}

export interface AutoStudioDraftDocument {
  id: string;
  draftId: string | null;
  vehicleId: string;
  listingId: string | null;
  documentCategory: string;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  sha256Hash: string;
  storageBackend: string;
  notes: string | null;
  contentUrl: string;
  createdAt: string;
}

export interface AutoStudioDraftDetail {
  draft: AutoStudioDraftSummary;
  assets: AutoStudioMediaAsset[];
  documents?: AutoStudioDraftDocument[];
  jobs: Array<{
    id: string;
    draftId: string;
    mediaAssetId: string;
    jobType: string;
    status: string;
    templateId: string | null;
    quotedCredits: number;
    progressPct: number;
    errorCode: string | null;
    errorMessageSanitized: string | null;
    resultVersionId: string | null;
    createdAt: string;
    completedAt: string | null;
  }>;
  moderationCases: Array<{
    id: string;
    draftId: string;
    mediaAssetId: string | null;
    caseType: string;
    severity: string;
    status: string;
    summary: string;
    suggestedAction: string;
    reviewNotes: string | null;
    createdAt: string;
    updatedAt: string;
  }>;
  approvals: Array<{
    id: string;
    draftId: string;
    mediaVersionId: string;
    decision: string;
    notes: string | null;
    createdAt: string;
  }>;
  latestPresaleReport: AutoStudioPresaleReport | null;
  statusHistory: Array<{
    id: string;
    fromStatus: string | null;
    toStatus: string;
    reason: string;
    createdAt: string;
  }>;
}

export interface AutoStudioPaidOrder {
  id: string;
  packageCode: string;
  status: string;
  amountMinor: number;
  currencyCode: "BRL" | "PYG" | "USD";
}

interface QuotePreview {
  jobType: string;
  templateId: string | null;
  quotedCredits: number;
  availableCredits: number;
  reservedCredits: number;
  sufficient: boolean;
  isSandbox: boolean;
  notice: string;
}

export function AutoStudioWorkspace({
  vehicles,
  initialDrafts,
  initialDetail,
  initialCredits,
  templates,
  captureSteps,
  packages,
  paidOrders = []
}: {
  vehicles: readonly PhysicalVehicleItem[];
  initialDrafts: readonly AutoStudioDraftSummary[];
  initialDetail: AutoStudioDraftDetail | null;
  initialCredits: AutoStudioCreditAccount | null;
  templates: readonly AutoStudioTemplate[];
  captureSteps: readonly AutoStudioCaptureStep[];
  packages: readonly AutoStudioListingPackage[];
  paidOrders?: readonly AutoStudioPaidOrder[];
}) {
  const tStudio = useTranslations("autostudio");
  const tPortal = useTranslations("portal");
  const locale = useLocale();
  const isEs = locale === "es-PY";

  const [drafts, setDrafts] = useState<AutoStudioDraftSummary[]>([...initialDrafts]);
  const [activeDetail, setActiveDetail] = useState<AutoStudioDraftDetail | null>(initialDetail);
  const [credits, setCredits] = useState<AutoStudioCreditAccount | null>(initialCredits);

  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(vehicles[0]?.id ?? "");
  const [draftTitle, setDraftTitle] = useState<string>("Preparação AutoStudio F1");
  const [askingPrice, setAskingPrice] = useState<string>("");
  const [currencyCode, setCurrencyCode] = useState<"BRL" | "PYG" | "USD">("BRL");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    initialDetail?.draft.selectedTemplateId ?? templates[0]?.id ?? "tpl-neutral-studio"
  );

  const vehicleCaptureSteps = captureSteps.filter((s) => s.code !== "damages");
  const [captureStepCode, setCaptureStepCode] = useState<string>(
    vehicleCaptureSteps[0]?.code ?? "front_left_34"
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const damageFileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadDetectSeqRef = useRef<number>(0);
  const adjustDetectSeqRef = useRef<number>(0);
  const [damageType, setDamageType] = useState<DamageTypeCode>("scratch");
  const [damageNotes, setDamageNotes] = useState<string>("");
  const [editingDamageAsset, setEditingDamageAsset] = useState<AutoStudioMediaAsset | null>(null);
  const [editDamageType, setEditDamageType] = useState<DamageTypeCode>("scratch");
  const [editDamageNotes, setEditDamageNotes] = useState<string>("");
  const [editDamageMarkers, setEditDamageMarkers] = useState<DamageMarkerPoint[]>([]);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState<boolean>(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [plateDetected, setPlateDetected] = useState<boolean>(true);
  const [plateBbox, setPlateBbox] = useState<NormalizedBBox | null>(null);
  const [plateDetecting, setPlateDetecting] = useState<boolean>(false);
  const [plateConfidence, setPlateConfidence] = useState<number | null>(null);
  const [plateManual, setPlateManual] = useState<boolean>(false);
  const [selectedPreviewUrl, setSelectedPreviewUrl] = useState<string | null>(null);
  const [adjustingAsset, setAdjustingAsset] = useState<AutoStudioMediaAsset | null>(null);
  const [adjustPlateDetected, setAdjustPlateDetected] = useState<boolean>(true);
  const [adjustBbox, setAdjustBbox] = useState<NormalizedBBox | null>(null);
  const [adjustDetecting, setAdjustDetecting] = useState<boolean>(false);
  const [adjustConfidence, setAdjustConfidence] = useState<number | null>(null);
  const [adjustManual, setAdjustManual] = useState<boolean>(false);
  const [mediaBust, setMediaBust] = useState<number>(0);
  const [multiVehicleFlag, setMultiVehicleFlag] = useState<boolean>(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  useEffect(() => {
    return () => {
      if (selectedPreviewUrl) {
        URL.revokeObjectURL(selectedPreviewUrl);
      }
    };
  }, [selectedPreviewUrl]);

  const [quote, setQuote] = useState<QuotePreview | null>(null);
  const [publishPackageCode, setPublishPackageCode] = useState<string>(
    packages[0]?.code ?? "sandbox_private_30d"
  );
  const [publishOrderId, setPublishOrderId] = useState<string>(paidOrders[0]?.id ?? "");
  const [publishAmountMinor, setPublishAmountMinor] = useState<string>("14800000");
  const [publishCurrency, setPublishCurrency] = useState<"BRL" | "PYG" | "USD">("BRL");
  const [publishCountry, setPublishCountry] = useState<"BR" | "PY">("BR");
  const [publishCity, setPublishCity] = useState<string>("São Paulo");
  const [publishRegion, setPublishRegion] = useState<string>("Zona Sul");
  const [publishDescription, setPublishDescription] = useState<string>(
    "Unidade preparada no AutoStudio com imagens públicas anonimizadas."
  );
  const [publishAcceptsExchange, setPublishAcceptsExchange] = useState<boolean>(true);
  const [publishedListingId, setPublishedListingId] = useState<string | null>(null);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function refreshActiveState(draftId: string) {
    const [detailRes, creditsRes, draftsRes] = await Promise.all([
      fetch(`/api/autostudio/drafts/${encodeURIComponent(draftId)}`, { cache: "no-store" }),
      fetch("/api/autostudio/credits", { cache: "no-store" }),
      fetch("/api/autostudio/drafts", { cache: "no-store" })
    ]);
    if (detailRes.ok) {
      const detail = (await detailRes.json()) as AutoStudioDraftDetail;
      setActiveDetail(detail);
    }
    if (creditsRes.ok) {
      const acct = (await creditsRes.json()) as AutoStudioCreditAccount;
      setCredits(acct);
    }
    if (draftsRes.ok) {
      const list = (await draftsRes.json()) as AutoStudioDraftSummary[];
      setDrafts(list);
    }
  }

  async function handleCreateDraft(event: FormEvent) {
    event.preventDefault();
    if (!selectedVehicleId || !draftTitle.trim()) return;
    setBusyAction("create-draft");
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/autostudio/drafts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId: selectedVehicleId,
          title: draftTitle.trim(),
          askingPriceMinor: askingPrice.trim() ? Number(askingPrice) : null,
          currencyCode,
          selectedTemplateId
        })
      });
      const body = (await res.json().catch(() => null)) as
        | (AutoStudioDraftSummary & { detail?: { message?: string } })
        | null;
      if (!res.ok || !body?.id) {
        setErrorMessage(body?.detail?.message ?? "Erro ao criar rascunho AutoStudio.");
        return;
      }
      await refreshActiveState(body.id);
      setStatusMessage("Rascunho criado e salvo automaticamente.");
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSelectDraft(draftId: string) {
    setBusyAction("select-draft");
    setQuote(null);
    setErrorMessage(null);
    try {
      await refreshActiveState(draftId);
    } finally {
      setBusyAction(null);
    }
  }

  async function runAutoDetectForFile(file: File) {
    const seq = ++uploadDetectSeqRef.current;
    setPlateDetecting(true);
    setPlateConfidence(null);
    setPlateManual(false);
    try {
      const res = await detectLicensePlateInBrowser(file);
      if (uploadDetectSeqRef.current !== seq) return;
      if (res.detected && res.bbox) {
        setPlateDetected(true);
        setPlateBbox(res.bbox);
        setPlateConfidence(res.confidence);
      } else {
        setPlateDetected(false);
        setPlateBbox(null);
        setPlateConfidence(0);
      }
    } catch {
      if (uploadDetectSeqRef.current !== seq) return;
      setPlateDetected(true);
      setPlateBbox([...DEFAULT_MANUAL_PLATE_BBOX] as NormalizedBBox);
      setPlateConfidence(0);
    } finally {
      if (uploadDetectSeqRef.current === seq) {
        setPlateDetecting(false);
      }
    }
  }

  function handleSkipUploadDetect() {
    uploadDetectSeqRef.current += 1;
    setPlateDetecting(false);
    setPlateDetected(true);
    setPlateBbox([...DEFAULT_MANUAL_PLATE_BBOX] as NormalizedBBox);
    setPlateConfidence(0);
    setPlateManual(true);
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    uploadDetectSeqRef.current += 1;
    const file = event.target.files?.[0] ?? null;
    if (selectedPreviewUrl) {
      URL.revokeObjectURL(selectedPreviewUrl);
    }
    setSelectedFile(file);
    setPlateBbox(null);
    setPlateConfidence(null);
    setPlateManual(false);
    if (file) {
      setSelectedPreviewUrl(URL.createObjectURL(file));
      void runAutoDetectForFile(file);
    } else {
      setPlateDetecting(false);
      setSelectedPreviewUrl(null);
    }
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
            plateBbox: adjustPlateDetected && adjustBbox ? adjustBbox : null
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
      await refreshActiveState(activeDetail.draft.id);
      setStatusMessage("Tarja atualizada e foto anonimizada regenerada com sucesso.");
    } finally {
      setBusyAction(null);
    }
  }

  async function performPhotoUpload(replaceExisting: boolean) {
    if (!activeDetail || !selectedFile) return;
    setBusyAction("upload");
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const form = new FormData();
      form.append("file", selectedFile);
      form.append("draftId", activeDetail.draft.id);
      form.append("captureStepCode", captureStepCode);
      form.append("plateDetected", plateDetected ? "true" : "false");
      if (plateDetected && plateBbox) {
        form.append("plateBboxJson", JSON.stringify(plateBbox));
      }
      form.append("vehiclesOfferedForSale", multiVehicleFlag ? "2" : "1");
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
        setErrorMessage(body?.detail?.message ?? "Falha no upload validado.");
        return;
      }
      if (selectedPreviewUrl) {
        URL.revokeObjectURL(selectedPreviewUrl);
      }
      setSelectedPreviewUrl(null);
      setSelectedFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setPlateBbox(null);
      setPlateConfidence(null);
      setPlateManual(false);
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
      await refreshActiveState(activeDetail.draft.id);
      setStatusMessage(
        replaceExisting
          ? "Foto substituída com sucesso no cofre privado e versão pública regenerada."
          : "Foto validada sem EXIF no cofre privado + versão pública gerada."
      );
    } finally {
      setConfirmReplaceOpen(false);
      setBusyAction(null);
    }
  }

  async function handleUploadPhoto(event: FormEvent) {
    event.preventDefault();
    if (!activeDetail || !selectedFile) return;
    if (
      captureStepCode !== "damages" &&
      (activeDetail.assets ?? []).some((a) => a.captureStepCode === captureStepCode)
    ) {
      setConfirmReplaceOpen(true);
      return;
    }
    await performPhotoUpload(false);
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
      await refreshActiveState(activeDetail.draft.id);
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
        setErrorMessage(body?.detail?.message ?? "Erro ao consultar orçamento.");
        return;
      }
      setQuote(body);
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCreateAndRunShowroom(simulateFailure: boolean) {
    const primaryAsset =
      activeDetail?.assets.find((a) => a.captureStepCode !== "damages") ?? activeDetail?.assets[0];
    if (!activeDetail || !primaryAsset) return;
    setBusyAction(simulateFailure ? "run-failure" : "run-showroom");
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const idemKey = `ui-${activeDetail.draft.id}-${selectedTemplateId}-${Date.now()}`;
      const createRes = await fetch("/api/autostudio/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: activeDetail.draft.id,
          mediaAssetId: primaryAsset.id,
          jobType: "showroom_compose",
          templateId: selectedTemplateId,
          idempotencyKey: idemKey,
          simulateFailure
        })
      });
      const job = (await createRes.json().catch(() => null)) as
        | { id?: string; detail?: { message?: string } }
        | null;
      if (!createRes.ok || !job?.id) {
        setErrorMessage(job?.detail?.message ?? "Falha ao reservar créditos para o job.");
        return;
      }

      const runRes = await fetch(`/api/autostudio/jobs/${encodeURIComponent(job.id)}/run`, {
        method: "POST"
      });
      const runPayload = (await runRes.json().catch(() => null)) as {
        status?: string;
        errorMessageSanitized?: string | null;
      } | null;

      await refreshActiveState(activeDetail.draft.id);
      setQuote(null);
      if (runPayload?.status === "failed") {
        setStatusMessage(
          runPayload.errorMessageSanitized ??
            "Falha técnica simulada: reserva liberada e créditos sandbox restituídos."
        );
      } else {
        setStatusMessage("Showroom virtual composto preservando 100% da carroceria real.");
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handleApprovalDecision(
    versionIds: string[],
    decision: "approved" | "rejected"
  ) {
    if (!activeDetail || versionIds.length === 0) return;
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
        return;
      }
      await refreshActiveState(activeDetail.draft.id);
      setStatusMessage(
        decision === "approved"
          ? "Versão aprovada e promovida para publicação controlada."
          : "Versão rejeitada pelo anunciante."
      );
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
      await refreshActiveState(activeDetail.draft.id);
      setStatusMessage("Relatório pré-venda atualizado com transparência e amostra real.");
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
        await refreshActiveState(activeDetail.draft.id);
      }
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePublishListing(event: FormEvent) {
    event.preventDefault();
    if (!activeDetail) return;
    setBusyAction("publish");
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/marketplace/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: activeDetail.draft.id,
          packageCode: publishPackageCode,
          publicationOrderId: publishOrderId || null,
          idempotencyKey: `pub-${activeDetail.draft.id}`,
          amountMinor: Number(publishAmountMinor),
          currencyCode: publishCurrency,
          countryCode: publishCountry,
          regionLabel: publishRegion.trim() || "Centro",
          city: publishCity.trim() || "São Paulo",
          description: publishDescription.trim(),
          acceptsExchange: publishAcceptsExchange
        })
      });
      const body = (await res.json().catch(() => null)) as {
        summary?: { id?: string };
        detail?: { message?: string };
      } | null;
      if (!res.ok || !body?.summary?.id) {
        setErrorMessage(body?.detail?.message ?? "Não foi possível publicar o rascunho.");
        return;
      }
      setPublishedListingId(body.summary.id);
      await refreshActiveState(activeDetail.draft.id);
      setStatusMessage("Anúncio publicado no Marketplace (pacote sandbox Etapa 06).");
    } finally {
      setBusyAction(null);
    }
  }

  const stepCounts = new Map<string, number>();
  for (const asset of activeDetail?.assets ?? []) {
    stepCounts.set(asset.captureStepCode, (stepCounts.get(asset.captureStepCode) ?? 0) + 1);
  }
  const uploadedStepCodes = new Set(stepCounts.keys());
  const selectedStepHasPhoto =
    captureStepCode !== "damages" && (stepCounts.get(captureStepCode) ?? 0) > 0;
  const activeStep = captureSteps.find((s) => s.code === captureStepCode) ?? captureSteps[0];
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
      await refreshActiveState(activeDetail.draft.id);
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
      await refreshActiveState(activeDetail.draft.id);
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
      form.append("plateDetected", "false");
      form.append("vehiclesOfferedForSale", "1");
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
      await refreshActiveState(activeDetail.draft.id);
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
      await refreshActiveState(activeDetail.draft.id);
      setStatusMessage("Nota e marcações da avaria salvas.");
    } finally {
      setBusyAction(null);
    }
  }

  const publicVersions = (activeDetail?.assets ?? []).flatMap((a) =>
    a.versions.filter((v) => v.versionKind !== "original_private")
  );
  const regularPublicVersions = publicVersions.filter((ver) => {
    const parent = activeDetail?.assets.find((a) => a.id === ver.mediaAssetId);
    return parent?.captureStepCode !== "damages";
  });
  const damagePublicVersions = publicVersions.filter((ver) => {
    const parent = activeDetail?.assets.find((a) => a.id === ver.mediaAssetId);
    return parent?.captureStepCode === "damages";
  });
  const orderedLightboxVersions = [...regularPublicVersions, ...damagePublicVersions];
  const reviewLightboxItems: LightboxPhotoItem[] = orderedLightboxVersions.map((ver) => {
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
  });
  const pendingApprovalIds = publicVersions
    .filter((v) => v.approvalStatus === "pending_approval")
    .map((v) => v.id);

  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <Badge variant="accent">{tStudio("badge")}</Badge>
            <h1 className="text-2xl font-bold text-[#F4F5F7]">{tStudio("title")}</h1>
            <p className="max-w-3xl text-sm text-[#969DA6]">{tStudio("subtitle")}</p>
            <p className="text-xs text-[#FF9140]">{tStudio("sandboxNotice")}</p>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/app/sell" className="text-xs font-semibold text-[#FF9140] hover:underline">
                Assistente Guiado de Venda
              </Link>
              <span className="text-[#363B42]">|</span>
              <Link href="/app/vehicles" className="text-xs text-[#FF9140] hover:underline">
                {tPortal("vehiclesShortcut")}
              </Link>
              <span className="text-[#363B42]">|</span>
              <Link href="/app" className="text-xs text-[#FF9140] hover:underline">
                ← {tPortal("backToHub")}
              </Link>
            </div>
            {credits ? (
              <div
                data-testid="credits-wallet-pill"
                className="flex items-center gap-2 rounded-lg border border-[#363B42] bg-[#282C31] px-3.5 py-2 text-xs tabular-nums"
              >
                <Coins className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                <span className="text-[#969DA6]">Sandbox:</span>
                <strong className="text-[#F4F5F7]">{credits.availableCredits} disp.</strong>
                <span className="text-[#969DA6]">({credits.reservedCredits} res.)</span>
              </div>
            ) : null}
          </div>
        </div>

        {statusMessage ? (
          <p
            role="status"
            data-testid="autostudio-status-msg"
            className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200"
          >
            {statusMessage}
          </p>
        ) : null}
        {errorMessage ? (
          <p
            role="alert"
            data-testid="autostudio-error-msg"
            className="mt-4 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
          >
            {errorMessage}
          </p>
        ) : null}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Coluna 1: Rascunho + Passos Guiados + Upload */}
        <div className="min-w-0 space-y-6">
          <Card className="min-w-0 overflow-hidden">
            <CardHeader>
              <CardTitle>{tStudio("createDraftTitle")}</CardTitle>
              <CardDescription>
                {drafts.length} rascunho(s) salvos · publicação controlada após aprovação das fotos
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {vehicles.length === 0 ? (
                <div className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3 text-xs">
                  <p className="text-[#969DA6]">
                    Cadastre uma unidade física primeiro para iniciar o preparo no AutoStudio.
                  </p>
                  <Link href="/app/vehicles" className="font-semibold text-[#FF9140] underline">
                    Ir para Cadastro de Unidades →
                  </Link>
                </div>
              ) : (
                <form onSubmit={handleCreateDraft} className="space-y-3">
                  <Select
                    label={tStudio("vehicleLabel")}
                    value={selectedVehicleId}
                    onChange={(e) => setSelectedVehicleId(e.target.value)}
                    data-testid="draft-vehicle-select"
                    options={vehicles.map((v) => ({
                      value: v.id,
                      label: `${v.configurationSummary ?? "Unidade"} · ${v.maskedIdentifier}`
                    }))}
                  />
                  <Input
                    label={tStudio("draftTitleLabel")}
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                    data-testid="draft-title-input"
                    required
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      label={tStudio("priceLabel")}
                      type="number"
                      min="0"
                      value={askingPrice}
                      onChange={(e) => setAskingPrice(e.target.value)}
                      placeholder="14500000"
                    />
                    <Select
                      label="Moeda"
                      value={currencyCode}
                      onChange={(e) =>
                        setCurrencyCode(e.target.value as "BRL" | "PYG" | "USD")
                      }
                      options={[
                        { value: "BRL", label: "BRL" },
                        { value: "PYG", label: "PYG" },
                        { value: "USD", label: "USD" }
                      ]}
                    />
                  </div>
                  <Button
                    type="submit"
                    variant="primary"
                    className="w-full"
                    loading={busyAction === "create-draft"}
                    data-testid="draft-create-btn"
                  >
                    {tStudio("createDraftBtn")}
                  </Button>
                </form>
              )}

              {drafts.length > 0 ? (
                <div className="space-y-2 border-t border-[#363B42] pt-3">
                  <p className="text-xs font-semibold text-[#969DA6]">Rascunhos da conta</p>
                  {drafts.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => void handleSelectDraft(d.id)}
                      data-testid={`draft-item-${d.id}`}
                      className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition ${
                        activeDetail?.draft.id === d.id
                          ? "border-[#FF6B00] bg-[#282C31]"
                          : "border-[#363B42] bg-[#1C1F23] hover:border-[#969DA6]"
                      }`}
                    >
                      <span className="truncate font-medium text-[#F4F5F7]">{d.title}</span>
                      <Badge variant={d.status === "ready" ? "ok" : "accent"}>{d.status}</Badge>
                    </button>
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Camera className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                {tStudio("captureTitle")}
              </CardTitle>
              <CardDescription>
                {vehicleCaptureSteps.filter((s) => uploadedStepCodes.has(s.code)).length} /{" "}
                {vehicleCaptureSteps.length} ângulos registrados
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <form onSubmit={handleUploadPhoto} className="space-y-3">
                <Select
                  label={tStudio("stepLabel")}
                  value={captureStepCode}
                  onChange={(e) => setCaptureStepCode(e.target.value)}
                  data-testid="capture-step-select"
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
                    htmlFor="autostudio-file-input"
                    className="block text-xs font-medium text-[#F4F5F7]"
                  >
                    Arquivo de foto (JPEG / PNG / WEBP)
                  </label>
                  <input
                    ref={fileInputRef}
                    id="autostudio-file-input"
                    data-testid="autostudio-file-input"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="block w-full max-w-full min-w-0 rounded-lg border border-[#363B42] bg-[#1C1F23] px-3 py-2 text-xs text-[#F4F5F7] file:mr-3 file:rounded file:border-0 file:bg-[#FF6B00] file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-[#121416]"
                  />
                </div>

                {selectedPreviewUrl ? (
                  <PlateMaskEditor
                    imageUrl={selectedPreviewUrl}
                    plateDetected={plateDetected}
                    bbox={plateBbox}
                    detecting={plateDetecting}
                    confidence={plateConfidence}
                    manuallyAdjusted={plateManual}
                    onChange={(next) => {
                      setPlateDetected(next.plateDetected);
                      setPlateBbox(next.bbox);
                      setPlateManual(next.manual);
                    }}
                    onRunAutoDetect={
                      selectedFile ? () => void runAutoDetectForFile(selectedFile) : undefined
                    }
                    onSkipDetect={handleSkipUploadDetect}
                  />
                ) : (
                  <Checkbox
                    id="plate-detected-check"
                    label={tStudio("plateToggle")}
                    checked={plateDetected}
                    onChange={(e) => setPlateDetected(e.target.checked)}
                  />
                )}

                <Checkbox
                  id="multi-vehicle-check"
                  data-testid="multi-vehicle-checkbox"
                  label={tStudio("multiVehicleToggle")}
                  checked={multiVehicleFlag}
                  onChange={(e) => setMultiVehicleFlag(e.target.checked)}
                />

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  disabled={!activeDetail || !selectedFile || plateDetecting}
                  loading={busyAction === "upload"}
                  data-testid="autostudio-upload-btn"
                >
                  <UploadCloud className="h-4 w-4" aria-hidden="true" />
                  {tStudio("uploadBtn")}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Coluna 2 e 3: Cenários, Orçamento, Comparador Antes/Depois, Moderação e Pré-Venda */}
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card className="min-w-0 overflow-hidden">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                {tStudio("showroomTitle")}
              </CardTitle>
              <CardDescription>
                9 cenários licenciados · preservação integral da carroceria real
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {templates.map((tpl) => {
                  const selected = selectedTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      data-testid={`template-card-${tpl.slug}`}
                      onClick={() => setSelectedTemplateId(tpl.id)}
                      className={`rounded-lg border p-3 text-left transition ${
                        selected
                          ? "border-[#FF6B00] bg-[#282C31]"
                          : "border-[#363B42] bg-[#1C1F23] hover:border-[#969DA6]"
                      }`}
                    >
                      <div
                        className="mb-2 h-8 w-full rounded"
                        style={{
                          background: `linear-gradient(180deg, ${tpl.paletteTopHex} 0%, ${tpl.paletteBottomHex} 62%, ${tpl.floorHex} 100%)`
                        }}
                      />
                      <p className="text-xs font-semibold text-[#F4F5F7]">
                        {isEs ? tpl.nameEs : tpl.namePt}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#969DA6]">
                        {tpl.isRecommended ? "Recomendado p/ perfil" : tpl.slug}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[#363B42] pt-3">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!activeDetail || activeDetail.assets.length === 0}
                  loading={busyAction === "quote"}
                  onClick={() => void handleQuoteShowroom()}
                  data-testid="showroom-quote-btn"
                >
                  {tStudio("quoteBtn")}
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={!activeDetail || activeDetail.assets.length === 0}
                  loading={busyAction === "run-showroom"}
                  onClick={() => void handleCreateAndRunShowroom(false)}
                  data-testid="showroom-run-btn"
                >
                  {tStudio("runShowroomBtn")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={!activeDetail || activeDetail.assets.length === 0}
                  loading={busyAction === "run-failure"}
                  onClick={() => void handleCreateAndRunShowroom(true)}
                  data-testid="showroom-fail-refund-btn"
                >
                  {tStudio("simulateFailureBtn")}
                </Button>
              </div>

              {quote ? (
                <div
                  data-testid="showroom-quote-panel"
                  className="rounded-lg border border-[#FF6B00]/50 bg-[#1C1F23] p-3 text-xs"
                >
                  <p className="font-semibold text-[#F4F5F7]">{quote.notice}</p>
                  <p className="mt-1 text-[#969DA6] tabular-nums">
                    Custo: <strong className="text-[#FF9140]">{quote.quotedCredits} crédito(s)</strong>{" "}
                    · Disponível agora: {quote.availableCredits}
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <ImageIcon className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                    {tStudio("comparatorTitle")}
                  </CardTitle>
                  <CardDescription>
                    Originais permanecem em cofre privado; versões públicas passam por aprovação
                  </CardDescription>
                </div>
                {pendingApprovalIds.length > 0 ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={busyAction === "approval-approved"}
                    onClick={() => void handleApprovalDecision(pendingApprovalIds, "approved")}
                    data-testid="approve-all-btn"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    {tStudio("approveAllBtn")} ({pendingApprovalIds.length})
                  </Button>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {regularPublicVersions.length === 0 ? (
                <p className="text-xs text-[#969DA6]">
                  Envie uma foto e execute o showroom para comparar antes/depois aqui.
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
                      data-testid={`media-version-${ver.versionKind}`}
                      className={`space-y-2.5 rounded-lg border bg-[#1C1F23] p-3 ${
                        isDamage ? "border-amber-500/40" : "border-[#363B42]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={ver.isVirtualEnvironment ? "accent" : "default"}>
                            {ver.isVirtualEnvironment ? "Ambiente virtual" : "Original anonimizada"}
                          </Badge>
                          {isDamage ? (
                            <Badge variant="warning">
                              Avaria: {getDamageTypeLabel(parentAsset?.damageType, isEs)}
                            </Badge>
                          ) : null}
                        </div>
                        <Badge variant={ver.approvalStatus === "approved" ? "ok" : "warning"}>
                          {ver.approvalStatus}
                        </Badge>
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
                          data-testid={`expand-photo-${ver.id}`}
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
                        <span>Scope: {ver.storageScope}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          onClick={() => void handleApprovalDecision([ver.id], "approved")}
                          data-testid={`approve-ver-${ver.id}`}
                        >
                          {tStudio("approveBtn")}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleApprovalDecision([ver.id], "rejected")}
                        >
                          {tStudio("rejectBtn")}
                        </Button>
                        {parentAsset ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenAdjustPlate(parentAsset)}
                            data-testid={
                              ver.isVirtualEnvironment
                                ? `adjust-plate-showroom-${ver.mediaAssetId}`
                                : `adjust-plate-${ver.mediaAssetId}`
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
                          data-testid={`delete-asset-${ver.mediaAssetId}`}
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
            </CardContent>
          </Card>

          {/* Seção dedicada de Avarias, Retoques & Transparência */}
          <Card className="border-amber-500/30" data-testid="autostudio-damages-card">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2 text-amber-300">
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Avarias, Retoques &amp; Transparência
                  </CardTitle>
                  <CardDescription>
                    Registre riscos, amassados ou retoques realizados (até{" "}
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
                  id="autostudio-no-damages-check"
                  label="Sem defeitos a serem expostos"
                  disabled={!activeDetail || damagePublicVersions.length > 0 || busyAction === "no-damages"}
                  checked={Boolean(activeDetail?.draft.noDamagesDeclared)}
                  onChange={(e) => void handleToggleNoDamages(e.target.checked)}
                  data-testid="autostudio-no-damages-checkbox"
                />
                {activeDetail?.draft.noDamagesDeclared && damagePublicVersions.length === 0 ? (
                  <p className="text-[11px] text-emerald-300">
                    Será exibido no anúncio: Vendedor informa ausência de problemas a serem mostrados.
                  </p>
                ) : null}
              </div>

              {activeDetail && damagePublicVersions.length < MAX_DAMAGE_PHOTOS_PER_DRAFT ? (
                <div className="grid grid-cols-1 gap-3 rounded-lg border border-amber-500/30 bg-[#1C1F23] p-3 sm:grid-cols-2">
                  <Select
                    label="Tipo de avaria / detalhe"
                    value={damageType}
                    onChange={(e) => setDamageType(e.target.value as DamageTypeCode)}
                    data-testid="autostudio-damage-type-select"
                    options={DAMAGE_TYPE_OPTIONS.map((opt) => ({
                      value: opt.value,
                      label: isEs ? opt.labelEs : opt.labelPt
                    }))}
                  />
                  <div className="space-y-1">
                    <label
                      htmlFor="autostudio-damage-file-input"
                      className="block text-xs font-medium text-[#F4F5F7]"
                    >
                      Adicionar foto (envio imediato, sem tarja automática)
                    </label>
                    <input
                      ref={damageFileInputRef}
                      id="autostudio-damage-file-input"
                      data-testid="autostudio-damage-file-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      disabled={busyAction === "upload-damage"}
                      onChange={(e) => void handleUploadDamagePhoto(e)}
                      className="block w-full rounded-lg border border-[#363B42] bg-[#121416] px-3 py-1.5 text-xs text-[#F4F5F7] file:mr-2 file:rounded file:border-0 file:bg-[#FF6B00] file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-[#121416] disabled:opacity-50"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <div className="flex items-center justify-between">
                      <label htmlFor="autostudio-damage-notes" className="font-medium text-[#F4F5F7]">
                        Nota explicativa (opcional)
                      </label>
                      <span className="text-[11px] text-[#969DA6] tabular-nums">
                        {damageNotes.length}/{MAX_DAMAGE_NOTES_LEN}
                      </span>
                    </div>
                    <textarea
                      id="autostudio-damage-notes"
                      rows={2}
                      maxLength={MAX_DAMAGE_NOTES_LEN}
                      value={damageNotes}
                      onChange={(e) => setDamageNotes(e.target.value.slice(0, MAX_DAMAGE_NOTES_LEN))}
                      placeholder="Ex.: Para-choque com pintura feita, não houve choque e somente ralado."
                      data-testid="autostudio-damage-notes-input"
                      className="w-full rounded-lg border border-[#363B42] bg-[#121416] px-3 py-2 text-xs text-[#F4F5F7]"
                    />
                  </div>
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
                        className="space-y-2.5 rounded-lg border border-amber-500/40 bg-[#1C1F23] p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <Badge variant="warning">
                            {getDamageTypeLabel(parentAsset?.damageType, isEs)}
                          </Badge>
                          <Badge variant={ver.approvalStatus === "approved" ? "ok" : "warning"}>
                            {ver.approvalStatus}
                          </Badge>
                        </div>
                        <DamagePhotoOverlay
                          src={`/api/autostudio/media/${encodeURIComponent(ver.id)}${mediaBust ? `?t=${mediaBust}` : ""}`}
                          alt={`Avaria: ${getDamageTypeLabel(parentAsset?.damageType, isEs)}`}
                          markers={parentAsset?.damageMarkers ?? []}
                          onExpand={() => setLightboxIndex(lbIdx)}
                          expandTestId={`expand-photo-${ver.id}`}
                        />
                        {parentAsset?.damageNotes ? (
                          <p className="rounded bg-[#282C31] px-2.5 py-1.5 text-[11px] text-amber-200">
                            {parentAsset.damageNotes}
                          </p>
                        ) : (
                          <p className="text-[11px] italic text-[#969DA6]">
                            Sem nota — clique em &ldquo;Editar nota e marcação&rdquo; para descrever.
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            onClick={() => void handleApprovalDecision([ver.id], "approved")}
                            data-testid={`approve-ver-${ver.id}`}
                          >
                            {tStudio("approveBtn")}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => void handleApprovalDecision([ver.id], "rejected")}
                          >
                            {tStudio("rejectBtn")}
                          </Button>
                          {parentAsset ? (
                            <>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => handleOpenEditDamage(parentAsset)}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                Editar nota e marcação
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handleOpenAdjustPlate(parentAsset)}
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

          {/* Estado dos Pneus */}
          {activeDetail ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Disc className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                  Estado dos Pneus (Opcional)
                </CardTitle>
                <CardDescription>
                  Informe o estado estimado de vida útil dos pneus dianteiros e traseiros.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Select
                    label="Pneus dianteiros"
                    value={activeDetail.draft.frontTiresCondition ?? ""}
                    disabled={busyAction === "tires-front"}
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
          ) : null}

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Moderação + Carteira Ledger */}
            <Card className="min-w-0 overflow-hidden">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                  {tStudio("moderationTitle")}
                </CardTitle>
                <CardDescription>Uma unidade física à venda por rascunho</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {(activeDetail?.moderationCases ?? []).length === 0 ? (
                  <div className="flex items-center gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3 text-[#969DA6]">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    Nenhuma pendência de moderação neste rascunho.
                  </div>
                ) : (
                  activeDetail?.moderationCases.map((mc) => (
                    <div
                      key={mc.id}
                      data-testid={`moderation-case-${mc.caseType}`}
                      className="space-y-1.5 rounded-lg border border-amber-500/40 bg-amber-950/20 p-3"
                    >
                      <div className="flex items-center justify-between">
                        <strong className="text-[#F4F5F7]">{mc.caseType}</strong>
                        <Badge variant="warning">{mc.status}</Badge>
                      </div>
                      <p className="text-[#F4F5F7]">{mc.summary}</p>
                      <p className="text-[#969DA6]">{mc.suggestedAction}</p>
                    </div>
                  ))
                )}

                {credits && credits.recentLedger.length > 0 ? (
                  <div className="space-y-1.5 border-t border-[#363B42] pt-3">
                    <p className="font-semibold text-[#F4F5F7]">{tStudio("creditsTitle")}</p>
                    <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                      {credits.recentLedger.slice(0, 6).map((entry) => (
                        <div
                          key={entry.id}
                          className="flex min-w-0 items-center justify-between gap-2 rounded border border-[#363B42] bg-[#1C1F23] px-2.5 py-1.5 text-[11px] tabular-nums"
                        >
                          <span className="min-w-0 flex-1 truncate text-[#969DA6]">
                            {entry.description}
                          </span>
                          <strong
                            className={`shrink-0 ${
                              entry.deltaAvailable >= 0 ? "text-emerald-300" : "text-[#FF9140]"
                            }`}
                          >
                            {entry.deltaAvailable >= 0
                              ? `+${entry.deltaAvailable}`
                              : entry.deltaAvailable}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            {/* Relatório Pré-Venda F1 */}
            <Card className="min-w-0 overflow-hidden">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <FileCheck2 className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                      {tStudio("presaleTitle")}
                    </CardTitle>
                    <CardDescription>Transparência e melhorias opcionais</CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={!activeDetail}
                    loading={busyAction === "presale"}
                    onClick={() => void handleGeneratePresaleReport()}
                    data-testid="presale-generate-btn"
                  >
                    {tStudio("generateReportBtn")}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                {!activeDetail?.latestPresaleReport ? (
                  <p className="text-[#969DA6]">
                    Gere o relatório pré-venda para avaliar cobertura fotográfica, completude e
                    recomendações sem diagnóstico mecânico automático.
                  </p>
                ) : (
                  <div data-testid="presale-report-panel" className="space-y-3">
                    <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3 tabular-nums">
                      <div>
                        <span className="text-[#969DA6]">Completude</span>
                        <p className="text-base font-bold text-[#F4F5F7]">
                          {activeDetail.latestPresaleReport.completenessScore}/100
                        </p>
                      </div>
                      <div>
                        <span className="text-[#969DA6]">Cobertura fotos</span>
                        <p className="text-base font-bold text-[#F4F5F7]">
                          {activeDetail.latestPresaleReport.photoCoveragePct}%
                        </p>
                      </div>
                      <div className="col-span-2 border-t border-[#363B42] pt-2">
                        <span className="text-[#969DA6]">Referência de preço (amostra real):</span>
                        <p className="font-semibold text-[#FF9140]">
                          Amostra insuficiente (não inventado ·{" "}
                          {activeDetail.latestPresaleReport.priceSampleSize} comparáveis ·{" "}
                          {activeDetail.latestPresaleReport.priceRegionLabel})
                        </p>
                      </div>
                    </div>

                    <p className="rounded border border-[#363B42] bg-[#1C1F23] p-2.5 text-[11px] text-[#969DA6]">
                      {activeDetail.latestPresaleReport.disclaimerText}
                    </p>

                    <div className="space-y-2">
                      {activeDetail.latestPresaleReport.recommendations.map((rec) => (
                        <div
                          key={rec.id}
                          data-testid={`presale-rec-${rec.category}`}
                          className="space-y-1.5 rounded-lg border border-[#363B42] bg-[#1C1F23] p-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#F4F5F7]">{rec.title}</span>
                            <Badge variant={rec.status === "dismissed" ? "default" : "accent"}>
                              {rec.status}
                            </Badge>
                          </div>
                          <p className="text-[#969DA6]">{rec.description}</p>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleUpdateRecommendation(rec.id, "resolved")}
                              className="rounded border border-[#363B42] px-2 py-0.5 text-[11px] text-[#F4F5F7] hover:border-[#FF6B00]"
                            >
                              Já solucionado
                            </button>
                            <button
                              type="button"
                              data-testid={`dismiss-rec-${rec.category}`}
                              onClick={() => void handleUpdateRecommendation(rec.id, "dismissed")}
                              className="rounded border border-[#363B42] px-2 py-0.5 text-[11px] text-[#969DA6] hover:text-[#F4F5F7]"
                            >
                              Dispensar opcional
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <Card className="min-w-0 overflow-hidden">
            <CardHeader>
              <CardTitle>{tStudio("publishTitle")}</CardTitle>
              <CardDescription>
                Exige rascunho pronto (`ready`), zero pendências de moderação e fotos aprovadas
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {publishedListingId ? (
                <div
                  data-testid="publish-success-banner"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/40 bg-emerald-950/30 p-3"
                >
                  <span className="font-semibold text-emerald-200">
                    Anúncio ativo no Marketplace (sandbox).
                  </span>
                  <Link
                    href={`/marketplace/${publishedListingId}`}
                    data-testid="view-published-listing-link"
                    className="rounded-md bg-[#FF6B00] px-3 py-1.5 font-semibold text-[#121416] hover:bg-[#FF9140]"
                  >
                    Ver anúncio publicado →
                  </Link>
                </div>
              ) : null}

              {!activeDetail ? (
                <p className="text-[#969DA6]">Crie ou selecione um rascunho primeiro.</p>
              ) : activeDetail.draft.status === "published" ? (
                <p className="text-emerald-300">
                  Este rascunho já foi publicado no Marketplace.
                </p>
              ) : activeDetail.draft.status !== "ready" ? (
                <p className="rounded-lg border border-[#363B42] bg-[#1C1F23] p-3 text-[#969DA6]">
                  Status atual: <strong className="text-[#FF9140]">{activeDetail.draft.status}</strong>.
                  Aprove ao menos uma foto pública acima para desbloquear a publicação controlada.
                </p>
              ) : (
                <form onSubmit={handlePublishListing} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Select
                      label="Pacote / Assinatura Sandbox"
                      value={publishPackageCode}
                      onChange={(e) => setPublishPackageCode(e.target.value)}
                      data-testid="publish-package-select"
                      options={(packages.length > 0
                        ? packages
                        : [
                            {
                              code: "sandbox_private_30d",
                              namePt: "Pacote Particular 30 dias (Sandbox)",
                              nameEs: "Paquete Particular 30 días (Sandbox)"
                            }
                          ]
                      ).map((pkg) => ({
                        value: pkg.code,
                        label: isEs ? pkg.nameEs : pkg.namePt
                      }))}
                    />
                    {paidOrders.length > 0 ? (
                      <Select
                        label="Ordem Paga (Sandbox — inicia prazo ao publicar)"
                        value={publishOrderId}
                        onChange={(e) => setPublishOrderId(e.target.value)}
                        data-testid="publish-order-select"
                        options={[
                          { value: "", label: "Publicação direta sandbox" },
                          ...paidOrders.map((ord) => ({
                            value: ord.id,
                            label: `${ord.packageCode} (${ord.id.slice(0, 8)})`
                          }))
                        ]}
                      />
                    ) : null}
                    <Input
                      label="Preço anunciado (unidade mínima)"
                      type="number"
                      min="1"
                      value={publishAmountMinor}
                      onChange={(e) => setPublishAmountMinor(e.target.value)}
                      data-testid="publish-amount-input"
                      required
                    />
                    <Select
                      label="Moeda"
                      value={publishCurrency}
                      onChange={(e) =>
                        setPublishCurrency(e.target.value as "BRL" | "PYG" | "USD")
                      }
                      options={[
                        { value: "BRL", label: "BRL" },
                        { value: "PYG", label: "PYG" },
                        { value: "USD", label: "USD" }
                      ]}
                    />
                    <Select
                      label="País"
                      value={publishCountry}
                      onChange={(e) => setPublishCountry(e.target.value as "BR" | "PY")}
                      options={[
                        { value: "BR", label: "Brasil (BR)" },
                        { value: "PY", label: "Paraguay (PY)" }
                      ]}
                    />
                    <Input
                      label="Cidade"
                      value={publishCity}
                      onChange={(e) => setPublishCity(e.target.value)}
                      data-testid="publish-city-input"
                      required
                    />
                    <Input
                      label="Região aproximada"
                      value={publishRegion}
                      onChange={(e) => setPublishRegion(e.target.value)}
                      required
                    />
                  </div>
                  <Input
                    label="Descrição comercial transparente"
                    value={publishDescription}
                    onChange={(e) => setPublishDescription(e.target.value)}
                    data-testid="publish-description-input"
                    required
                  />
                  <Checkbox
                    id="publish-accepts-exchange"
                    label="Aceita permuta"
                    checked={publishAcceptsExchange}
                    onChange={(e) => setPublishAcceptsExchange(e.target.checked)}
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    loading={busyAction === "publish"}
                    data-testid="publish-submit-btn"
                  >
                    Publicar anúncio no Marketplace (Sandbox)
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      <Dialog
        open={confirmReplaceOpen}
        onClose={() => {
          if (busyAction !== "upload") setConfirmReplaceOpen(false);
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
            onClick={() => setConfirmReplaceOpen(false)}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            loading={busyAction === "upload"}
            onClick={() => void performPhotoUpload(true)}
            data-testid="confirm-replace-photo-btn"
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
                  data-testid="save-adjusted-plate-btn"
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
                  data-testid="save-damage-details-btn"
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
