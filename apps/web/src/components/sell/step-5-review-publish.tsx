"use client";

import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Eye,
  FileCheck2,
  ShieldCheck
} from "lucide-react";
import type { SupportedLocale } from "@automotive-platform/types";
import type { AutoStudioListingPackage } from "@/components/autostudio/autostudio-workspace";
import { formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export const PUBLICATION_TERMS_VERSION = "2026-12-v1";

interface Step5ReviewPublishProps {
  locale: SupportedLocale;
  title: string;
  priceMinor: number | null;
  currencyCode: "BRL" | "PYG" | "USD";
  city: string;
  regionLabel: string;
  countryCode: "BR" | "PY";
  odometerLabel: string;
  maskedIdentifier: string;
  maskedPlate: string | null;
  approvedPhotosCount: number;
  hasVinValidated: boolean;
  completenessPct: number;
  packages: readonly AutoStudioListingPackage[];
  selectedPackageCode: string;
  onSelectPackage: (code: string) => void;
  reportSponsorshipEnabled: boolean;
  reportSponsorshipMaxReports: string;
  onToggleSponsorship: (enabled: boolean) => void;
  onChangeSponsorshipMax: (value: string) => void;
  termsAccepted: boolean;
  onToggleTerms: (accepted: boolean) => void;
  onOpenPreview: () => void;
  onBack: () => void;
  onGoToStep4: () => void;
  publishing?: boolean;
  errorMessage?: string | null;
}

export function Step5ReviewPublish({
  locale,
  title,
  priceMinor,
  currencyCode,
  city,
  regionLabel,
  countryCode,
  odometerLabel,
  maskedIdentifier,
  maskedPlate,
  approvedPhotosCount,
  hasVinValidated,
  completenessPct,
  packages,
  selectedPackageCode,
  onSelectPackage,
  reportSponsorshipEnabled,
  reportSponsorshipMaxReports,
  onToggleSponsorship,
  onChangeSponsorshipMax,
  termsAccepted,
  onToggleTerms,
  onOpenPreview,
  onBack,
  onGoToStep4,
  publishing = false,
  errorMessage
}: Step5ReviewPublishProps) {
  const isEs = locale === "es-PY";
  const canPreview = hasVinValidated && approvedPhotosCount > 0 && Boolean(priceMinor && priceMinor > 0) && termsAccepted;

  return (
    <Card data-testid="sell-step5-card">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <CheckCircle2 className="h-5 w-5 text-[#FF8426]" aria-hidden="true" />
              {isEs ? "5. Revisión y publicación" : "5. Revisão e publicação"}
            </CardTitle>
            <CardDescription className="mt-1">
              {isEs
                ? "Revisa los datos del anuncio, acepta los términos y previsualiza el resultado final."
                : "Revise os dados do anúncio, aceite os termos e visualize a prévia completa 1:1."}
            </CardDescription>
          </div>
          <div className="rounded-lg border border-[#363B42] bg-[#141619] px-3 py-1.5 text-right">
            <p className="text-[10px] uppercase tracking-wide text-[#939BA3]">
              {isEs ? "Completitud del anuncio" : "Completude dos dados atuais"}
            </p>
            <p className="text-sm font-bold text-[#FF8426] tabular-nums">{completenessPct}%</p>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {!hasVinValidated ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/50 bg-amber-950/25 p-3 text-xs text-amber-100">
            <p className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
              {isEs
                ? "Debes validar el VIN/Chasis en el Paso 4 antes de publicar."
                : "Você precisa validar o VIN/Chassi na Etapa 4 antes de publicar."}
            </p>
            <Button type="button" size="sm" variant="outline" onClick={onGoToStep4}>
              {isEs ? "Ir a Identificación" : "Ir para Identificação"}
            </Button>
          </div>
        ) : null}

        {/* Resumo do anúncio */}
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#363B42] bg-[#141619]/60 p-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div>
            <p className="text-[#939BA3]">{isEs ? "Título" : "Título"}</p>
            <p className="mt-0.5 font-semibold text-[#F3F4F6]">{title}</p>
          </div>
          <div>
            <p className="text-[#939BA3]">{isEs ? "Precio" : "Preço"}</p>
            <p className="mt-0.5 font-bold text-[#FF8426] tabular-nums">
              {priceMinor && priceMinor > 0
                ? formatMinorCurrency(priceMinor, currencyCode, locale)
                : "—"}
            </p>
          </div>
          <div>
            <p className="text-[#939BA3]">{isEs ? "Ubicación y km" : "Localização e km"}</p>
            <p className="mt-0.5 font-medium text-[#F3F4F6]">
              {city || "—"}{regionLabel ? ` · ${regionLabel}` : ""} ({countryCode}) · {odometerLabel}
            </p>
          </div>
          <div>
            <p className="text-[#939BA3]">{isEs ? "Identificación / Fotos" : "Identificação / Fotos"}</p>
            <p className="mt-0.5 font-mono text-[#F3F4F6]">
              {maskedIdentifier}
              {maskedPlate ? ` · ${maskedPlate}` : ""} · {approvedPhotosCount}{" "}
              {isEs ? "foto(s)" : "foto(s)"}
            </p>
          </div>
        </div>

        <p className="text-[11px] text-[#939BA3]">
          {isEs
            ? "Nota: la completitud anterior mide solo los datos actuales de este anuncio y no equivale al AutoTrust Score histórico."
            : "Nota: a completude acima mede apenas os dados atuais deste anúncio e não equivale ao AutoTrust Score histórico (exclusivo do AutoReport)."}
        </p>

        {/* Pacote / Modalidade */}
        {packages.length > 0 ? (
          <div className="space-y-2 rounded-xl border border-[#363B42] bg-[#141619]/60 p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-[#F3F4F6]">
              <CreditCard className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
              {isEs ? "Modalidad de publicación" : "Modalidade de publicação"}
            </p>
            <Select
              label={isEs ? "Selecciona el paquete" : "Selecione o pacote"}
              value={selectedPackageCode}
              onChange={(e) => onSelectPackage(e.target.value)}
              data-testid="sell-step5-package-select"
              options={packages.map((p) => ({
                value: p.code,
                label: `${isEs ? p.nameEs : p.namePt} (${p.durationDays} ${isEs ? "días" : "dias"})`
              }))}
            />
          </div>
        ) : null}

        {/* Patrocínio do relatório pelo vendedor (Decisão A11) */}
        <div
          data-testid="sell-step5-sponsorship-card"
          className="space-y-3 rounded-xl border border-emerald-500/35 bg-emerald-950/15 p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <FileCheck2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-[#F3F4F6]">
                  {isEs
                    ? "Patrocinar informe histórico para compradores"
                    : "Patrocinar relatório histórico aos interessados"}
                </p>
                <p className="text-xs text-[#A7ADB7]">
                  {isEs
                    ? "Aumenta la confianza mostrando el sello oficial sin alterar el contenido del informe."
                    : "Aumenta a confiabilidade exibindo o selo oficial no anúncio sem influenciar o conteúdo do relatório."}
                </p>
              </div>
            </div>
            {reportSponsorshipEnabled ? (
              <Badge variant="ok" data-testid="sell-step5-sponsorship-preview-badge">
                <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                {isEs ? "Informe Liberado por el Vendedor" : "Relatório Liberado pelo Vendedor"}
              </Badge>
            ) : null}
          </div>

          <Checkbox
            checked={reportSponsorshipEnabled}
            onChange={(e) => onToggleSponsorship(e.target.checked)}
            label={
              isEs
                ? "Sí, quiero ofrecer el informe histórico a los interesados de este anuncio"
                : "Sim, desejo oferecer o relatório histórico aos interessados deste anúncio"
            }
            data-testid="sell-step5-sponsorship-toggle"
          />

          {reportSponsorshipEnabled ? (
            <div className="max-w-xs">
              <Input
                label={
                  isEs
                    ? "Límite de informes patrocinados (vacío = ilimitado)"
                    : "Limite de relatórios patrocinados (vazio = ilimitado)"
                }
                type="number"
                min={1}
                max={10000}
                placeholder={isEs ? "Ej.: 20" : "Ex.: 20"}
                value={reportSponsorshipMaxReports}
                onChange={(e) => onChangeSponsorshipMax(e.target.value)}
                data-testid="sell-step5-sponsorship-max-input"
              />
            </div>
          ) : null}
        </div>

        {/* Termos de Publicação obrigatórios (Decisão A7) */}
        <div className="space-y-2 rounded-xl border border-[#41464F] bg-[#25292F] p-4">
          <Checkbox
            checked={termsAccepted}
            onChange={(e) => onToggleTerms(e.target.checked)}
            label={
              isEs
                ? `Acepto los Términos de Publicación (v${PUBLICATION_TERMS_VERSION}), incluyendo el uso de fotos anonimizadas y registros comerciales para el historial técnico permanente (AutoReport).`
                : `Aceito os Termos de Publicação (v${PUBLICATION_TERMS_VERSION}), incluindo a composição do histórico técnico permanente (AutoReport) com as fotos anonimizadas e dados comerciais deste anúncio.`
            }
            data-testid="sell-step5-terms-checkbox"
          />
          <p className="text-[11px] text-[#939BA3]">
            {isEs
              ? "Las placas, documentos e identidad de propietarios anteriores nunca se exponen públicamente."
              : "Placas, documentos e identidade de proprietários anteriores nunca são expostos ao público."}
          </p>
        </div>

        {errorMessage ? (
          <p
            role="alert"
            data-testid="sell-step5-error"
            className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
          >
            {errorMessage}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#363B42] pt-4">
          <Button type="button" variant="outline" onClick={onBack}>
            {isEs ? "← Volver a Identificación" : "← Voltar para Identificação"}
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={!canPreview || publishing}
            loading={publishing}
            onClick={onOpenPreview}
            iconLeft={<Eye className="h-4 w-4" aria-hidden="true" />}
            data-testid="sell-preview-btn"
          >
            {isEs ? "Ver anuncio y publicar" : "Ver anúncio"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
