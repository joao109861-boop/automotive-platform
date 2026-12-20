"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { Building2, Clock, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { REGIONS_BY_COUNTRY } from "@/lib/regions";
import type { OrgHierarchyOverviewPayload } from "@/components/organization/organization-console";

const WEEKDAYS: Array<[string, string]> = [
  ["mon", "Segunda"],
  ["tue", "Terça"],
  ["wed", "Quarta"],
  ["thu", "Quinta"],
  ["fri", "Sexta"],
  ["sat", "Sábado"],
  ["sun", "Domingo"]
];

function resolveMediaUrl(raw?: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith("/api/v1/public/organizations/")) {
    return raw.replace("/api/v1/public/organizations/", "/api/public/organizations/");
  }
  return raw;
}

export function OrgProfileEditor({
  organization,
  onSaved
}: {
  organization: OrgHierarchyOverviewPayload["organization"];
  onSaved: () => Promise<void>;
}) {
  const countryCode: "BR" | "PY" = organization.countryCode === "PY" ? "PY" : "BR";
  const [name, setName] = useState(organization.name);
  const [legalName, setLegalName] = useState(organization.legalName ?? "");
  const [taxId, setTaxId] = useState(organization.taxId ?? "");
  const [responsibleName, setResponsibleName] = useState(organization.responsibleName ?? "");
  const [stateCode, setStateCode] = useState(organization.stateCode ?? "");
  const [city, setCity] = useState(organization.city ?? "");
  const [commercialAddress, setCommercialAddress] = useState(organization.commercialAddress ?? "");
  const [commercialWhatsapp, setCommercialWhatsapp] = useState(
    organization.commercialWhatsapp ?? ""
  );
  const [commercialPhone, setCommercialPhone] = useState(organization.commercialPhone ?? "");
  const [commercialEmail, setCommercialEmail] = useState(organization.commercialEmail ?? "");
  const [tradeDescription, setTradeDescription] = useState(organization.tradeDescription ?? "");
  const [hoursState, setHoursState] = useState<
    Record<string, { enabled: boolean; start: string; end: string }>
  >(() => {
    const init: Record<string, { enabled: boolean; start: string; end: string }> = {};
    for (const [key] of WEEKDAYS) {
      const slot = organization.openingHours?.[key]?.[0];
      init[key] = {
        enabled: Boolean(slot),
        start: slot?.[0] ?? "08:00",
        end: slot?.[1] ?? "18:00"
      };
    }
    return init;
  });

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"logo" | "banner" | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const logoPreview = resolveMediaUrl(organization.logoUrl);
  const bannerPreview = resolveMediaUrl(organization.bannerUrl);

  async function handleSave(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const openingHours: Record<string, string[][]> = {};
      for (const [key] of WEEKDAYS) {
        const entry = hoursState[key];
        if (entry?.enabled && entry.start && entry.end) {
          openingHours[key] = [[entry.start, entry.end]];
        }
      }
      const res = await fetch(
        `/api/identity/organizations/${encodeURIComponent(organization.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            legalName: legalName.trim() || null,
            taxId: taxId.trim() || null,
            responsibleName: responsibleName.trim() || null,
            stateCode: stateCode || null,
            city: city.trim() || null,
            commercialAddress: commercialAddress.trim() || null,
            commercialWhatsapp: commercialWhatsapp.trim() || null,
            commercialPhone: commercialPhone.trim() || null,
            commercialEmail: commercialEmail.trim() || null,
            tradeDescription: tradeDescription.trim() || null,
            openingHours
          })
        }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(data?.detail?.message ?? "Não foi possível salvar os dados da loja.");
        return;
      }
      setFeedback("Dados da loja salvos com sucesso.");
      await onSaved();
    } finally {
      setSaving(false);
    }
  }

  async function handleUpload(kind: "logo" | "banner", event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(kind);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(
        `/api/identity/organizations/${encodeURIComponent(organization.id)}/media/${kind}`,
        { method: "POST", body: formData }
      );
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMsg(data?.detail?.message ?? `Falha ao enviar ${kind}.`);
        return;
      }
      setFeedback(kind === "logo" ? "Logotipo atualizado." : "Banner atualizado.");
      await onSaved();
    } finally {
      setUploading(null);
      event.target.value = "";
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
            Identidade Visual da Loja (Logotipo e Banner)
          </CardTitle>
          <CardDescription>
            Imagens armazenadas via abstração de mídia (<code>media_blobs</code> / pronto para R2).
            Use PNG, JPEG ou WebP até 5 MB.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
          <div className="space-y-2 rounded-lg border border-[#363B42] bg-[#121416] p-3">
            <p className="font-semibold text-[#F4F5F7]">Logotipo</p>
            {logoPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={logoPreview}
                alt="Logotipo atual"
                className="h-20 w-20 rounded-lg border border-[#363B42] object-cover"
              />
            ) : (
              <p className="text-[#969DA6]">Nenhum logotipo enviado.</p>
            )}
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#363B42] bg-[#282C31] px-3 py-1.5 font-semibold text-[#F4F5F7] hover:border-[#FF9140]">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              {uploading === "logo" ? "Enviando..." : "Enviar logotipo"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={uploading !== null}
                onChange={(e) => void handleUpload("logo", e)}
              />
            </label>
          </div>

          <div className="space-y-2 rounded-lg border border-[#363B42] bg-[#121416] p-3">
            <p className="font-semibold text-[#F4F5F7]">Banner</p>
            {bannerPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={bannerPreview}
                alt="Banner atual"
                className="h-20 w-full rounded-lg border border-[#363B42] object-cover"
              />
            ) : (
              <p className="text-[#969DA6]">Nenhum banner enviado.</p>
            )}
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#363B42] bg-[#282C31] px-3 py-1.5 font-semibold text-[#F4F5F7] hover:border-[#FF9140]">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              {uploading === "banner" ? "Enviando..." : "Enviar banner"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={uploading !== null}
                onChange={(e) => void handleUpload("banner", e)}
              />
            </label>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
            Dados Cadastrais da Loja
          </CardTitle>
          <CardDescription>
            Identificação fiscal declarada (não exibida publicamente). Status interno:{" "}
            <strong>
              {organization.verificationStatus === "verified"
                ? "Cadastro revisado"
                : organization.verificationStatus === "pending_review"
                  ? "Em revisão cadastral"
                  : "Cadastro não revisado"}
            </strong>{" "}
            (não é selo de empresa verificada).
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Nome comercial"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                data-testid="org-profile-name-input"
              />
              <Input
                label="Razão social"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
              />
              <Input
                label="Identificação fiscal (CNPJ / RUC declarado)"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
              />
              <Input
                label="Nome do responsável"
                value={responsibleName}
                onChange={(e) => setResponsibleName(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Select
                label={countryCode === "BR" ? "Estado" : "Departamento"}
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value)}
                options={[
                  { value: "", label: "Selecione" },
                  ...REGIONS_BY_COUNTRY[countryCode]
                ]}
              />
              <Input label="Cidade" value={city} onChange={(e) => setCity(e.target.value)} />
              <Input
                label="Endereço comercial"
                value={commercialAddress}
                onChange={(e) => setCommercialAddress(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Input
                label="WhatsApp comercial"
                placeholder="+55 41 99999-9999"
                value={commercialWhatsapp}
                onChange={(e) => setCommercialWhatsapp(e.target.value)}
              />
              <Input
                label="Telefone comercial"
                placeholder="+55 41 3333-3333"
                value={commercialPhone}
                onChange={(e) => setCommercialPhone(e.target.value)}
              />
              <Input
                label="E-mail comercial"
                type="email"
                placeholder="contato@sualoja.com"
                value={commercialEmail}
                onChange={(e) => setCommercialEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#D1D5DB]">
                Descrição comercial da loja
              </label>
              <textarea
                rows={3}
                value={tradeDescription}
                onChange={(e) => setTradeDescription(e.target.value)}
                placeholder="Apresente sua loja, diferenciais, formas de atendimento e garantias..."
                className="w-full rounded-lg border border-[#363B42] bg-[#1C1F23] px-3 py-2 text-xs text-[#F4F5F7] focus:border-[#FF6B00] focus:outline-none"
              />
            </div>

            <div className="space-y-2 rounded-lg border border-[#363B42] bg-[#121416] p-3">
              <p className="flex items-center gap-1.5 font-semibold text-[#F4F5F7]">
                <Clock className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                Horário de funcionamento da loja
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {WEEKDAYS.map(([key, label]) => {
                  const slot = hoursState[key] ?? {
                    enabled: false,
                    start: "08:00",
                    end: "18:00"
                  };
                  return (
                    <div
                      key={key}
                      className="flex items-center gap-2 rounded border border-[#363B42] bg-[#1C1F23] px-2.5 py-1.5"
                    >
                      <input
                        type="checkbox"
                        checked={slot.enabled}
                        onChange={(e) =>
                          setHoursState((prev) => ({
                            ...prev,
                            [key]: { ...slot, enabled: e.target.checked }
                          }))
                        }
                      />
                      <span className="w-14 font-medium text-[#F4F5F7]">{label}</span>
                      <input
                        type="time"
                        disabled={!slot.enabled}
                        value={slot.start}
                        onChange={(e) =>
                          setHoursState((prev) => ({
                            ...prev,
                            [key]: { ...slot, start: e.target.value }
                          }))
                        }
                        className="rounded border border-[#363B42] bg-[#121416] px-1 py-0.5 text-[11px] text-[#F4F5F7] disabled:opacity-40"
                      />
                      <span className="text-[#969DA6]">–</span>
                      <input
                        type="time"
                        disabled={!slot.enabled}
                        value={slot.end}
                        onChange={(e) =>
                          setHoursState((prev) => ({
                            ...prev,
                            [key]: { ...slot, end: e.target.value }
                          }))
                        }
                        className="rounded border border-[#363B42] bg-[#121416] px-1 py-0.5 text-[11px] text-[#F4F5F7] disabled:opacity-40"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {feedback ? <p className="text-emerald-400">{feedback}</p> : null}
            {errorMsg ? <p className="text-rose-400">{errorMsg}</p> : null}

            <Button type="submit" variant="primary" size="sm" loading={saving} data-testid="org-profile-save-btn">
              Salvar dados da loja
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
