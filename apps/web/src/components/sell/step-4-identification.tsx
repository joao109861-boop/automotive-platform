"use client";

import { AlertTriangle, CheckCircle2, Lock, ScanSearch, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import type { DraftVehicleSummary } from "@/components/autostudio/autostudio-workspace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface IdentityResolutionMismatch {
  mismatchedFields: string[];
  draftSummary: {
    configurationId?: string | null;
    configurationSummary?: string | null;
    manufactureYear?: number;
    modelYear?: number;
  };
  canonicalSummary: {
    configurationId?: string | null;
    configurationSummary?: string | null;
    manufactureYear?: number;
    modelYear?: number;
  };
}

interface Step4IdentificationProps {
  locale: SupportedLocale;
  draftId: string;
  vehicleSummary: DraftVehicleSummary | null;
  identityResolutionStatus: string;
  initialMismatch: IdentityResolutionMismatch | null;
  saleCountryCode: "BR" | "PY";
  onResolved: (result: {
    resolutionStatus: string;
    canonicalVehicleId: string | null;
    maskedIdentifier: string;
    maskedPlate: string | null;
    message: string;
    applyCanonicalAttributes?: IdentityResolutionMismatch["canonicalSummary"];
  }) => Promise<void>;
  onBack: () => void;
  onContinue: () => void;
}

const FIELD_LABELS_PT: Record<string, string> = {
  manufactureYear: "Ano de fabricação",
  modelYear: "Ano-modelo",
  configuration: "Marca / Modelo / Versão"
};

const FIELD_LABELS_ES: Record<string, string> = {
  manufactureYear: "Año de fabricación",
  modelYear: "Año-modelo",
  configuration: "Marca / Modelo / Versión"
};

export function Step4Identification({
  locale,
  draftId,
  vehicleSummary,
  identityResolutionStatus,
  initialMismatch,
  saleCountryCode,
  onResolved,
  onBack,
  onContinue
}: Step4IdentificationProps) {
  const isEs = locale === "es-PY";
  const [identifierType, setIdentifierType] = useState<
    "vin_iso17" | "chassis_jdm" | "chassis_non_standard"
  >((vehicleSummary?.identifierType as "vin_iso17" | "chassis_jdm" | "chassis_non_standard") ?? "vin_iso17");
  const [identifierValue, setIdentifierValue] = useState("");
  const [plateValue, setPlateValue] = useState("");
  const [plateCountryCode, setPlateCountryCode] = useState<"BR" | "PY">(saleCountryCode);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState<IdentityResolutionMismatch | null>(initialMismatch);

  const isValidated =
    Boolean(vehicleSummary?.hasIdentifier) &&
    identityResolutionStatus !== "mismatch_detected" &&
    vehicleSummary?.status === "registered";

  async function callResolve(options?: {
    confirmMismatch?: boolean;
    applyCanonicalAttributes?: boolean;
  }) {
    if (!identifierValue.trim()) {
      setErrorMsg(isEs ? "Ingresa el VIN o chasis del vehículo." : "Informe o VIN ou chassi do veículo.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch(
        `/api/autostudio/drafts/${encodeURIComponent(draftId)}/resolve-identity`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            identifierType,
            identifierValue: identifierValue.trim(),
            plateValue: plateValue.trim() || null,
            plateCountryCode,
            confirmMismatch: Boolean(options?.confirmMismatch),
            applyCanonicalAttributes: Boolean(options?.applyCanonicalAttributes)
          })
        }
      );
      const body = (await res.json().catch(() => null)) as {
        resolutionStatus?: string;
        canonicalVehicleId?: string | null;
        maskedIdentifier?: string;
        maskedPlate?: string | null;
        mismatchedFields?: string[];
        draftSummary?: IdentityResolutionMismatch["draftSummary"] | null;
        canonicalSummary?: IdentityResolutionMismatch["canonicalSummary"] | null;
        message?: string;
        detail?: { message?: string } | string;
      } | null;

      if (!res.ok || !body?.resolutionStatus) {
        const msg =
          typeof body?.detail === "string"
            ? body.detail
            : body?.detail?.message ??
              (isEs
                ? "No se pudo validar el VIN/Chasis."
                : "Não foi possível validar o VIN/Chassi.");
        setErrorMsg(msg);
        return;
      }

      if (
        body.resolutionStatus === "mismatch_detected" &&
        body.draftSummary &&
        body.canonicalSummary
      ) {
        setMismatch({
          mismatchedFields: body.mismatchedFields ?? [],
          draftSummary: body.draftSummary,
          canonicalSummary: body.canonicalSummary
        });
        return;
      }

      const appliedCanonical =
        options?.applyCanonicalAttributes && mismatch ? mismatch.canonicalSummary : undefined;
      setMismatch(null);
      setSuccessMsg(body.message ?? "VIN/Chassi validado.");
      await onResolved({
        resolutionStatus: body.resolutionStatus,
        canonicalVehicleId: body.canonicalVehicleId ?? null,
        maskedIdentifier: body.maskedIdentifier ?? vehicleSummary?.maskedIdentifier ?? "",
        maskedPlate: body.maskedPlate ?? null,
        message: body.message ?? "VIN/Chassi validado.",
        applyCanonicalAttributes: appliedCanonical
      });
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void callResolve();
  }

  return (
    <Card data-testid="sell-step4-card">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ScanSearch className="h-5 w-5 text-[#FF8426]" aria-hidden="true" />
              {isEs ? "4. Identificación del vehículo" : "4. Identificação do veículo"}
            </CardTitle>
            <CardDescription className="mt-1">
              {isEs
                ? "El VIN/chasis es obligatorio solo antes de publicar. La placa es opcional y recomendada."
                : "O VIN/chassi é obrigatório apenas antes de publicar. A placa é opcional e recomendada."}
            </CardDescription>
          </div>
          {isValidated ? (
            <Badge variant="ok" data-testid="sell-vin-validated-badge">
              <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
              {vehicleSummary?.maskedIdentifier}
            </Badge>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="flex items-start gap-2.5 rounded-lg border border-[#363B42] bg-[#141619]/70 p-3 text-xs text-[#A7ADB7]">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#FF8426]" aria-hidden="true" />
          <p>
            {isEs
              ? "Protección activa: el identificador completo nunca se expone públicamente. Almacenamos solo una firma criptográfica (HMAC) y una máscara parcial para vincular el historial."
              : "Proteção ativa: o identificador completo nunca é exibido ao público. Armazenamos apenas assinatura criptográfica (HMAC) e máscara parcial para vincular o histórico do veículo."}
          </p>
        </div>

        {isValidated ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-500/40 bg-emerald-950/25 p-3 text-xs text-emerald-100">
            <div className="space-y-0.5">
              <p className="flex items-center gap-1.5 font-semibold text-emerald-200">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {isEs ? "Identidad vinculada" : "Identidade vinculada"}:{" "}
                <span className="font-mono">{vehicleSummary?.maskedIdentifier}</span>
              </p>
              {vehicleSummary?.maskedPlate ? (
                <p className="text-emerald-100/80">
                  {isEs ? "Placa protegida" : "Placa protegida"}:{" "}
                  <span className="font-mono">{vehicleSummary.maskedPlate}</span>
                </p>
              ) : null}
            </div>
            {identityResolutionStatus === "mismatch_flagged" ? (
              <Badge variant="warning">
                {isEs ? "Revisión interna registrada" : "Revisão interna registrada"}
              </Badge>
            ) : null}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Select
              label={isEs ? "Tipo de identificador" : "Tipo de identificador"}
              value={identifierType}
              onChange={(e) =>
                setIdentifierType(
                  e.target.value as "vin_iso17" | "chassis_jdm" | "chassis_non_standard"
                )
              }
              data-testid="sell-step4-id-type-select"
              options={[
                { value: "vin_iso17", label: "VIN ISO-17 (17 chars)" },
                { value: "chassis_jdm", label: "Chassi JDM (ex.: NZE161-7012345)" },
                { value: "chassis_non_standard", label: "Chassi não padronizado" }
              ]}
            />
            <div className="sm:col-span-2">
              <Input
                label={isEs ? "Número de VIN / Chasis *" : "Número do VIN / Chassi *"}
                required
                placeholder="9BRBLWHE0N0123456"
                value={identifierValue}
                onChange={(e) => {
                  setIdentifierValue(e.target.value);
                  setMismatch(null);
                }}
                data-testid="sell-step4-id-value-input"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Select
              label={isEs ? "País de la placa (opcional)" : "País da placa (opcional)"}
              value={plateCountryCode}
              onChange={(e) => setPlateCountryCode(e.target.value === "PY" ? "PY" : "BR")}
              options={[
                { value: "BR", label: "Brasil (BR)" },
                { value: "PY", label: "Paraguay (PY)" }
              ]}
            />
            <div className="sm:col-span-2">
              <Input
                label={
                  isEs
                    ? "Placa (opcional, recomendada)"
                    : "Placa (opcional, recomendada)"
                }
                placeholder={plateCountryCode === "PY" ? "AAAA123" : "ABC1D23"}
                value={plateValue}
                onChange={(e) => setPlateValue(e.target.value)}
                data-testid="sell-step4-plate-input"
              />
              <p className="mt-1 text-[11px] text-[#939BA3]">
                {isEs
                  ? "También se almacena enmascarada y con firma HMAC. No bloquea la publicación."
                  : "Também salva com máscara e HMAC. Não bloqueia a publicação."}
              </p>
            </div>
          </div>

          {errorMsg ? (
            <p
              role="alert"
              data-testid="sell-step4-error"
              className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
            >
              {errorMsg}
            </p>
          ) : null}

          {successMsg ? (
            <p
              role="status"
              data-testid="sell-step4-success"
              className="rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200"
            >
              {successMsg}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              variant="secondary"
              loading={busy}
              data-testid="sell-step4-resolve-btn"
            >
              {isEs ? "Validar y vincular vehículo" : "Validar e vincular veículo"}
            </Button>
          </div>
        </form>

        {/* Comparação amigável em caso de divergência (Decisão A4 — zero PII alheia) */}
        {mismatch ? (
          <div
            data-testid="sell-step4-mismatch-card"
            className="space-y-4 rounded-xl border border-amber-500/50 bg-amber-950/25 p-4 text-xs"
          >
            <div className="space-y-1">
              <p className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                {isEs
                  ? "Este VIN/Chasis ya existe con datos técnicos distintos"
                  : "Este VIN/Chassi já possui registro com dados técnicos diferentes"}
              </p>
              <p className="text-amber-100/80">
                {isEs
                  ? "Compara los campos divergentes. Nunca exponemos datos personales de otros anunciantes."
                  : "Compare os campos divergentes. Não exibimos nenhum dado pessoal de outros anunciantes."}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-[#363B42] bg-[#181B20] p-3 space-y-1.5">
                <p className="font-semibold text-[#F3F4F6]">
                  {isEs ? "Datos de tu anuncio" : "Dados informados neste anúncio"}
                </p>
                <p className="text-[#A7ADB7]">
                  {(isEs ? FIELD_LABELS_ES : FIELD_LABELS_PT).configuration}:{" "}
                  <strong className="text-[#F3F4F6]">
                    {mismatch.draftSummary.configurationSummary ?? "Não listado"}
                  </strong>
                </p>
                <p className="text-[#A7ADB7]">
                  {(isEs ? FIELD_LABELS_ES : FIELD_LABELS_PT).manufactureYear}:{" "}
                  <strong className="text-[#F3F4F6]">
                    {mismatch.draftSummary.manufactureYear ?? "—"}
                  </strong>
                </p>
                <p className="text-[#A7ADB7]">
                  {(isEs ? FIELD_LABELS_ES : FIELD_LABELS_PT).modelYear}:{" "}
                  <strong className="text-[#F3F4F6]">
                    {mismatch.draftSummary.modelYear ?? "—"}
                  </strong>
                </p>
              </div>
              <div className="rounded-lg border border-[#363B42] bg-[#181B20] p-3 space-y-1.5">
                <p className="font-semibold text-[#FF8426]">
                  {isEs ? "Identidad registrada del chasis" : "Identidade já registrada no chassi"}
                </p>
                <p className="text-[#A7ADB7]">
                  {(isEs ? FIELD_LABELS_ES : FIELD_LABELS_PT).configuration}:{" "}
                  <strong className="text-[#F3F4F6]">
                    {mismatch.canonicalSummary.configurationSummary ?? "Não listado"}
                  </strong>
                </p>
                <p className="text-[#A7ADB7]">
                  {(isEs ? FIELD_LABELS_ES : FIELD_LABELS_PT).manufactureYear}:{" "}
                  <strong className="text-[#F3F4F6]">
                    {mismatch.canonicalSummary.manufactureYear ?? "—"}
                  </strong>
                </p>
                <p className="text-[#A7ADB7]">
                  {(isEs ? FIELD_LABELS_ES : FIELD_LABELS_PT).modelYear}:{" "}
                  <strong className="text-[#F3F4F6]">
                    {mismatch.canonicalSummary.modelYear ?? "—"}
                  </strong>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="primary"
                loading={busy}
                onClick={() => void callResolve({ applyCanonicalAttributes: true })}
                data-testid="sell-step4-use-canonical-btn"
              >
                {isEs
                  ? "Usar datos del catálogo del chasis"
                  : "Usar dados do catálogo do chassi"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={busy}
                onClick={() => void callResolve({ confirmMismatch: true })}
                data-testid="sell-step4-keep-mine-btn"
              >
                {isEs
                  ? "Mantener mis datos y enviar a verificación"
                  : "Manter meus dados e enviar para verificação"}
              </Button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#363B42] pt-4">
          <Button type="button" variant="outline" onClick={onBack}>
            {isEs ? "← Volver" : "← Voltar"}
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={!isValidated}
            onClick={onContinue}
            data-testid="sell-step4-continue-btn"
          >
            {isEs ? "Continuar a revisión →" : "Continuar para revisão →"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
