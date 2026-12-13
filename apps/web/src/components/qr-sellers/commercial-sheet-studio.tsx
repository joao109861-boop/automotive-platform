"use client";

import Image from "next/image";
import { useLocale } from "next-intl";
import { Download, FileText, Printer, QrCode, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import { formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select } from "@/components/ui/select";
import {
  buildAbsoluteUrl,
  DEFAULT_SHEET_OPTIONS,
  downloadCommercialSheetsPdf,
  downloadQrCodePng,
  downloadQrCodeSvg,
  generateQrPngDataUrl,
  resolvePublicMediaUrl
} from "./qr-code-utils";
import type {
  SheetCustomizationOptions,
  SheetDataItem,
  SheetModelFormat,
  SheetOrientation
} from "./types";

export function CommercialSheetStudio({
  items,
  organizationId,
  onClose,
  onMarkedGenerated
}: {
  items: readonly SheetDataItem[];
  organizationId?: string | null;
  onClose?: () => void;
  onMarkedGenerated?: (updated: readonly SheetDataItem[]) => void;
}) {
  const locale = (useLocale() as SupportedLocale) === "es-PY" ? "es-PY" : "pt-BR";
  const isEs = locale === "es-PY";

  const [options, setOptions] = useState<SheetCustomizationOptions>({
    ...DEFAULT_SHEET_OPTIONS,
    locale
  });
  const [previewQrUrl, setPreviewQrUrl] = useState<string>("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const primaryItem = items[0];
  const qrTargetUrl = primaryItem ? buildAbsoluteUrl(primaryItem.qrTargetPath) : "";

  useEffect(() => {
    if (!qrTargetUrl) return;
    let cancelled = false;
    void generateQrPngDataUrl(qrTargetUrl, 280).then((url) => {
      if (!cancelled) setPreviewQrUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [qrTargetUrl]);

  if (!primaryItem) return null;

  async function markGeneratedOnServer(): Promise<readonly SheetDataItem[]> {
    if (!primaryItem) return items;
    if (items.length === 1) {
      const res = await fetch(
        `/api/listings/${encodeURIComponent(primaryItem.listingId)}/sheet-generated`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ formatCode: options.format })
        }
      );
      if (res.ok) {
        const updated = (await res.json()) as SheetDataItem;
        onMarkedGenerated?.([updated]);
        return [updated];
      }
      return items;
    }

    if (organizationId) {
      const res = await fetch(
        `/api/organizations/${encodeURIComponent(organizationId)}/listings/sheets-batch`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            listingIds: items.map((i) => i.listingId),
            formatCode: options.format
          })
        }
      );
      if (res.ok) {
        const payload = (await res.json()) as {
          items: SheetDataItem[];
          administrativeNotice: string;
        };
        onMarkedGenerated?.(payload.items);
        return payload.items;
      }
    }
    return items;
  }

  async function handleDownloadPdf() {
    setBusy("pdf");
    setErrorMsg(null);
    setNotice(null);
    try {
      const updated = await markGeneratedOnServer();
      const filename =
        updated.length === 1
          ? `ficha-${updated[0]?.publicId ?? "veiculo"}-${options.format}.pdf`
          : `fichas-lote-${updated.length}-veiculos-${options.format}.pdf`;
      await downloadCommercialSheetsPdf(updated, options, filename);
      setNotice(
        isEs
          ? `PDF generado (${updated.length} vehículo(s)). Registro administrativo guardado; no presupone instalación física.`
          : `PDF gerado (${updated.length} veículo(s)). Indicador administrativo registrado (não presume instalação física no veículo).`
      );
    } catch {
      setErrorMsg(isEs ? "No se pudo generar el PDF." : "Não foi possível gerar o PDF.");
    } finally {
      setBusy(null);
    }
  }

  async function handlePrintBrowser() {
    setBusy("print");
    setErrorMsg(null);
    try {
      await markGeneratedOnServer();
      if (typeof window !== "undefined") {
        window.print();
      }
      setNotice(
        isEs
          ? "Impresión iniciada. Registro administrativo actualizado."
          : "Impressão via navegador iniciada. Indicador administrativo atualizado."
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      data-testid="commercial-sheet-studio"
      className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-5 text-[#F4F5F7]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#363B42] pb-4">
        <div>
          <Badge variant="accent">
            {items.length > 1
              ? isEs
                ? `Impresión en lote (${items.length} vehículos)`
                : `Impressão em Lote (${items.length} veículos)`
              : isEs
                ? "Ficha Comercial Imprimible"
                : "Ficha Comercial para Impressão"}
          </Badge>
          <h3 className="mt-1 text-lg font-bold text-[#F4F5F7]">{primaryItem.title}</h3>
          <p className="text-xs text-[#969DA6]">
            {primaryItem.publicId} •{" "}
            {primaryItem.sheetGeneratedCount > 0
              ? `Gerada ${primaryItem.sheetGeneratedCount}x (não presume instalação física)`
              : "Ainda não gerada administrativamente"}
          </p>
        </div>
        {onClose ? (
          <Button type="button" variant="ghost" size="sm" onClick={onClose} aria-label="Fechar">
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Painel de Personalização */}
        <div className="space-y-4 lg:col-span-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <div>
              <Select
                label={isEs ? "Modelo de impresión" : "Modelo / Formato de Impressão"}
                value={options.format}
                onChange={(e) =>
                  setOptions((prev) => ({ ...prev, format: e.target.value as SheetModelFormat }))
                }
                data-testid="sheet-format-select"
                options={[
                  { value: "sheet_a4", label: "Modelo A — Ficha completa (A4)" },
                  { value: "sheet_a5", label: "Modelo B — Ficha compacta (A5)" },
                  { value: "label_100x100", label: "Modelo C — Etiqueta (100 × 100 mm)" },
                  { value: "standalone", label: "Modelo D — QR Code individual" }
                ]}
              />
            </div>

            {options.format === "sheet_a4" || options.format === "sheet_a5" ? (
              <div>
                <Select
                  label={isEs ? "Orientación" : "Orientação da Página"}
                  value={options.orientation}
                  onChange={(e) =>
                    setOptions((prev) => ({
                      ...prev,
                      orientation: e.target.value as SheetOrientation
                    }))
                  }
                  options={[
                    { value: "portrait", label: isEs ? "Vertical (Retrato)" : "Retrato" },
                    { value: "landscape", label: isEs ? "Horizontal (Paisaje)" : "Paisagem" }
                  ]}
                />
              </div>
            ) : null}
          </div>

          <div className="space-y-2 rounded-lg border border-[#363B42] bg-[#282C31] p-3 text-xs">
            <p className="font-semibold text-[#F4F5F7]">
              {isEs ? "Campos visibles en la ficha" : "Personalização dos Campos"}
            </p>
            <Checkbox
              label={isEs ? "Mostrar precio" : "Exibir preço"}
              checked={options.showPrice}
              onChange={(e) => setOptions((prev) => ({ ...prev, showPrice: e.target.checked }))}
            />
            <Checkbox
              label={isEs ? "Mostrar fotografía principal" : "Exibir fotografia"}
              checked={options.showPhoto}
              onChange={(e) => setOptions((prev) => ({ ...prev, showPhoto: e.target.checked }))}
            />
            <Checkbox
              label={isEs ? "Mostrar vendedor responsable" : "Exibir nome do vendedor"}
              checked={options.showSellerName}
              onChange={(e) =>
                setOptions((prev) => ({ ...prev, showSellerName: e.target.checked }))
              }
            />
            <Checkbox
              label={isEs ? "Mostrar teléfono/WhatsApp" : "Exibir telefone / WhatsApp"}
              checked={options.showPhone}
              onChange={(e) => setOptions((prev) => ({ ...prev, showPhone: e.target.checked }))}
            />
            <Checkbox
              label={isEs ? "Mostrar ficha técnica resumida" : "Exibir características complementares"}
              checked={options.showExtraSpecs}
              onChange={(e) =>
                setOptions((prev) => ({ ...prev, showExtraSpecs: e.target.checked }))
              }
            />
            <Checkbox
              label={isEs ? "Usar logotipo de la tienda" : "Utilizar logotipo / nome da loja"}
              checked={options.useStoreLogo}
              onChange={(e) => setOptions((prev) => ({ ...prev, useStoreLogo: e.target.checked }))}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={busy !== null}
              data-testid="sheet-download-pdf-btn"
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              {busy === "pdf"
                ? "Gerando PDF..."
                : items.length > 1
                  ? `Baixar PDF Consolidado (${items.length})`
                  : "Baixar PDF"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => void handlePrintBrowser()}
              disabled={busy !== null}
              data-testid="sheet-print-btn"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              Imprimir
            </Button>
            {items.length === 1 ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void downloadQrCodePng(qrTargetUrl, primaryItem.publicId)}
                  data-testid="sheet-download-png-btn"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  QR PNG
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void downloadQrCodeSvg(qrTargetUrl, primaryItem.publicId)}
                  data-testid="sheet-download-svg-btn"
                >
                  <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                  QR SVG
                </Button>
              </>
            ) : null}
          </div>

          {notice ? (
            <p className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200">
              {notice}
            </p>
          ) : null}
          {errorMsg ? (
            <p className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </p>
          ) : null}
        </div>

        {/* Pré-visualização Fiel para Impressão */}
        <div className="lg:col-span-7">
          <p className="mb-2 text-xs font-medium text-[#969DA6]">
            {isEs ? "Vista previa antes de imprimir" : "Pré-visualização antes da impressão"} (
            {options.format})
          </p>
          <div
            id="printable-commercial-sheet"
            data-testid="sheet-preview-card"
            className={`mx-auto rounded-lg border border-[#363B42] bg-white p-5 text-[#121416] shadow-lg ${
              options.format === "label_100x100"
                ? "max-w-[340px]"
                : options.format === "standalone"
                  ? "max-w-[280px] text-center"
                  : options.orientation === "landscape"
                    ? "max-w-full"
                    : "max-w-[520px]"
            }`}
          >
            {options.format === "standalone" ? (
              <div className="flex flex-col items-center gap-3 py-4">
                {previewQrUrl ? (
                  <Image
                    src={previewQrUrl}
                    alt={`QR Code ${primaryItem.publicId}`}
                    width={192}
                    height={192}
                    unoptimized
                    className="h-48 w-48"
                  />
                ) : null}
                <p className="text-xs font-bold text-[#121416]">
                  {primaryItem.publicId} • {primaryItem.title}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider text-[#FF6B00]">
                      {options.useStoreLogo && primaryItem.organizationName
                        ? `AutoFacil | ${primaryItem.organizationName}`
                        : "AutoFacil"}
                    </p>
                    {primaryItem.branchName ? (
                      <p className="text-[11px] text-slate-600">{primaryItem.branchName}</p>
                    ) : null}
                  </div>
                  <div className="text-right text-[11px] text-slate-600">
                    <p className="font-mono font-bold text-[#121416]">{primaryItem.publicId}</p>
                    {primaryItem.stockCode ? <p>Estoque: {primaryItem.stockCode}</p> : null}
                  </div>
                </div>

                {options.showPhoto &&
                resolvePublicMediaUrl(primaryItem.coverImageUrl) &&
                options.format !== "label_100x100" ? (
                  <div className="relative h-44 w-full overflow-hidden rounded-md bg-slate-100">
                    <Image
                      src={resolvePublicMediaUrl(primaryItem.coverImageUrl) ?? ""}
                      alt={primaryItem.title}
                      fill
                      unoptimized
                      className="object-cover"
                    />
                  </div>
                ) : null}

                <div>
                  <h4 className="text-lg font-extrabold text-[#121416]">{primaryItem.title}</h4>
                  <p className="text-xs text-slate-600">
                    {[
                      primaryItem.makeName,
                      primaryItem.modelName,
                      primaryItem.trimName,
                      `${primaryItem.manufactureYear ?? primaryItem.modelYear}/${primaryItem.modelYear}`
                    ]
                      .filter(Boolean)
                      .join(" • ")}
                  </p>
                  {options.showPrice ? (
                    <p className="mt-1.5 text-xl font-black text-[#FF6B00] tabular-nums">
                      {formatMinorCurrency(
                        primaryItem.amountMinor,
                        primaryItem.currencyCode,
                        locale
                      )}
                    </p>
                  ) : null}
                </div>

                {options.showExtraSpecs && options.format !== "label_100x100" ? (
                  <div className="grid grid-cols-2 gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs">
                    <div>
                      <span className="text-slate-500">Quilometragem: </span>
                      <strong>
                        {primaryItem.odometerKm !== null
                          ? `${primaryItem.odometerKm.toLocaleString("pt-BR")} km`
                          : "N/I"}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Combustível: </span>
                      <strong>{primaryItem.fuelType ?? "N/I"}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Transmissão: </span>
                      <strong>{primaryItem.transmissionType ?? "N/I"}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">Motor / Potência: </span>
                      <strong>{primaryItem.powerHp ? `${primaryItem.powerHp} cv` : "N/I"}</strong>
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-col items-center gap-3 rounded-md border border-slate-200 p-3 sm:flex-row">
                  {previewQrUrl ? (
                    <Image
                      src={previewQrUrl}
                      alt={`QR Code ${primaryItem.publicId}`}
                      width={112}
                      height={112}
                      unoptimized
                      className="h-28 w-28 shrink-0 rounded border border-slate-200"
                    />
                  ) : null}
                  <div className="min-w-0 space-y-1 text-xs">
                    <p className="font-bold text-[#121416]">
                      {isEs ? primaryItem.callToActionEs : primaryItem.callToActionPt}
                    </p>
                    <p className="truncate font-mono text-[11px] text-slate-600">
                      {primaryItem.publicPath}
                    </p>
                    {options.showSellerName && primaryItem.responsibleSellerName ? (
                      <p className="text-slate-800">
                        Vendedor responsável: <strong>{primaryItem.responsibleSellerName}</strong>
                      </p>
                    ) : null}
                    {options.showPhone && primaryItem.responsibleSellerPhone ? (
                      <p className="text-slate-700">
                        WhatsApp: {primaryItem.responsibleSellerPhone}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
