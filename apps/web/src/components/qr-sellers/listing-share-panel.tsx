"use client";

import Image from "next/image";
import Link from "next/link";
import { useLocale } from "next-intl";
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  MessageCircle,
  Printer,
  QrCode,
  Share2,
  UserCheck
} from "lucide-react";
import { useEffect, useState } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CommercialSheetStudio } from "./commercial-sheet-studio";
import {
  buildAbsoluteUrl,
  downloadQrCodePng,
  downloadQrCodeSvg,
  generateQrPngDataUrl,
  resolvePublicMediaUrl
} from "./qr-code-utils";
import type { ListingShareKitPayload, SheetDataItem } from "./types";

export function ListingSharePanel({
  listingId,
  initialKit = null,
  showPublishConfirmation = false
}: {
  listingId: string;
  initialKit?: ListingShareKitPayload | null;
  showPublishConfirmation?: boolean;
}) {
  const locale = (useLocale() as SupportedLocale) === "es-PY" ? "es-PY" : "pt-BR";
  const isEs = locale === "es-PY";

  const [kit, setKit] = useState<ListingShareKitPayload | null>(initialKit);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [sheetModalOpen, setSheetModalOpen] = useState<boolean>(false);

  const effectiveKit =
    initialKit && initialKit.listingId === listingId
      ? initialKit
      : kit && kit.listingId === listingId
        ? kit
        : null;

  useEffect(() => {
    if (initialKit && initialKit.listingId === listingId) {
      return;
    }
    let cancelled = false;
    void fetch(`/api/listings/${encodeURIComponent(listingId)}/share-kit`)
      .then((res) => (res.ok ? (res.json() as Promise<ListingShareKitPayload>) : null))
      .then((data) => {
        if (!cancelled && data) setKit(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [listingId, initialKit]);

  const qrAbsoluteUrl = effectiveKit ? buildAbsoluteUrl(effectiveKit.qrTargetPath) : "";
  const publicAbsoluteUrl = effectiveKit ? buildAbsoluteUrl(effectiveKit.publicPath) : "";

  useEffect(() => {
    if (!qrAbsoluteUrl) return;
    let cancelled = false;
    void generateQrPngDataUrl(qrAbsoluteUrl, 320).then((url) => {
      if (!cancelled) setQrDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [qrAbsoluteUrl]);

  if (!effectiveKit) {
    return (
      <Card>
        <CardContent className="py-6 text-xs text-[#969DA6]">
          Gerando kit permanente de compartilhamento e QR Code...
        </CardContent>
      </Card>
    );
  }

  async function recordShareEvent(source: "dealer_share" | "whatsapp") {
    if (!effectiveKit) return;
    await fetch("/api/qr-events/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        listingId: effectiveKit.listingId,
        eventType: "share",
        source
      })
    }).catch(() => undefined);
  }

  async function handleCopyLink() {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(publicAbsoluteUrl);
      setCopyFeedback(isEs ? "Enlace copiado" : "Link copiado!");
      void recordShareEvent("dealer_share");
      setTimeout(() => setCopyFeedback(null), 2500);
    }
  }

  async function handleNativeShare() {
    if (!effectiveKit) return;
    const shareTitle = effectiveKit.sheetData.title;
    const shareText = `${shareTitle} (${effectiveKit.publicId}) — ${publicAbsoluteUrl}`;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: shareTitle,
          text: shareText,
          url: publicAbsoluteUrl
        });
        void recordShareEvent("dealer_share");
        return;
      } catch {
        // Fallback para copiar link
      }
    }
    await handleCopyLink();
  }

  function handleWhatsAppShare() {
    if (!effectiveKit) return;
    const text = `Confira este veículo: ${effectiveKit.sheetData.title} (${effectiveKit.publicId}) — ${publicAbsoluteUrl}?src=whatsapp`;
    void recordShareEvent("whatsapp");
    if (typeof window !== "undefined") {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <div className="space-y-4" data-testid="listing-share-panel">
      <Card className="border-emerald-500/40 bg-[#1C1F23]">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1">
              <Badge variant={showPublishConfirmation ? "ok" : "accent"}>
                <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                {showPublishConfirmation
                  ? isEs
                    ? "¡Aviso publicado con QR permanente!"
                    : "Anúncio publicado com QR Code permanente!"
                  : isEs
                    ? "Compartir & QR Code"
                    : "Compartilhamento & QR Code do Anúncio"}
              </Badge>
              <CardTitle className="text-lg text-[#F4F5F7]">
                {effectiveKit.sheetData.title}
              </CardTitle>
              <CardDescription>
                Código público permanente:{" "}
                <strong className="text-[#F4F5F7]">{effectiveKit.publicId}</strong> — permanece
                válido mesmo após alterações de preço, fotos ou vendedor.
              </CardDescription>
            </div>
            {effectiveKit.responsibleSeller ? (
              <div
                data-testid="share-panel-responsible-seller"
                className="flex items-center gap-2 rounded-lg border border-[#363B42] bg-[#282C31] px-3 py-2 text-xs"
              >
                <UserCheck className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                <div>
                  <p className="text-[#969DA6]">Vendedor responsável</p>
                  <p className="font-semibold text-[#F4F5F7]">
                    {effectiveKit.responsibleSeller.displayName}
                  </p>
                </div>
              </div>
            ) : null}
          </div>
        </CardHeader>

        <CardContent className="grid grid-cols-1 gap-6 md:grid-cols-12">
          {/* Coluna Esquerda: Foto principal + QR Code */}
          <div className="flex flex-col gap-3 sm:flex-row md:col-span-5">
            {resolvePublicMediaUrl(effectiveKit.sheetData.coverImageUrl) ? (
              <div className="relative h-40 w-full overflow-hidden rounded-lg border border-[#363B42] bg-[#282C31] sm:w-44">
                <Image
                  src={resolvePublicMediaUrl(effectiveKit.sheetData.coverImageUrl) ?? ""}
                  alt={effectiveKit.sheetData.title}
                  fill
                  unoptimized
                  className="object-cover"
                />
              </div>
            ) : null}

            <div className="flex flex-col items-center justify-center rounded-lg border border-[#363B42] bg-white p-3">
              {qrDataUrl ? (
                <Image
                  src={qrDataUrl}
                  alt={`QR Code ${effectiveKit.publicId}`}
                  width={128}
                  height={128}
                  unoptimized
                  data-testid="listing-qr-image"
                  className="h-32 w-32"
                />
              ) : (
                <div className="flex h-32 w-32 items-center justify-center text-xs text-slate-500">
                  QR...
                </div>
              )}
              <span className="mt-1 font-mono text-[11px] font-bold text-[#121416]">
                {effectiveKit.publicId}
              </span>
            </div>
          </div>

          {/* Coluna Direita: Link permanente e ações */}
          <div className="flex flex-col justify-between space-y-4 md:col-span-7">
            <div className="rounded-lg border border-[#363B42] bg-[#282C31] p-3">
              <p className="text-[11px] font-medium text-[#969DA6]">
                {isEs ? "Enlace público permanente" : "Link público permanente do anúncio"}
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <code
                  data-testid="listing-public-url"
                  className="truncate text-xs font-semibold text-[#FF9140]"
                >
                  {publicAbsoluteUrl}
                </code>
                {copyFeedback ? (
                  <span className="text-xs font-semibold text-emerald-400">{copyFeedback}</span>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleCopyLink()}
                data-testid="share-copy-link-btn"
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copiar link
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleNativeShare()}
                data-testid="share-native-btn"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                Compartilhar
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={handleWhatsAppShare}
                data-testid="share-whatsapp-btn"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Compartilhar via WhatsApp
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void downloadQrCodePng(qrAbsoluteUrl, effectiveKit.publicId)}
                data-testid="share-download-qr-png-btn"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Baixar QR PNG
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void downloadQrCodeSvg(qrAbsoluteUrl, effectiveKit.publicId)}
                data-testid="share-download-qr-svg-btn"
              >
                <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                Baixar QR SVG
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => setSheetModalOpen((prev) => !prev)}
                data-testid="share-print-sheet-btn"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Imprimir ficha do veículo
              </Button>
              <Link
                href={effectiveKit.publicPath}
                target="_blank"
                data-testid="share-view-listing-link"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#363B42] bg-[#282C31] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                Visualizar anúncio
              </Link>
            </div>
          </div>
        </CardContent>
      </Card>

      {sheetModalOpen ? (
        <CommercialSheetStudio
          items={[effectiveKit.sheetData]}
          onClose={() => setSheetModalOpen(false)}
          onMarkedGenerated={(updated: readonly SheetDataItem[]) => {
            if (updated[0]) {
              setKit((prev) => (prev ? { ...prev, sheetData: updated[0]! } : prev));
            }
          }}
        />
      ) : null}
    </div>
  );
}
