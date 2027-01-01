"use client";

import Image from "next/image";
import Link from "next/link";
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  Maximize2,
  Pencil,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload
} from "lucide-react";
import { useMemo, useRef, useState, type ChangeEvent } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import { DEFAULT_MANUAL_PLATE_BBOX } from "@automotive-platform/validation";
import type {
  AutoStudioCaptureStep,
  AutoStudioDraftDetail,
  AutoStudioMediaAsset,
  AutoStudioTemplate
} from "@/components/autostudio/autostudio-workspace";
import { DamageMarkerEditor } from "@/components/autostudio/damage-marker-editor";
import { PlateMaskEditor } from "@/components/autostudio/plate-mask-editor";
import { DamagePhotoOverlay } from "@/components/marketplace/damage-photo-overlay";
import {
  DAMAGE_TYPE_OPTIONS,
  MAX_DAMAGE_NOTES_LEN,
  MAX_DAMAGE_PHOTOS_PER_DRAFT,
  getDamageRepairBadgeLabel,
  getDamageTypeLabel,
  type DamageMarkerPoint,
  type DamagePhotoStage,
  type DamageTypeCode
} from "@/lib/damage-types";
import { detectLicensePlateInBrowser, type NormalizedBBox } from "@/lib/plate-detector";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PhotoLightbox, type LightboxPhotoItem } from "@/components/ui/photo-lightbox";
import { Select } from "@/components/ui/select";

interface Step2PhotosStudioProps {
  locale: SupportedLocale;
  draftDetail: AutoStudioDraftDetail;
  captureSteps: readonly AutoStudioCaptureStep[];
  templates: readonly AutoStudioTemplate[];
  selectedTemplateId: string;
  onSelectTemplate: (templateId: string) => void;
  onRefreshDraft: () => Promise<void>;
  onBack: () => void;
  onContinue: () => void;
}

const NON_PLATE_STEPS = new Set([
  "dashboard",
  "front_seats",
  "rear_seats",
  "trunk",
  "engine_bay",
  "wheels_tires",
  "odometer",
  "damages"
]);

function sortCaptureSteps(steps: readonly AutoStudioCaptureStep[]): AutoStudioCaptureStep[] {
  return [...steps].sort((a, b) => a.sortOrder - b.sortOrder);
}

function findNextPendingStepCode(
  sortedSteps: readonly AutoStudioCaptureStep[],
  uploadedCodes: ReadonlySet<string>,
  currentCode?: string
): string {
  const nonDamageSteps = sortedSteps.filter((s) => s.code !== "damages");
  if (nonDamageSteps.length === 0) {
    return sortedSteps[0]?.code ?? "front_left_34";
  }

  if (currentCode && currentCode !== "damages") {
    const curIdx = nonDamageSteps.findIndex((s) => s.code === currentCode);
    if (curIdx >= 0) {
      for (let i = curIdx + 1; i < nonDamageSteps.length; i += 1) {
        const candidate = nonDamageSteps[i];
        if (candidate && !uploadedCodes.has(candidate.code)) {
          return candidate.code;
        }
      }
    }
  }

  const firstPending = nonDamageSteps.find((s) => !uploadedCodes.has(s.code));
  if (firstPending) {
    return firstPending.code;
  }

  const damagesStep = sortedSteps.find((s) => s.code === "damages");
  if (damagesStep) {
    return damagesStep.code;
  }
  return nonDamageSteps[0]?.code ?? "front_left_34";
}

function buildUploadStepQueue(
  sortedSteps: readonly AutoStudioCaptureStep[],
  uploadedCodes: ReadonlySet<string>,
  startCode: string,
  fileCount: number
): string[] {
  if (startCode === "damages") {
    return Array.from({ length: fileCount }, () => "damages");
  }
  const nonDamageSteps = sortedSteps.filter((s) => s.code !== "damages");
  const startIdx = Math.max(
    0,
    nonDamageSteps.findIndex((s) => s.code === startCode)
  );
  const queue: string[] = [nonDamageSteps[startIdx]?.code ?? startCode];
  if (fileCount <= 1) return queue;

  for (let i = startIdx + 1; i < nonDamageSteps.length && queue.length < fileCount; i += 1) {
    const candidate = nonDamageSteps[i];
    if (candidate && !uploadedCodes.has(candidate.code) && !queue.includes(candidate.code)) {
      queue.push(candidate.code);
    }
  }
  for (let i = 0; i < startIdx && queue.length < fileCount; i += 1) {
    const candidate = nonDamageSteps[i];
    if (candidate && !uploadedCodes.has(candidate.code) && !queue.includes(candidate.code)) {
      queue.push(candidate.code);
    }
  }
  return queue;
}

export function Step2PhotosStudio({
  locale,
  draftDetail,
  captureSteps,
  templates,
  selectedTemplateId,
  onSelectTemplate,
  onRefreshDraft,
  onBack,
  onContinue
}: Step2PhotosStudioProps) {
  const isEs = locale === "es-PY";
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const damageBeforeInputRef = useRef<HTMLInputElement | null>(null);
  const damageAfterInputRef = useRef<HTMLInputElement | null>(null);
  const sortedSteps = useMemo(() => sortCaptureSteps(captureSteps), [captureSteps]);
  const stepMetaByCode = useMemo(() => {
    const map = new Map<string, { step: AutoStudioCaptureStep; orderNumber: number }>();
    sortedSteps.forEach((step, index) => {
      map.set(step.code, { step, orderNumber: index + 1 });
    });
    return map;
  }, [sortedSteps]);

  const [selectedStepCode, setSelectedStepCode] = useState<string>(() => {
    const initialSorted = sortCaptureSteps(captureSteps);
    const initialUploaded = new Set(draftDetail.assets.map((a) => a.captureStepCode));
    return findNextPendingStepCode(initialSorted, initialUploaded);
  });
  const [uploading, setUploading] = useState(false);
  const [busyAssetId, setBusyAssetId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Editor de tarja de placa
  const [editingPlateAsset, setEditingPlateAsset] = useState<AutoStudioMediaAsset | null>(null);
  const [plateEnabled, setPlateEnabled] = useState(true);
  const [plateBbox, setPlateBbox] = useState<NormalizedBBox>(DEFAULT_MANUAL_PLATE_BBOX);

  // Editor de avaria
  const [damageType, setDamageType] = useState<DamageTypeCode>("scratch");
  const [damageNotes, setDamageNotes] = useState("");
  const [damageRepaired, setDamageRepaired] = useState<boolean>(false);
  const [activeDamageGroupId, setActiveDamageGroupId] = useState<string>(() =>
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `dmg-${Date.now()}`
  );
  const [editingDamageAsset, setEditingDamageAsset] = useState<AutoStudioMediaAsset | null>(null);
  const [editDamageType, setEditDamageType] = useState<DamageTypeCode>("scratch");
  const [editDamageNotes, setEditDamageNotes] = useState("");
  const [editDamageMarkers, setEditDamageMarkers] = useState<DamageMarkerPoint[]>([]);
  const [editDamageRepaired, setEditDamageRepaired] = useState<boolean>(false);
  const [editDamageStage, setEditDamageStage] = useState<DamagePhotoStage>("single");

  function generateDamageGroupId(): string {
    return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `dmg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }

  const orderedAssets = useMemo(() => {
    return [...draftDetail.assets].sort((a, b) => {
      const aDmg = a.captureStepCode === "damages" ? 1 : 0;
      const bDmg = b.captureStepCode === "damages" ? 1 : 0;
      if (aDmg !== bDmg) return aDmg - bDmg;
      const aOrder = stepMetaByCode.get(a.captureStepCode)?.orderNumber ?? 999;
      const bOrder = stepMetaByCode.get(b.captureStepCode)?.orderNumber ?? 999;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return a.createdAt.localeCompare(b.createdAt);
    });
  }, [draftDetail.assets, stepMetaByCode]);

  const uploadedStepCodes = useMemo(
    () => new Set(orderedAssets.map((a) => a.captureStepCode)),
    [orderedAssets]
  );
  const nonDamageSteps = useMemo(
    () => sortedSteps.filter((s) => s.code !== "damages"),
    [sortedSteps]
  );
  const completedNonDamageCount = useMemo(
    () => nonDamageSteps.filter((s) => uploadedStepCodes.has(s.code)).length,
    [nonDamageSteps, uploadedStepCodes]
  );
  const nextPendingStepCode = useMemo(
    () => findNextPendingStepCode(sortedSteps, uploadedStepCodes),
    [sortedSteps, uploadedStepCodes]
  );
  const activeStepMeta =
    stepMetaByCode.get(selectedStepCode) ??
    (sortedSteps[0] ? { step: sortedSteps[0], orderNumber: 1 } : null);
  const nextPendingStepMeta = stepMetaByCode.get(nextPendingStepCode) ?? null;

  const damageCount = orderedAssets.filter((a) => a.captureStepCode === "damages").length;
  const approvedPublicVersions = orderedAssets.flatMap((a) =>
    a.versions
      .filter((v) => v.versionKind !== "original_private" && v.approvalStatus === "approved")
      .map((v) => ({ asset: a, version: v }))
  );

  const lightboxItems: LightboxPhotoItem[] = approvedPublicVersions.map(({ asset, version }, i) => {
    const meta = stepMetaByCode.get(asset.captureStepCode);
    const stepTitle = meta ? (isEs ? meta.step.titleEs : meta.step.titlePt) : asset.captureStepCode;
    return {
      id: version.id,
      url: `/api/autostudio/media/${encodeURIComponent(version.id)}`,
      alt: `${draftDetail.draft.title} · Foto ${i + 1}`,
      title: meta ? `#${meta.orderNumber} · ${stepTitle}` : stepTitle,
      badgeLabel: version.isVirtualEnvironment
        ? isEs
          ? "Showroom virtual"
          : "Showroom virtual"
        : isEs
          ? "Foto anonimizada"
          : "Foto anonimizada"
    };
  });

  function formatStepLabel(stepCode: string): string {
    const meta = stepMetaByCode.get(stepCode);
    if (!meta) return stepCode;
    return `#${meta.orderNumber} ${isEs ? meta.step.titleEs : meta.step.titlePt}`;
  }

  async function handleDamageStageFileChange(
    stage: "before" | "after",
    e: ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const existingSameSlot = orderedAssets.find(
      (a) =>
        a.captureStepCode === "damages" &&
        a.damageGroupId === activeDamageGroupId &&
        a.damagePhotoStage === stage
    );
    if (!existingSameSlot && damageCount >= MAX_DAMAGE_PHOTOS_PER_DRAFT) {
      setErrorMsg(
        isEs
          ? `Límite de ${MAX_DAMAGE_PHOTOS_PER_DRAFT} fotos de daños alcanzado.`
          : `Limite de ${MAX_DAMAGE_PHOTOS_PER_DRAFT} fotos de avarias atingido.`
      );
      return;
    }

    setUploading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const form = new FormData();
      form.append("draftId", draftDetail.draft.id);
      form.append("captureStepCode", "damages");
      form.append("replaceExisting", "true");
      form.append("file", file);
      form.append("plateDetected", "false");
      form.append("vehiclesOfferedForSale", "1");
      form.append("autoApprove", "true");
      form.append("damageType", damageType);
      if (damageNotes.trim()) {
        form.append("damageNotes", damageNotes.trim());
      }
      form.append("damageRepaired", "true");
      form.append("damagePhotoStage", stage);
      form.append("damageGroupId", activeDamageGroupId);

      const upRes = await fetch("/api/autostudio/upload", {
        method: "POST",
        body: form
      });
      const upBody = (await upRes.json().catch(() => null)) as {
        detail?: { message?: string };
      } | null;
      if (!upRes.ok) {
        setErrorMsg(upBody?.detail?.message ?? "Erro ao enviar a foto de avaria.");
        return;
      }
      await onRefreshDraft();
      setStatusMsg(
        stage === "before"
          ? isEs
            ? "Foto de Antes guardada. Ahora puedes subir la foto de Después."
            : "Foto do Antes salva. Agora você pode enviar a foto do Depois."
          : isEs
            ? "Foto de Después guardada y vinculada al historial del vehículo."
            : "Foto do Depois salva e vinculada ao histórico do veículo."
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const rawFiles = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (rawFiles.length === 0) return;

    // Avaria não reparada permite somente 1 foto por registro
    const files =
      selectedStepCode === "damages" && !damageRepaired ? rawFiles.slice(0, 1) : rawFiles;

    if (selectedStepCode === "damages") {
      const availableSlots = MAX_DAMAGE_PHOTOS_PER_DRAFT - damageCount;
      if (availableSlots <= 0) {
        setErrorMsg(
          isEs
            ? `Límite de ${MAX_DAMAGE_PHOTOS_PER_DRAFT} fotos de daños alcanzado.`
            : `Limite de ${MAX_DAMAGE_PHOTOS_PER_DRAFT} fotos de avarias atingido.`
        );
        return;
      }
    }

    const stepQueue = buildUploadStepQueue(
      sortedSteps,
      uploadedStepCodes,
      selectedStepCode,
      files.length
    );
    const filesToUpload = files.slice(0, stepQueue.length);
    const skippedExtraCount = files.length - filesToUpload.length;

    setUploading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const uploadedInBatch = new Set(uploadedStepCodes);
    const uploadedLabels: string[] = [];
    let lastUploadedCode = selectedStepCode;

    try {
      for (let idx = 0; idx < filesToUpload.length; idx += 1) {
        const file = filesToUpload[idx];
        const targetStepCode = stepQueue[idx];
        if (!file || !targetStepCode) continue;

        let plateDetected = false;
        let bbox: NormalizedBBox | null = null;
        if (!NON_PLATE_STEPS.has(targetStepCode)) {
          try {
            const detected = await detectLicensePlateInBrowser(file);
            if (detected.detected && detected.bbox) {
              plateDetected = true;
              bbox = detected.bbox;
            }
          } catch {
            // Segue upload sem bloquear se detector local indisponível
          }
        }

        const form = new FormData();
        form.append("draftId", draftDetail.draft.id);
        form.append("captureStepCode", targetStepCode);
        form.append("replaceExisting", targetStepCode !== "damages" ? "true" : "false");
        form.append("file", file);
        form.append("plateDetected", plateDetected ? "true" : "false");
        if (bbox) {
          form.append("plateBboxJson", JSON.stringify(bbox));
        }
        form.append("vehiclesOfferedForSale", "1");
        form.append("autoApprove", "true");
        if (targetStepCode === "damages") {
          form.append("damageType", damageType);
          if (damageNotes.trim()) {
            form.append("damageNotes", damageNotes.trim());
          }
          form.append("damageRepaired", "false");
          form.append("damagePhotoStage", "single");
          form.append("damageGroupId", generateDamageGroupId());
        }

        const upRes = await fetch("/api/autostudio/upload", {
          method: "POST",
          body: form
        });
        const upBody = (await upRes.json().catch(() => null)) as {
          detail?: { message?: string };
        } | null;
        if (!upRes.ok) {
          setErrorMsg(upBody?.detail?.message ?? "Erro ao enviar a foto.");
          break;
        }
        uploadedInBatch.add(targetStepCode);
        uploadedLabels.push(formatStepLabel(targetStepCode));
        lastUploadedCode = targetStepCode;
      }

      if (uploadedLabels.length > 0) {
        if (selectedStepCode === "damages") {
          setDamageNotes("");
          setActiveDamageGroupId(generateDamageGroupId());
        }
        await onRefreshDraft();

        const extraNotice =
          skippedExtraCount > 0
            ? isEs
              ? ` (${skippedExtraCount} archivo(s) excedente(s) ignorado(s)).`
              : ` (${skippedExtraCount} arquivo(s) excedente(s) ignorado(s)).`
            : "";

        if (selectedStepCode !== "damages") {
          const nextStepCode = findNextPendingStepCode(
            sortedSteps,
            uploadedInBatch,
            lastUploadedCode
          );
          setSelectedStepCode(nextStepCode);
          const nextLabel = formatStepLabel(nextStepCode);
          const sentSummary =
            uploadedLabels.length === 1
              ? uploadedLabels[0]
              : `${uploadedLabels.length} fotos (${uploadedLabels[0]} → ${uploadedLabels[uploadedLabels.length - 1]})`;
          setStatusMsg(
            isEs
              ? `Foto enviada (${sentSummary}). Siguiente: ${nextLabel}.${extraNotice}`
              : `Foto enviada (${sentSummary}). Próximo: ${nextLabel}.${extraNotice}`
          );
        } else {
          setStatusMsg(
            isEs
              ? "Foto de daño (no reparado) guardada en el historial del vehículo."
              : "Foto de avaria (não reparada) salva no histórico do veículo."
          );
        }
      }
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteAsset(assetId: string) {
    setBusyAssetId(assetId);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/autostudio/assets/${encodeURIComponent(assetId)}`, {
        method: "DELETE"
      });
      if (!res.ok) {
        setErrorMsg("Não foi possível excluir esta foto.");
        return;
      }
      await onRefreshDraft();
    } finally {
      setBusyAssetId(null);
    }
  }

  async function handleSavePlateMask() {
    if (!editingPlateAsset) return;
    setBusyAssetId(editingPlateAsset.id);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/autostudio/assets/${encodeURIComponent(editingPlateAsset.id)}/plate`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            plateDetected: plateEnabled,
            plateBbox: plateEnabled ? plateBbox : null,
            autoApprove: true
          })
        }
      );
      if (!res.ok) {
        setErrorMsg("Falha ao atualizar tarja de placa.");
        return;
      }
      setEditingPlateAsset(null);
      await onRefreshDraft();
      setStatusMsg("Tarja de placa atualizada.");
    } finally {
      setBusyAssetId(null);
    }
  }

  async function handleSaveDamageDetails() {
    if (!editingDamageAsset) return;
    setBusyAssetId(editingDamageAsset.id);
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/autostudio/assets/${encodeURIComponent(editingDamageAsset.id)}/damage`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            damageType: editDamageType,
            damageNotes: editDamageNotes.trim() || null,
            damageMarkers: editDamageMarkers,
            damageRepaired: editDamageRepaired,
            damagePhotoStage: editDamageRepaired
              ? editDamageStage === "after"
                ? "after"
                : "before"
              : "single"
          })
        }
      );
      if (!res.ok) {
        setErrorMsg("Falha ao salvar detalhes da avaria.");
        return;
      }
      setEditingDamageAsset(null);
      await onRefreshDraft();
      setStatusMsg("Detalhes da avaria atualizados.");
    } finally {
      setBusyAssetId(null);
    }
  }

  async function handleRunShowroom(assetId: string) {
    setBusyAssetId(assetId);
    setErrorMsg(null);
    try {
      const jobRes = await fetch("/api/autostudio/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: draftDetail.draft.id,
          mediaAssetId: assetId,
          jobType: "showroom_compose",
          templateId: selectedTemplateId,
          idempotencyKey: `job-${assetId}-${selectedTemplateId}-${Date.now()}`
        })
      });
      const job = (await jobRes.json().catch(() => null)) as {
        id?: string;
        detail?: { message?: string };
      } | null;
      if (!jobRes.ok || !job?.id) {
        setErrorMsg(job?.detail?.message ?? "Não foi possível gerar showroom virtual.");
        return;
      }
      const runRes = await fetch(`/api/autostudio/jobs/${encodeURIComponent(job.id)}/run`, {
        method: "POST"
      });
      const ran = (await runRes.json().catch(() => null)) as {
        resultVersionId?: string | null;
        detail?: { message?: string };
      } | null;
      if (!runRes.ok) {
        setErrorMsg(ran?.detail?.message ?? "Falha ao processar showroom virtual.");
        return;
      }
      if (ran?.resultVersionId) {
        await fetch("/api/autostudio/approvals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            draftId: draftDetail.draft.id,
            mediaVersionIds: [ran.resultVersionId],
            decision: "approved",
            notes: "Aprovado no Wizard /app/sell"
          })
        });
      }
      await onRefreshDraft();
      setStatusMsg("Cenário virtual aplicado com sucesso.");
    } finally {
      setBusyAssetId(null);
    }
  }

  return (
    <Card data-testid="sell-step2-card">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Camera className="h-5 w-5 text-[#FF8426]" aria-hidden="true" />
              {isEs ? "2. Fotos y AutoStudio" : "2. Fotos e AutoStudio"}
            </CardTitle>
            <CardDescription className="mt-1">
              {isEs
                ? "Sube las fotos actuales del vehículo. La placa se anonimiza automáticamente en las copias públicas."
                : "Envie as fotos atuais do veículo. As placas são anonimizadas automaticamente nas cópias públicas."}
            </CardDescription>
          </div>
          <Link
            href="/app/autostudio"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#363B42] bg-[#25292F] px-3 py-1.5 text-xs font-medium text-[#FF8426] hover:border-[#F97316]"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            {isEs ? "Abrir estudio avanzado" : "Abrir estúdio avançado"}
          </Link>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Guia sequencial de ângulos */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[#F3F4F6]">
                {isEs
                  ? `Orden de carga (1 → ${sortedSteps.length})`
                  : `Ordem de carregamento (1 → ${sortedSteps.length})`}
              </span>
              <Badge variant={completedNonDamageCount >= nonDamageSteps.length ? "ok" : "default"}>
                {isEs
                  ? `${completedNonDamageCount}/${nonDamageSteps.length} ángulos`
                  : `${completedNonDamageCount}/${nonDamageSteps.length} ângulos`}
              </Badge>
            </div>
            {nextPendingStepMeta && selectedStepCode !== nextPendingStepCode ? (
              <button
                type="button"
                onClick={() => setSelectedStepCode(nextPendingStepCode)}
                className="font-medium text-[#FF8426] hover:underline"
              >
                {isEs
                  ? `Ir al siguiente pendiente (#${nextPendingStepMeta.orderNumber})`
                  : `Ir para próximo pendente (#${nextPendingStepMeta.orderNumber})`}
              </button>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-2">
            {sortedSteps.map((step, index) => {
              const orderNumber = index + 1;
              const hasPhoto = uploadedStepCodes.has(step.code);
              const isSelected = selectedStepCode === step.code;
              const isCover = step.code === "front_left_34";
              return (
                <button
                  key={step.code}
                  type="button"
                  onClick={() => setSelectedStepCode(step.code)}
                  data-testid={`sell-capture-step-${step.code}`}
                  data-step-order={step.sortOrder}
                  data-selected={isSelected ? "true" : "false"}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    isSelected
                      ? "border-[#F97316] bg-[#F97316]/15 text-[#FF8426]"
                      : hasPhoto
                        ? "border-emerald-500/40 bg-emerald-950/20 text-emerald-200"
                        : "border-[#363B42] bg-[#25292F] text-[#A7ADB7] hover:text-[#F3F4F6]"
                  }`}
                >
                  {hasPhoto ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                  ) : (
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-black/30 text-[10px] font-bold">
                      {orderNumber}
                    </span>
                  )}
                  <span>
                    {hasPhoto ? `${orderNumber}. ` : ""}
                    {isEs ? step.titleEs : step.titlePt}
                  </span>
                  {isCover ? (
                    <span className="rounded bg-[#F97316]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[#FFB275]">
                      {isEs ? "Portada" : "Capa"}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {/* Opções de avaria quando selecionado */}
        {selectedStepCode === "damages" ? (
          <div className="space-y-3 rounded-xl border border-amber-500/35 bg-amber-950/15 p-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label={isEs ? "Tipo de daño" : "Tipo de avaria"}
                value={damageType}
                onChange={(e) => setDamageType(e.target.value as DamageTypeCode)}
                options={DAMAGE_TYPE_OPTIONS.map((o) => ({
                  value: o.value,
                  label: isEs ? o.labelEs : o.labelPt
                }))}
              />
              <Input
                label={isEs ? "Nota breve (opcional)" : "Nota breve (opcional)"}
                maxLength={MAX_DAMAGE_NOTES_LEN}
                placeholder={isEs ? "Ej.: Pequeño roce en paragolpes" : "Ex.: Leve risco no para-choque"}
                value={damageNotes}
                onChange={(e) => setDamageNotes(e.target.value)}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-amber-500/20 pt-3">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#F3F4F6]">
                  {isEs ? "¿Reparado?" : "Reparado?"}
                </p>
                <p className="text-[11px] text-[#D1D5DB]">
                  {damageRepaired
                    ? isEs
                      ? "Sí: sube la foto del Antes y la del Después del reparo."
                      : "Sim: envie a foto do Antes e a foto do Depois do reparo."
                    : isEs
                      ? "No: envía solamente 1 foto por registro de daño."
                      : "Não: envie somente 1 foto por registro de avaria."}
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-[#363B42] bg-[#141619] p-1">
                <button
                  type="button"
                  onClick={() => setDamageRepaired(false)}
                  data-testid="sell-damage-repaired-no"
                  aria-pressed={!damageRepaired}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                    !damageRepaired
                      ? "bg-amber-500 text-[#141619]"
                      : "text-[#A7ADB7] hover:text-[#F3F4F6]"
                  }`}
                >
                  {isEs ? "No" : "Não"}
                </button>
                <button
                  type="button"
                  onClick={() => setDamageRepaired(true)}
                  data-testid="sell-damage-repaired-yes"
                  aria-pressed={damageRepaired}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                    damageRepaired
                      ? "bg-emerald-500 text-[#141619]"
                      : "text-[#A7ADB7] hover:text-[#F3F4F6]"
                  }`}
                >
                  {isEs ? "Sí" : "Sim"}
                </button>
              </div>
            </div>

            <p className="text-[11px] text-amber-200/90">
              {isEs
                ? "Todo este registro (estado de reparación, antes y después) formará parte del historial y del informe AutoReport del vehículo."
                : "Todo este registro (reparado sim/não, antes e depois) fará parte do histórico e do relatório AutoReport do veículo."}
            </p>
          </div>
        ) : null}

        {/* Área de Upload + Showroom */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {selectedStepCode === "damages" && damageRepaired ? (
            <div className="space-y-3 rounded-xl border border-dashed border-emerald-500/40 bg-[#141619]/60 p-4 md:col-span-2">
              {(() => {
                const beforeAsset = orderedAssets.find(
                  (a) =>
                    a.captureStepCode === "damages" &&
                    a.damageGroupId === activeDamageGroupId &&
                    a.damagePhotoStage === "before"
                );
                const afterAsset = orderedAssets.find(
                  (a) =>
                    a.captureStepCode === "damages" &&
                    a.damageGroupId === activeDamageGroupId &&
                    a.damagePhotoStage === "after"
                );
                const beforeVer =
                  beforeAsset?.versions.find((v) => v.versionKind !== "original_private") ??
                  beforeAsset?.versions[0];
                const afterVer =
                  afterAsset?.versions.find((v) => v.versionKind !== "original_private") ??
                  afterAsset?.versions[0];

                return (
                  <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {/* Antes */}
                      <div className="flex flex-col items-center justify-between gap-2.5 rounded-lg border border-[#363B42] bg-[#1F2329] p-3 text-center">
                        <input
                          ref={damageBeforeInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => void handleDamageStageFileChange("before", e)}
                          className="sr-only"
                          data-testid="sell-damage-before-input"
                        />
                        <div className="w-full space-y-1">
                          <div className="flex items-center justify-center gap-1.5">
                            <span className="text-xs font-bold text-[#F3F4F6]">
                              {isEs ? "Antes del reparo" : "Antes do reparo"}
                            </span>
                            {beforeAsset ? <Badge variant="ok">Enviada</Badge> : null}
                          </div>
                          <p className="text-[11px] text-[#A7ADB7]">
                            {isEs
                              ? "Foto del daño antes de la reparación."
                              : "Foto da avaria antes do reparo."}
                          </p>
                        </div>
                        {beforeVer ? (
                          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-md bg-[#141619]">
                            <Image
                              src={`/api/autostudio/media/${encodeURIComponent(beforeVer.id)}`}
                              alt="Antes do reparo"
                              fill
                              unoptimized
                              sizes="(max-width: 768px) 100vw, 25vw"
                              className="object-cover"
                            />
                          </div>
                        ) : null}
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          loading={uploading}
                          onClick={() => damageBeforeInputRef.current?.click()}
                          data-testid="sell-damage-before-btn"
                        >
                          {beforeAsset
                            ? isEs
                              ? "Reemplazar Antes"
                              : "Trocar foto do Antes"
                            : isEs
                              ? "Subir foto del Antes"
                              : "Enviar foto do Antes"}
                        </Button>
                      </div>

                      {/* Depois */}
                      <div className="flex flex-col items-center justify-between gap-2.5 rounded-lg border border-[#363B42] bg-[#1F2329] p-3 text-center">
                        <input
                          ref={damageAfterInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => void handleDamageStageFileChange("after", e)}
                          className="sr-only"
                          data-testid="sell-damage-after-input"
                        />
                        <div className="w-full space-y-1">
                          <div className="flex items-center justify-center gap-1.5">
                            <span className="text-xs font-bold text-[#F3F4F6]">
                              {isEs ? "Después del reparo" : "Depois do reparo"}
                            </span>
                            {afterAsset ? <Badge variant="ok">Enviada</Badge> : null}
                          </div>
                          <p className="text-[11px] text-[#A7ADB7]">
                            {isEs
                              ? "Resultado después de la reparación."
                              : "Resultado após o reparo."}
                          </p>
                        </div>
                        {afterVer ? (
                          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-md bg-[#141619]">
                            <Image
                              src={`/api/autostudio/media/${encodeURIComponent(afterVer.id)}`}
                              alt="Depois do reparo"
                              fill
                              unoptimized
                              sizes="(max-width: 768px) 100vw, 25vw"
                              className="object-cover"
                            />
                          </div>
                        ) : null}
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          loading={uploading}
                          onClick={() => damageAfterInputRef.current?.click()}
                          data-testid="sell-damage-after-btn"
                        >
                          {afterAsset
                            ? isEs
                              ? "Reemplazar Después"
                              : "Trocar foto do Depois"
                            : isEs
                              ? "Subir foto del Después"
                              : "Enviar foto do Depois"}
                        </Button>
                      </div>
                    </div>

                    {beforeAsset || afterAsset ? (
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-testid="sell-damage-new-group-btn"
                          onClick={() => {
                            setActiveDamageGroupId(generateDamageGroupId());
                            setDamageNotes("");
                          }}
                        >
                          {isEs ? "Registrar otro daño reparado" : "Registrar outra avaria reparada"}
                        </Button>
                      </div>
                    ) : null}
                  </>
                );
              })()}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#41464F] bg-[#141619]/60 p-6 text-center md:col-span-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple={selectedStepCode !== "damages"}
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
                data-testid="sell-file-input"
              />
              {activeStepMeta ? (
                <div
                  data-testid="sell-active-capture-step"
                  className="mb-3 w-full max-w-lg rounded-lg border border-[#F97316]/35 bg-[#F97316]/10 px-3.5 py-2.5 text-left"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-[#FF8426]">
                      #{activeStepMeta.orderNumber} ·{" "}
                      {isEs ? activeStepMeta.step.titleEs : activeStepMeta.step.titlePt}
                    </span>
                    {activeStepMeta.step.code === "front_left_34" ? (
                      <Badge variant="warning">{isEs ? "Portada" : "Capa"}</Badge>
                    ) : null}
                    <Badge variant="default">
                      {activeStepMeta.step.isRequired
                        ? isEs
                          ? "Obligatoria"
                          : "Obrigatória"
                        : isEs
                          ? "Opcional"
                          : "Opcional"}
                    </Badge>
                  </div>
                  <p className="mt-1 text-[11px] text-[#D1D5DB]">
                    {isEs ? activeStepMeta.step.guideEs : activeStepMeta.step.guidePt}
                  </p>
                </div>
              ) : null}
              <Upload className="h-7 w-7 text-[#FF8426]" aria-hidden="true" />
              <p className="mt-2 text-sm font-semibold text-[#F3F4F6]">
                {isEs ? "Seleccionar y subir foto" : "Selecionar e enviar foto"}
              </p>
              <p className="mt-1 text-xs text-[#A7ADB7]">
                {selectedStepCode === "damages"
                  ? isEs
                    ? "JPEG, PNG o WebP (máx. 8 MB). Daño no reparado: solamente 1 foto por registro."
                    : "JPEG, PNG ou WebP (máx. 8 MB). Avaria não reparada: somente 1 foto por registro."
                  : isEs
                    ? "JPEG, PNG o WebP (máx. 8 MB). Puedes elegir varias en secuencia. Original privada separada."
                    : "JPEG, PNG ou WebP (máx. 8 MB). Você pode selecionar várias em sequência. Original privada separada."}
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="mt-3"
                data-testid="sell-upload-trigger-btn"
              >
                {activeStepMeta
                  ? isEs
                    ? `Elegir foto · #${activeStepMeta.orderNumber} ${activeStepMeta.step.titleEs}`
                    : `Escolher foto · #${activeStepMeta.orderNumber} ${activeStepMeta.step.titlePt}`
                  : isEs
                    ? "Elegir archivo"
                    : "Escolher arquivo"}
              </Button>
            </div>
          )}

          <div className="space-y-2 rounded-xl border border-[#363B42] bg-[#141619]/60 p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#F3F4F6]">
              <Sparkles className="h-3.5 w-3.5 text-[#FF8426]" aria-hidden="true" />
              {isEs ? "Escenario virtual (opcional)" : "Cenário virtual (opcional)"}
            </p>
            <Select
              label={isEs ? "Showroom" : "Template"}
              value={selectedTemplateId}
              onChange={(e) => onSelectTemplate(e.target.value)}
              options={templates.map((t) => ({
                value: t.id,
                label: isEs ? t.nameEs : t.namePt
              }))}
            />
            <p className="text-[11px] text-[#939BA3]">
              {isEs
                ? "Puedes aplicar escenario virtual en cualquier foto externa."
                : "Você pode aplicar cenário virtual em qualquer foto externa abaixo."}
            </p>
          </div>
        </div>

        {errorMsg ? (
          <p role="alert" className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
            {errorMsg}
          </p>
        ) : null}
        {statusMsg ? (
          <p
            role="status"
            data-testid="sell-step2-status-msg"
            className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200"
          >
            {statusMsg}
          </p>
        ) : null}

        {/* Galeria de fotos enviadas em ordem */}
        {orderedAssets.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {orderedAssets.map((asset) => {
              const pubVer =
                asset.versions.find(
                  (v) => v.versionKind === "showroom_virtual" && v.approvalStatus === "approved"
                ) ??
                asset.versions.find((v) => v.versionKind !== "original_private") ??
                asset.versions[0];
              const isDamage = asset.captureStepCode === "damages";
              const isCover = asset.captureStepCode === "front_left_34";
              const stepMeta = stepMetaByCode.get(asset.captureStepCode);
              const orderNum = stepMeta?.orderNumber ?? 999;
              const isBusy = busyAssetId === asset.id;

              return (
                <div
                  key={asset.id}
                  data-testid={`sell-photo-card-${asset.captureStepCode}`}
                  data-sort-order={orderNum}
                  className="overflow-hidden rounded-xl border border-[#363B42] bg-[#25292F]"
                >
                  <div className="relative aspect-[4/3] w-full bg-[#141619]">
                    {pubVer ? (
                      isDamage && asset.damageMarkers && asset.damageMarkers.length > 0 ? (
                        <DamagePhotoOverlay
                          src={`/api/autostudio/media/${encodeURIComponent(pubVer.id)}`}
                          alt={asset.originalFilename}
                          markers={asset.damageMarkers}
                        />
                      ) : (
                        <Image
                          src={`/api/autostudio/media/${encodeURIComponent(pubVer.id)}`}
                          alt={asset.originalFilename}
                          fill
                          unoptimized
                          sizes="(max-width: 768px) 100vw, 33vw"
                          className="object-cover"
                        />
                      )
                    ) : null}
                    <span
                      className={`absolute left-2 top-2 rounded-md px-2 py-0.5 text-[11px] font-bold shadow ${
                        isCover
                          ? "bg-[#F97316] text-[#141619]"
                          : isDamage
                            ? "bg-amber-500/90 text-[#141619]"
                            : "bg-black/70 text-white"
                      }`}
                    >
                      {isCover
                        ? isEs
                          ? `#${orderNum} · Portada`
                          : `#${orderNum} · Capa`
                        : isDamage
                          ? isEs
                            ? `#${orderNum} · Daño`
                            : `#${orderNum} · Avaria`
                          : `#${orderNum}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const idx = lightboxItems.findIndex((i) => i.id === pubVer?.id);
                        if (idx >= 0) setLightboxIndex(idx);
                      }}
                      aria-label="Ampliar foto"
                      className="absolute right-2 top-2 rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80"
                    >
                      <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="space-y-2 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="truncate font-semibold text-[#F3F4F6]">
                        {stepMeta
                          ? isEs
                            ? stepMeta.step.titleEs
                            : stepMeta.step.titlePt
                          : asset.captureStepCode}
                      </span>
                      {pubVer?.isVirtualEnvironment ? (
                        <Badge variant="ok">Showroom</Badge>
                      ) : asset.plateDetected ? (
                        <Badge variant="default">Placa protegida</Badge>
                      ) : null}
                    </div>

                    {isDamage && asset.damageType ? (
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={asset.damageRepaired ? "ok" : "warning"}
                            data-testid="sell-damage-repair-badge"
                          >
                            {getDamageRepairBadgeLabel(
                              asset.damageRepaired,
                              asset.damagePhotoStage,
                              isEs
                            )}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-amber-200">
                          {getDamageTypeLabel(asset.damageType as DamageTypeCode, isEs)}
                          {asset.damageNotes ? ` · ${asset.damageNotes}` : ""}
                        </p>
                      </div>
                    ) : null}

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {!isDamage ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => {
                              setEditingPlateAsset(asset);
                              setPlateEnabled(asset.plateDetected);
                              const b = asset.plateBbox;
                              setPlateBbox(
                                b && b.length === 4
                                  ? [b[0] ?? 0.32, b[1] ?? 0.56, b[2] ?? 0.56, b[3] ?? 0.66]
                                  : DEFAULT_MANUAL_PLATE_BBOX
                              );
                            }}
                          >
                            <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
                            Placa
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            loading={isBusy}
                            onClick={() => void handleRunShowroom(asset.id)}
                          >
                            <Sparkles className="h-3 w-3" aria-hidden="true" />
                            Showroom
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy}
                          onClick={() => {
                            setEditingDamageAsset(asset);
                            setEditDamageType((asset.damageType as DamageTypeCode) ?? "scratch");
                            setEditDamageNotes(asset.damageNotes ?? "");
                            setEditDamageMarkers(asset.damageMarkers ?? []);
                            const repaired = Boolean(asset.damageRepaired);
                            setEditDamageRepaired(repaired);
                            setEditDamageStage(
                              repaired
                                ? asset.damagePhotoStage === "after"
                                  ? "after"
                                  : "before"
                                : "single"
                            );
                          }}
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          Avaria
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={isBusy}
                        onClick={() => void handleDeleteAsset(asset.id)}
                        className="text-rose-300 hover:text-rose-200"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#363B42] pt-4">
          <Button type="button" variant="outline" onClick={onBack}>
            {isEs ? "← Volver a datos" : "← Voltar para dados"}
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={onContinue}
            data-testid="sell-step2-continue-btn"
          >
            {isEs ? "Continuar a calificación →" : "Continuar para qualificação →"}
          </Button>
        </div>
      </CardContent>

      {/* Dialog placa */}
      <Dialog
        open={Boolean(editingPlateAsset)}
        onClose={() => setEditingPlateAsset(null)}
        title={isEs ? "Ajustar máscara de placa" : "Ajustar tarja de placa"}
      >
        {editingPlateAsset ? (
          <div className="space-y-3">
            <PlateMaskEditor
              imageUrl={`/api/autostudio/media/${encodeURIComponent(
                editingPlateAsset.versions.find((v) => v.versionKind === "original_private")?.id ??
                  editingPlateAsset.versions[0]?.id ??
                  ""
              )}`}
              plateDetected={plateEnabled}
              bbox={plateBbox}
              onChange={(next) => {
                setPlateEnabled(next.plateDetected);
                if (next.bbox) setPlateBbox(next.bbox);
              }}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setEditingPlateAsset(null)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                loading={busyAssetId === editingPlateAsset.id}
                onClick={() => void handleSavePlateMask()}
              >
                Salvar tarja
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      {/* Dialog avaria */}
      <Dialog
        open={Boolean(editingDamageAsset)}
        onClose={() => setEditingDamageAsset(null)}
        title={isEs ? "Marcar daño" : "Marcar avaria"}
      >
        {editingDamageAsset ? (
          <div className="space-y-3">
            <Select
              label={isEs ? "Tipo de daño" : "Tipo de avaria"}
              value={editDamageType}
              onChange={(e) => setEditDamageType(e.target.value as DamageTypeCode)}
              options={DAMAGE_TYPE_OPTIONS.map((o) => ({
                value: o.value,
                label: isEs ? o.labelEs : o.labelPt
              }))}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#141619] p-2.5">
              <span className="text-xs font-semibold text-[#F3F4F6]">
                {isEs ? "¿Reparado?" : "Reparado?"}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditDamageRepaired(false);
                    setEditDamageStage("single");
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                    !editDamageRepaired
                      ? "bg-amber-500 text-[#141619]"
                      : "bg-[#25292F] text-[#A7ADB7]"
                  }`}
                >
                  {isEs ? "No" : "Não"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditDamageRepaired(true);
                    setEditDamageStage((prev) => (prev === "after" ? "after" : "before"));
                  }}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                    editDamageRepaired
                      ? "bg-emerald-500 text-[#141619]"
                      : "bg-[#25292F] text-[#A7ADB7]"
                  }`}
                >
                  {isEs ? "Sí" : "Sim"}
                </button>
                {editDamageRepaired ? (
                  <select
                    aria-label={isEs ? "Etapa del reparo" : "Etapa do reparo"}
                    value={editDamageStage === "after" ? "after" : "before"}
                    onChange={(e) =>
                      setEditDamageStage(e.target.value === "after" ? "after" : "before")
                    }
                    className="rounded-md border border-[#363B42] bg-[#25292F] px-2 py-1 text-xs text-[#F3F4F6]"
                  >
                    <option value="before">{isEs ? "Antes" : "Antes"}</option>
                    <option value="after">{isEs ? "Después" : "Depois"}</option>
                  </select>
                ) : null}
              </div>
            </div>
            <Input
              label={isEs ? "Nota" : "Nota"}
              maxLength={MAX_DAMAGE_NOTES_LEN}
              value={editDamageNotes}
              onChange={(e) => setEditDamageNotes(e.target.value)}
            />
            <DamageMarkerEditor
              imageUrl={`/api/autostudio/media/${encodeURIComponent(
                editingDamageAsset.versions[0]?.id ?? ""
              )}`}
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
              <Button variant="outline" onClick={() => setEditingDamageAsset(null)}>
                Cancelar
              </Button>
              <Button
                variant="primary"
                loading={busyAssetId === editingDamageAsset.id}
                onClick={() => void handleSaveDamageDetails()}
              >
                Salvar
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>

      <PhotoLightbox
        items={lightboxItems}
        activeIndex={lightboxIndex}
        onClose={() => setLightboxIndex(null)}
        onIndexChange={setLightboxIndex}
      />
    </Card>
  );
}
