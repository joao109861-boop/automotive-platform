import QRCode from "qrcode";
import { formatMinorCurrency } from "../../lib/format";
import type {
  SheetCustomizationOptions,
  SheetDataItem,
  SheetModelFormat
} from "./types";

export const DEFAULT_SHEET_OPTIONS: SheetCustomizationOptions = {
  format: "sheet_a4",
  orientation: "portrait",
  showPrice: true,
  showPhoto: true,
  showSellerName: true,
  showPhone: true,
  showExtraSpecs: true,
  useStoreLogo: true,
  locale: "pt-BR"
};

export function resolvePublicMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith("/api/v1/marketplace/media/")) {
    return url.replace("/api/v1/marketplace/media/", "/api/marketplace/media/");
  }
  return url;
}

export function buildAbsoluteUrl(relativePath: string): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}${relativePath.startsWith("/") ? relativePath : `/${relativePath}`}`;
  }
  return `https://autofacil.local${relativePath.startsWith("/") ? relativePath : `/${relativePath}`}`;
}

export async function generateQrPngDataUrl(targetUrl: string, width = 360): Promise<string> {
  return QRCode.toDataURL(targetUrl, {
    width,
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#121416",
      light: "#FFFFFF"
    }
  });
}

export async function generateQrSvgString(targetUrl: string): Promise<string> {
  return QRCode.toString(targetUrl, {
    type: "svg",
    margin: 2,
    errorCorrectionLevel: "M",
    color: {
      dark: "#121416",
      light: "#FFFFFF"
    }
  });
}

export function triggerBrowserDownload(filename: string, hrefOrBlob: string | Blob): void {
  if (typeof document === "undefined") return;
  const link = document.createElement("a");
  let revokeUrl: string | null = null;
  if (typeof hrefOrBlob === "string") {
    link.href = hrefOrBlob;
  } else {
    revokeUrl = URL.createObjectURL(hrefOrBlob);
    link.href = revokeUrl;
  }
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (revokeUrl) {
    setTimeout(() => URL.revokeObjectURL(revokeUrl), 1000);
  }
}

export async function downloadQrCodePng(targetUrl: string, publicId: string): Promise<void> {
  const dataUrl = await generateQrPngDataUrl(targetUrl, 600);
  triggerBrowserDownload(`qr-${publicId}.png`, dataUrl);
}

export async function downloadQrCodeSvg(targetUrl: string, publicId: string): Promise<void> {
  const svg = await generateQrSvgString(targetUrl);
  const blob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  triggerBrowserDownload(`qr-${publicId}.svg`, blob);
}

function resolvePageFormatMm(
  format: SheetModelFormat,
  orientation: "portrait" | "landscape"
): [number, number] {
  if (format === "sheet_a4") {
    return orientation === "landscape" ? [297, 210] : [210, 297];
  }
  if (format === "sheet_a5") {
    return orientation === "landscape" ? [210, 148] : [148, 210];
  }
  return [100, 100];
}

export async function buildCommercialSheetsPdfBlob(
  items: readonly SheetDataItem[],
  options: SheetCustomizationOptions,
  originBaseUrl?: string
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const [wMm, hMm] = resolvePageFormatMm(options.format, options.orientation);
  const doc = new jsPDF({
    orientation:
      options.format === "label_100x100" || options.format === "standalone"
        ? "portrait"
        : options.orientation,
    unit: "mm",
    format: [wMm, hMm]
  });

  const isEs = options.locale === "es-PY";

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    if (!item) continue;
    if (idx > 0) {
      doc.addPage([wMm, hMm]);
    }
    const base = originBaseUrl ?? (typeof window !== "undefined" ? window.location.origin : "https://autofacil.local");
    const targetUrl = `${base.replace(/\/$/, "")}${item.qrTargetPath}`;
    const qrDataUrl = await generateQrPngDataUrl(targetUrl, 400);

    // Fundo branco limpo para impressão econômica e legível
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, wMm, hMm, "F");

    if (options.format === "standalone") {
      const qrSize = Math.min(wMm, hMm) - 24;
      doc.addImage(qrDataUrl, "PNG", (wMm - qrSize) / 2, 10, qrSize, qrSize);
      doc.setTextColor(18, 20, 22);
      doc.setFontSize(10);
      doc.text(`${item.publicId} — ${item.title.slice(0, 32)}`, wMm / 2, hMm - 6, {
        align: "center"
      });
      continue;
    }

    if (options.format === "label_100x100") {
      doc.setDrawColor(255, 107, 0);
      doc.setLineWidth(0.8);
      doc.rect(3, 3, 94, 94);
      doc.setTextColor(18, 20, 22);
      doc.setFontSize(10);
      doc.text(item.title.slice(0, 34), 6, 11);
      doc.setFontSize(8);
      doc.setTextColor(90, 96, 104);
      doc.text(
        `${item.manufactureYear ?? item.modelYear}/${item.modelYear} • ${item.publicId}`,
        6,
        16
      );
      if (options.showPrice) {
        doc.setFontSize(11);
        doc.setTextColor(255, 107, 0);
        doc.text(
          formatMinorCurrency(item.amountMinor, item.currencyCode, options.locale),
          6,
          23
        );
      }
      doc.addImage(qrDataUrl, "PNG", 24, 27, 52, 52);
      doc.setFontSize(7.5);
      doc.setTextColor(40, 44, 49);
      doc.text(isEs ? item.callToActionEs : item.callToActionPt, 50, 86, {
        align: "center",
        maxWidth: 88
      });
      if (options.showSellerName && item.responsibleSellerName) {
        doc.setFontSize(7);
        doc.text(`${isEs ? "Asesor" : "Consultor"}: ${item.responsibleSellerName}`, 50, 94, {
          align: "center"
        });
      }
      continue;
    }

    // Ficha Completa (A4) ou Compacta (A5)
    const margin = options.format === "sheet_a4" ? 14 : 10;
    const isCompact = options.format === "sheet_a5";
    const headerH = isCompact ? 16 : 22;

    doc.setFillColor(28, 31, 35);
    doc.rect(0, 0, wMm, headerH, "F");
    doc.setTextColor(255, 107, 0);
    doc.setFontSize(isCompact ? 11 : 14);
    const brandText =
      options.useStoreLogo && item.organizationName
        ? `AutoFacil  |  ${item.organizationName}`
        : "AutoFacil Plataforma Automotiva";
    doc.text(brandText.slice(0, 48), margin, headerH * 0.62);

    doc.setTextColor(244, 245, 247);
    doc.setFontSize(isCompact ? 8 : 10);
    doc.text(item.publicId, wMm - margin, headerH * 0.62, { align: "right" });

    let cursorY = headerH + (isCompact ? 8 : 12);
    doc.setTextColor(18, 20, 22);
    doc.setFontSize(isCompact ? 14 : 20);
    doc.text(item.title, margin, cursorY, { maxWidth: wMm - margin * 2 });
    cursorY += isCompact ? 7 : 10;

    doc.setFontSize(isCompact ? 9 : 11);
    doc.setTextColor(80, 86, 94);
    const subParts = [
      item.makeName,
      item.modelName,
      item.trimName,
      `${item.manufactureYear ?? item.modelYear}/${item.modelYear}`,
      item.stockCode ? `Estoque: ${item.stockCode}` : null
    ].filter(Boolean);
    doc.text(subParts.join(" • "), margin, cursorY, { maxWidth: wMm - margin * 2 });
    cursorY += isCompact ? 7 : 10;

    if (options.showPrice) {
      doc.setFontSize(isCompact ? 16 : 22);
      doc.setTextColor(255, 107, 0);
      doc.text(
        formatMinorCurrency(item.amountMinor, item.currencyCode, options.locale),
        margin,
        cursorY
      );
      cursorY += isCompact ? 8 : 12;
    }

    if (options.showExtraSpecs) {
      doc.setDrawColor(220, 224, 230);
      doc.setFillColor(247, 248, 250);
      const boxH = isCompact ? 22 : 28;
      doc.roundedRect(margin, cursorY, wMm - margin * 2, boxH, 2, 2, "FD");
      doc.setTextColor(28, 31, 35);
      doc.setFontSize(isCompact ? 8.5 : 10.5);
      const kmText =
        item.odometerKm !== null ? `${item.odometerKm.toLocaleString("pt-BR")} km` : "N/I";
      const row1 = `${isEs ? "Kilometraje" : "Quilometragem"}: ${kmText}   |   ${
        isEs ? "Combustible" : "Combustível"
      }: ${item.fuelType ?? "N/I"}`;
      const row2 = `${isEs ? "Transmisión" : "Transmissão"}: ${
        item.transmissionType ?? "N/I"
      }   |   ${isEs ? "Potencia" : "Potência"}: ${item.powerHp ? `${item.powerHp} cv` : "N/I"}`;
      doc.text(row1, margin + 4, cursorY + (isCompact ? 8 : 10));
      doc.text(row2, margin + 4, cursorY + (isCompact ? 16 : 20));
      cursorY += boxH + (isCompact ? 6 : 10);
    }

    // Bloco inferior com QR Code + chamada + vendedor
    const qrDim = isCompact ? 42 : 56;
    const footerBoxY = Math.max(cursorY + 4, hMm - qrDim - margin - 14);
    doc.setDrawColor(210, 214, 220);
    doc.roundedRect(margin, footerBoxY, wMm - margin * 2, qrDim + 8, 2, 2, "D");
    doc.addImage(qrDataUrl, "PNG", margin + 4, footerBoxY + 4, qrDim, qrDim);

    const textX = margin + qrDim + 10;
    const textMaxW = wMm - textX - margin - 4;
    doc.setTextColor(18, 20, 22);
    doc.setFontSize(isCompact ? 10 : 12);
    doc.text(isEs ? item.callToActionEs : item.callToActionPt, textX, footerBoxY + 12, {
      maxWidth: textMaxW
    });
    doc.setFontSize(isCompact ? 8 : 9.5);
    doc.setTextColor(90, 96, 104);
    doc.text(`${isEs ? "Enlace" : "Link"}: ${item.publicPath}`, textX, footerBoxY + 26, {
      maxWidth: textMaxW
    });
    if (options.showSellerName && item.responsibleSellerName) {
      doc.setTextColor(28, 31, 35);
      doc.text(
        `${isEs ? "Vendedor responsable" : "Vendedor responsável"}: ${item.responsibleSellerName}`,
        textX,
        footerBoxY + 34,
        { maxWidth: textMaxW }
      );
    }
    if (options.showPhone && item.responsibleSellerPhone) {
      doc.text(`WhatsApp: ${item.responsibleSellerPhone}`, textX, footerBoxY + 42, {
        maxWidth: textMaxW
      });
    }
  }

  return doc.output("blob");
}

export async function downloadCommercialSheetsPdf(
  items: readonly SheetDataItem[],
  options: SheetCustomizationOptions,
  filename: string
): Promise<void> {
  const blob = await buildCommercialSheetsPdfBlob(items, options);
  triggerBrowserDownload(filename, blob);
}
