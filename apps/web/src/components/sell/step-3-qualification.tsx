"use client";

import {
  Building2,
  ClipboardCheck,
  Disc,
  ExternalLink,
  FileText,
  Handshake,
  Image as ImageIcon,
  Paperclip,
  ShieldCheck,
  Trash2
} from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import type { AutoStudioDraftDocument } from "@/components/autostudio/autostudio-workspace";
import { TIRE_CONDITION_OPTIONS, type TireConditionCode } from "@/lib/damage-types";
import { TireConditionDisplay } from "@/components/marketplace/tire-condition-display";
import type { StoreBranchSettingsItem, StoreSellerItem } from "@/components/qr-sellers/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface Step3QualificationValues {
  frontTiresCondition: TireConditionCode | "";
  rearTiresCondition: TireConditionCode | "";
  noDamagesDeclared: boolean;
  description: string;
  acceptsExchange: boolean;
  exchangeNotes: string;
  maintenanceNotes: string;
  hasServiceRecords: boolean;
  branchId: string;
  responsibleSellerId: string;
  backupSellerId: string;
  stockCode: string;
}

interface Step3QualificationProps {
  locale: SupportedLocale;
  draftId: string;
  documents: readonly AutoStudioDraftDocument[];
  values: Step3QualificationValues;
  damagePhotoCount: number;
  isDealer: boolean;
  storeBranches: readonly StoreBranchSettingsItem[];
  storeSellers: readonly StoreSellerItem[];
  onChange: (patch: Partial<Step3QualificationValues>) => void;
  onRefreshDraft: () => Promise<void>;
  onBack: () => void;
  onContinue: () => void;
  autosaveBadge?: React.ReactNode;
}

const DOCUMENT_CATEGORY_OPTIONS = [
  {
    value: "maintenance_receipt",
    labelPt: "Comprovante / NF de revisão",
    labelEs: "Comprobante / factura de revisión"
  },
  {
    value: "owner_manual",
    labelPt: "Manual do proprietário",
    labelEs: "Manual del propietario"
  },
  {
    value: "inspection_report",
    labelPt: "Laudo / Inspeção",
    labelEs: "Informe / Inspección"
  },
  {
    value: "service_invoice",
    labelPt: "Ordem de serviço / oficina",
    labelEs: "Orden de servicio / taller"
  },
  {
    value: "other",
    labelPt: "Outro documento",
    labelEs: "Otro documento"
  }
] as const;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getDocumentCategoryLabel(category: string, isEs: boolean): string {
  const found = DOCUMENT_CATEGORY_OPTIONS.find((opt) => opt.value === category);
  if (!found) return isEs ? "Otro" : "Outro";
  return isEs ? found.labelEs : found.labelPt;
}

export function Step3Qualification({
  locale,
  draftId,
  documents,
  values,
  damagePhotoCount,
  isDealer,
  storeBranches,
  storeSellers,
  onChange,
  onRefreshDraft,
  onBack,
  onContinue,
  autosaveBadge
}: Step3QualificationProps) {
  const isEs = locale === "es-PY";
  const activeSellers = storeSellers.filter((s) => s.status === "active");
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const [docCategory, setDocCategory] = useState<string>("maintenance_receipt");
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);
  const [docStatusMsg, setDocStatusMsg] = useState<string | null>(null);
  const [docErrorMsg, setDocErrorMsg] = useState<string | null>(null);

  async function handleAttachFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;

    setUploadingDoc(true);
    setDocErrorMsg(null);
    setDocStatusMsg(null);
    let uploadedCount = 0;
    try {
      for (const file of files) {
        if (file.size > 10 * 1024 * 1024) {
          setDocErrorMsg(
            isEs
              ? `El archivo ${file.name} supera el límite de 10 MB.`
              : `O arquivo ${file.name} ultrapassa o limite de 10 MB.`
          );
          continue;
        }
        const form = new FormData();
        form.append("file", file);
        form.append("documentCategory", docCategory);
        if (values.maintenanceNotes.trim()) {
          form.append("notes", values.maintenanceNotes.trim().slice(0, 300));
        }
        const res = await fetch(
          `/api/autostudio/drafts/${encodeURIComponent(draftId)}/documents`,
          { method: "POST", body: form }
        );
        const body = (await res.json().catch(() => null)) as {
          detail?: { message?: string };
        } | null;
        if (!res.ok) {
          setDocErrorMsg(
            body?.detail?.message ??
              (isEs ? "Error al adjuntar documento." : "Erro ao anexar documento.")
          );
          break;
        }
        uploadedCount += 1;
      }

      if (uploadedCount > 0) {
        if (!values.hasServiceRecords) {
          onChange({ hasServiceRecords: true });
        }
        await onRefreshDraft();
        setDocStatusMsg(
          isEs
            ? `${uploadedCount} archivo(s) guardado(s) en la base de datos.`
            : `${uploadedCount} arquivo(s) anexado(s) e salvo(s) no banco de dados.`
        );
      }
    } finally {
      setUploadingDoc(false);
    }
  }

  async function handleDeleteDocument(documentId: string) {
    setDeletingDocId(documentId);
    setDocErrorMsg(null);
    setDocStatusMsg(null);
    try {
      const res = await fetch(`/api/autostudio/documents/${encodeURIComponent(documentId)}`, {
        method: "DELETE"
      });
      if (!res.ok) {
        setDocErrorMsg(
          isEs ? "No se pudo eliminar el documento." : "Não foi possível excluir o documento."
        );
        return;
      }
      await onRefreshDraft();
      setDocStatusMsg(isEs ? "Documento eliminado." : "Documento removido.");
    } finally {
      setDeletingDocId(null);
    }
  }

  return (
    <Card data-testid="sell-step3-card">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ClipboardCheck className="h-5 w-5 text-[#FF8426]" aria-hidden="true" />
              {isEs ? "3. Calificación del anuncio" : "3. Qualificação do anúncio"}
            </CardTitle>
            <CardDescription className="mt-1">
              {isEs
                ? "Paso 100% opcional. Cada evidencia aumenta la transparencia y la confianza del comprador."
                : "Etapa 100% opcional. Cada detalhe aumenta a transparência e a confiança do comprador."}
            </CardDescription>
          </div>
          <Badge variant="default">{isEs ? "Opcional" : "Opcional"}</Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Pneus */}
        <section className="space-y-3 rounded-xl border border-[#363B42] bg-[#141619]/60 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-[#F3F4F6]">
            <Disc className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
            {isEs ? "Estado de los neumáticos" : "Estado dos pneus"}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label={isEs ? "Neumáticos delanteros" : "Pneus dianteiros"}
              value={values.frontTiresCondition}
              onChange={(e) =>
                onChange({ frontTiresCondition: e.target.value as TireConditionCode | "" })
              }
              data-testid="sell-front-tires-select"
              options={[
                { value: "", label: isEs ? "No informado" : "Não informado" },
                ...TIRE_CONDITION_OPTIONS.map((o) => ({
                  value: o.value,
                  label: isEs ? o.labelEs : o.labelPt
                }))
              ]}
            />
            <Select
              label={isEs ? "Neumáticos traseros" : "Pneus traseiros"}
              value={values.rearTiresCondition}
              onChange={(e) =>
                onChange({ rearTiresCondition: e.target.value as TireConditionCode | "" })
              }
              data-testid="sell-rear-tires-select"
              options={[
                { value: "", label: isEs ? "No informado" : "Não informado" },
                ...TIRE_CONDITION_OPTIONS.map((o) => ({
                  value: o.value,
                  label: isEs ? o.labelEs : o.labelPt
                }))
              ]}
            />
          </div>
          {values.frontTiresCondition || values.rearTiresCondition ? (
            <TireConditionDisplay
              frontTiresCondition={values.frontTiresCondition || null}
              rearTiresCondition={values.rearTiresCondition || null}
              isEs={isEs}
            />
          ) : null}
        </section>

        {/* Declaração de avarias */}
        <section className="space-y-2 rounded-xl border border-[#363B42] bg-[#141619]/60 p-4">
          <p className="flex items-center gap-2 text-sm font-semibold text-[#F3F4F6]">
            <ShieldCheck className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
            {isEs ? "Declaración de daños visibles" : "Declaração de avarias visíveis"}
          </p>
          {damagePhotoCount > 0 ? (
            <p className="text-xs text-[#A7ADB7]">
              {isEs
                ? `Tienes ${damagePhotoCount} foto(s) de detalles/daños registrada(s) en el Paso 2.`
                : `Você possui ${damagePhotoCount} foto(s) de detalhes/avarias registrada(s) na Etapa 2.`}
            </p>
          ) : (
            <Checkbox
              checked={values.noDamagesDeclared}
              onChange={(e) => onChange({ noDamagesDeclared: e.target.checked })}
              label={
                isEs
                  ? "Declaro que el vehículo no presenta daños estéticos visibles relevantes"
                  : "Declaro que o veículo não apresenta avarias estéticas visíveis relevantes"
              }
              data-testid="sell-no-damages-checkbox"
            />
          )}
        </section>

        {/* Descrição, manutenção e permuta */}
        <section className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="sell-description-textarea"
              className="block text-xs font-medium text-[#F3F4F6]"
            >
              {isEs ? "Descripción comercial" : "Descrição comercial"}
            </label>
            <textarea
              id="sell-description-textarea"
              rows={4}
              value={values.description}
              onChange={(e) => onChange({ description: e.target.value })}
              placeholder={
                isEs
                  ? "Destaca diferenciadores, accesorios, uso, revisiones y estado general..."
                  : "Destaque diferenciais, acessórios, histórico de uso, revisões e estado geral..."
              }
              data-testid="sell-description-input"
              className="w-full rounded-lg border border-[#41464F] bg-[#25292F] px-3 py-2.5 text-sm text-[#F3F4F6] placeholder:text-[#939BA3] focus:border-[#F97316] focus:outline-none focus:ring-2 focus:ring-[#F97316]/30"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-3 rounded-lg border border-[#363B42] bg-[#141619]/60 p-3">
              <Checkbox
                checked={values.hasServiceRecords}
                onChange={(e) => onChange({ hasServiceRecords: e.target.checked })}
                label={
                  isEs
                    ? "Posee comprobantes de mantenimiento / manual"
                    : "Possui comprovantes de manutenção / manual"
                }
                data-testid="sell-has-service-records-checkbox"
              />
              <Input
                label={
                  isEs
                    ? "Notas de mantenimiento (opcional)"
                    : "Notas de manutenção / inspeções (opcional)"
                }
                placeholder={
                  isEs
                    ? "Ej.: Revisión de 40.000 km en concesionaria"
                    : "Ex.: Revisão de 40.000 km em concessionária"
                }
                value={values.maintenanceNotes}
                onChange={(e) => onChange({ maintenanceNotes: e.target.value })}
              />

              {/* Anexos (Foto ou PDF) persistidos no banco de dados */}
              <div className="space-y-2.5 border-t border-[#363B42] pt-3">
                <div className="flex flex-wrap items-end gap-2">
                  <div className="min-w-[180px] flex-1">
                    <Select
                      label={isEs ? "Tipo de documento" : "Tipo de documento"}
                      value={docCategory}
                      onChange={(e) => setDocCategory(e.target.value)}
                      data-testid="sell-maintenance-doc-category-select"
                      options={DOCUMENT_CATEGORY_OPTIONS.map((opt) => ({
                        value: opt.value,
                        label: isEs ? opt.labelEs : opt.labelPt
                      }))}
                    />
                  </div>
                  <input
                    ref={docInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    multiple
                    onChange={(e) => void handleAttachFiles(e)}
                    className="sr-only"
                    data-testid="sell-maintenance-file-input"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={uploadingDoc}
                    onClick={() => docInputRef.current?.click()}
                    data-testid="sell-maintenance-attach-btn"
                  >
                    <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                    {isEs ? "Adjuntar foto o PDF" : "Anexar foto ou PDF"}
                  </Button>
                </div>

                <p className="text-[11px] text-[#939BA3]">
                  {isEs
                    ? "Fotos (JPEG, PNG, WebP) o PDF hasta 10 MB — guardados en la base de datos y vinculados al historial del vehículo."
                    : "Fotos (JPEG, PNG, WebP) ou PDF até 10 MB — salvos no banco de dados e vinculados ao histórico do veículo."}
                </p>

                {docErrorMsg ? (
                  <p
                    role="alert"
                    className="rounded-md border border-rose-500/40 bg-rose-950/30 px-2.5 py-1.5 text-xs text-rose-200"
                  >
                    {docErrorMsg}
                  </p>
                ) : null}
                {docStatusMsg ? (
                  <p
                    role="status"
                    data-testid="sell-maintenance-upload-status"
                    className="rounded-md border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1.5 text-xs text-emerald-200"
                  >
                    {docStatusMsg}
                  </p>
                ) : null}

                {documents.length > 0 ? (
                  <ul className="space-y-2 pt-1">
                    {documents.map((doc) => {
                      const isPdf = doc.mimeType === "application/pdf";
                      return (
                        <li
                          key={doc.id}
                          data-testid="sell-maintenance-doc-item"
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#1F2329] px-3 py-2 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {isPdf ? (
                              <FileText
                                className="h-4 w-4 shrink-0 text-rose-300"
                                aria-hidden="true"
                              />
                            ) : (
                              <ImageIcon
                                className="h-4 w-4 shrink-0 text-emerald-300"
                                aria-hidden="true"
                              />
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-medium text-[#F3F4F6]">
                                {doc.originalFilename}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#939BA3]">
                                <Badge variant="default">
                                  {getDocumentCategoryLabel(doc.documentCategory, isEs)}
                                </Badge>
                                <span>{formatFileSize(doc.byteSize)}</span>
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <a
                              href={`/api/autostudio/documents/${encodeURIComponent(doc.id)}/content`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-[#363B42] bg-[#25292F] px-2 py-1 text-[11px] font-medium text-[#FF8426] hover:border-[#F97316]"
                            >
                              <ExternalLink className="h-3 w-3" aria-hidden="true" />
                              {isEs ? "Abrir" : "Abrir"}
                            </a>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              loading={deletingDocId === doc.id}
                              onClick={() => void handleDeleteDocument(doc.id)}
                              data-testid="sell-maintenance-doc-delete-btn"
                              className="text-rose-300 hover:text-rose-200"
                              aria-label={isEs ? "Eliminar anexo" : "Excluir anexo"}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-[#363B42] bg-[#141619]/60 p-3">
              <div className="flex items-center gap-2">
                <Handshake className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
                <Checkbox
                  checked={values.acceptsExchange}
                  onChange={(e) => onChange({ acceptsExchange: e.target.checked })}
                  label={isEs ? "Acepta permuta / vehículo en parte de pago" : "Aceita permuta / troca"}
                  data-testid="sell-accepts-exchange-checkbox"
                />
              </div>
              {values.acceptsExchange ? (
                <Input
                  label={isEs ? "Preferencias de permuta (opcional)" : "Preferências de troca (opcional)"}
                  placeholder={isEs ? "Ej.: SUV compacto hasta 2022" : "Ex.: SUV compacto até 2022"}
                  value={values.exchangeNotes}
                  onChange={(e) => onChange({ exchangeNotes: e.target.value })}
                />
              ) : null}
            </div>
          </div>
        </section>

        {/* Atribuição comercial (apenas Lojas / Dealers) */}
        {isDealer ? (
          <section className="space-y-3 rounded-xl border border-[#363B42] bg-[#141619]/60 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-[#F3F4F6]">
              <Building2 className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
              {isEs ? "Equipo comercial y stock (Tienda)" : "Equipe comercial e estoque (Loja)"}
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Select
                label={isEs ? "Sucursal" : "Filial"}
                value={values.branchId}
                onChange={(e) => onChange({ branchId: e.target.value })}
                options={[
                  { value: "", label: isEs ? "Matriz / General" : "Matriz / Geral" },
                  ...storeBranches.map((b) => ({ value: b.id, label: b.name }))
                ]}
              />
              <Select
                label={isEs ? "Vendedor responsable" : "Vendedor responsável"}
                value={values.responsibleSellerId}
                onChange={(e) => onChange({ responsibleSellerId: e.target.value })}
                options={[
                  { value: "", label: isEs ? "Por defecto de la tienda" : "Padrão da loja" },
                  ...activeSellers.map((s) => ({ value: s.id, label: s.displayName }))
                ]}
              />
              <Select
                label={isEs ? "Vendedor suplente" : "Vendedor substituto"}
                value={values.backupSellerId}
                onChange={(e) => onChange({ backupSellerId: e.target.value })}
                options={[
                  { value: "", label: isEs ? "Ninguno" : "Nenhum" },
                  ...activeSellers.map((s) => ({ value: s.id, label: s.displayName }))
                ]}
              />
              <Input
                label={isEs ? "Código de stock" : "Código de estoque"}
                placeholder="EX-1042"
                value={values.stockCode}
                onChange={(e) => onChange({ stockCode: e.target.value })}
              />
            </div>
          </section>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#363B42] pt-4">
          <Button type="button" variant="outline" onClick={onBack}>
            {isEs ? "← Volver a fotos" : "← Voltar para fotos"}
          </Button>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-[#A7ADB7]">{autosaveBadge}</span>
            <Button
              type="button"
              variant="primary"
              onClick={onContinue}
              data-testid="sell-step3-continue-btn"
            >
              {isEs ? "Continuar a identificación →" : "Continuar para identificação →"}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
