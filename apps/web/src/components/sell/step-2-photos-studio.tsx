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
import { useRef, useState, type ChangeEvent } from "react";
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
  getDamageTypeLabel,
  type DamageMarkerPoint,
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

const NON_PLATE_STEPS = new Set(["interior_front", "interior_rear", "dashboard", "trunk", "engine", "damages", "tires"]);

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
  const [selectedStepCode, setSelectedStepCode] = useState<string>(
    captureSteps[0]?.code ?? "front_left_34"
  );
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
  const [editingDamageAsset, setEditingDamageAsset] = useState<AutoStudioMediaAsset | null>(null);
  const [editDamageType, setEditDamageType] = useState<DamageTypeCode>("scratch");
  const [editDamageNotes, setEditDamageNotes] = useState("");
  const [editDamageMarkers, setEditDamageMarkers] = useState<DamageMarkerPoint[]>([]);

  const assets = draftDetail.assets;
  const damageCount = assets.filter((a) => a.captureStepCode === "damages").length;
  const approvedPublicVersions = assets.flatMap((a) =>
    a.versions
      .filter((v) => v.versionKind !== "original_private" && v.approvalStatus === "approved")
      .map((v) => ({ asset: a, version: v }))
  );

  const lightboxItems: LightboxPhotoItem[] = approvedPublicVersions.map(({ asset, version }, i) => ({
    id: version.id,
    url: `/api/autostudio/media/${encodeURIComponent(version.id)}`,
    alt: `${draftDetail.draft.title} · Foto ${i + 1}`,
    title: asset.captureStepCode,
    badgeLabel: version.isVirtualEnvironment
      ? isEs
        ? "Showroom virtual"
        : "Showroom virtual"
      : isEs
        ? "Foto anonimizada"
        : "Foto anonimizada"
  }));

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (selectedStepCode === "damages" && damageCount >= MAX_DAMAGE_PHOTOS_PER_DRAFT) {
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
      let plateDetected = false;
      let bbox: NormalizedBBox | null = null;
      if (!NON_PLATE_STEPS.has(selectedStepCode)) {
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
      form.append("captureStepCode", selectedStepCode);
      form.append("replaceExisting", selectedStepCode !== "damages" ? "true" : "false");
      form.append("file", file);
      form.append("plateDetected", plateDetected ? "true" : "false");
      if (bbox) {
        form.append("plateBboxJson", JSON.stringify(bbox));
      }
      form.append("vehiclesOfferedForSale", "1");
      form.append("autoApprove", "true");
      if (selectedStepCode === "damages") {
        form.append("damageType", damageType);
        if (damageNotes.trim()) {
          form.append("damageNotes", damageNotes.trim());
        }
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
        return;
      }
      if (selectedStepCode === "damages") {
        setDamageNotes("");
      }
      await onRefreshDraft();
      setStatusMsg(
        isEs
          ? "Foto enviada y anonimizada automáticamente."
          : "Foto enviada e anonimizada automaticamente."
      );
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
            damageMarkers: editDamageMarkers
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
        {/* Guia de ângulos */}
        <div className="flex flex-wrap gap-2">
          {captureSteps.map((step) => {
            const hasPhoto = assets.some((a) => a.captureStepCode === step.code);
            const isSelected = selectedStepCode === step.code;
            return (
              <button
                key={step.code}
                type="button"
                onClick={() => setSelectedStepCode(step.code)}
                data-testid={`sell-capture-step-${step.code}`}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  isSelected
                    ? "border-[#F97316] bg-[#F97316]/15 text-[#FF8426]"
                    : hasPhoto
                      ? "border-emerald-500/40 bg-emerald-950/20 text-emerald-200"
                      : "border-[#363B42] bg-[#25292F] text-[#A7ADB7] hover:text-[#F3F4F6]"
                }`}
              >
                {hasPhoto ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" /> : null}
                <span>{isEs ? step.titleEs : step.titlePt}</span>
              </button>
            );
          })}
        </div>

        {/* Opções de avaria quando selecionado */}
        {selectedStepCode === "damages" ? (
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-amber-500/35 bg-amber-950/15 p-3 sm:grid-cols-2">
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
        ) : null}

        {/* Área de Upload + Showroom */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#41464F] bg-[#141619]/60 p-6 text-center md:col-span-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleFileChange(e)}
              className="sr-only"
              data-testid="sell-file-input"
            />
            <Upload className="h-7 w-7 text-[#FF8426]" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-[#F3F4F6]">
              {isEs ? "Seleccionar y subir foto" : "Selecionar e enviar foto"}
            </p>
            <p className="mt-1 text-xs text-[#A7ADB7]">
              JPEG, PNG ou WebP (máx. 8 MB). Original privada separada da versão pública.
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
              {isEs ? "Elegir archivo" : "Escolher arquivo"}
            </Button>
          </div>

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

        {/* Galeria de fotos enviadas */}
        {assets.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {assets.map((asset) => {
              const pubVer =
                asset.versions.find(
                  (v) => v.versionKind === "showroom_virtual" && v.approvalStatus === "approved"
                ) ??
                asset.versions.find((v) => v.versionKind !== "original_private") ??
                asset.versions[0];
              const isDamage = asset.captureStepCode === "damages";
              const isBusy = busyAssetId === asset.id;

              return (
                <div
                  key={asset.id}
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
                        {captureSteps.find((s) => s.code === asset.captureStepCode)?.[
                          isEs ? "titleEs" : "titlePt"
                        ] ?? asset.captureStepCode}
                      </span>
                      {pubVer?.isVirtualEnvironment ? (
                        <Badge variant="ok">Showroom</Badge>
                      ) : asset.plateDetected ? (
                        <Badge variant="default">Placa protegida</Badge>
                      ) : null}
                    </div>

                    {isDamage && asset.damageType ? (
                      <p className="text-[11px] text-amber-200">
                        {getDamageTypeLabel(asset.damageType as DamageTypeCode, isEs)}
                        {asset.damageNotes ? ` · ${asset.damageNotes}` : ""}
                      </p>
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
