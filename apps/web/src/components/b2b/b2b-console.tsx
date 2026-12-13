"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { Building2, Lock, PlusCircle, ShieldAlert, ShieldCheck } from "lucide-react";
import type { CurrencyCode, SupportedLocale } from "@automotive-platform/types";
import { formatMinorCurrency, parseMajorToMinorCurrency } from "@/lib/format";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface B2bOfferItem {
  id: string;
  organizationId: string | null;
  organizationName: string | null;
  branchId: string | null;
  ownerUserId: string;
  vehicleId: string;
  vehicleLabel: string;
  listingId: string | null;
  visibility: "internal" | "network_verified";
  b2bPriceMinor: number;
  currencyCode: CurrencyCode;
  conditionNotes: string | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

interface Props {
  initialAuthorized: boolean;
  initialBlockCode: string | null;
  initialOffers: B2bOfferItem[];
  vehicles: PhysicalVehicleItem[];
}

function resolveLocaleTag(locale: string): SupportedLocale {
  return locale === "es-PY" ? "es-PY" : "pt-BR";
}

export function B2bConsole({
  initialAuthorized,
  initialBlockCode,
  initialOffers,
  vehicles
}: Props) {
  const locale = resolveLocaleTag(useLocale());
  const t = useTranslations("marco4");
  const [authorized] = useState(initialAuthorized);
  const [offers, setOffers] = useState<B2bOfferItem[]>(initialOffers);
  const [vehicleId, setVehicleId] = useState<string>(vehicles[0]?.id ?? "");
  const [visibility, setVisibility] = useState<"network_verified" | "internal">(
    "network_verified"
  );
  const [priceMajor, setPriceMajor] = useState<string>("82000");
  const [currencyCode, setCurrencyCode] = useState<CurrencyCode>("BRL");
  const [conditionNotes, setConditionNotes] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  async function refreshOffers() {
    const res = await fetch("/api/b2b/offers", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as B2bOfferItem[];
      setOffers(data);
    }
  }

  async function handleCreateOffer(event: FormEvent) {
    event.preventDefault();
    if (!vehicleId) {
      setErrorMsg("Cadastre ou selecione um veículo físico antes de publicar no B2B.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const b2bPriceMinor = parseMajorToMinorCurrency(priceMajor, currencyCode);
      const res = await fetch("/api/b2b/offers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicleId,
          visibility,
          b2bPriceMinor,
          currencyCode,
          conditionNotes: conditionNotes.trim() || null
        })
      });
      const json = (await res.json().catch(() => null)) as {
        message?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMsg(json?.detail?.message ?? json?.message ?? "Falha ao criar oferta B2B.");
        return;
      }
      setConditionNotes("");
      setFeedback("Oferta B2B publicada com proteção de preço para profissionais verificados.");
      await refreshOffers();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#363B42] pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#FF9140]">
            <Lock className="h-4 w-4" aria-hidden="true" />
            Rede B2B Protegida · Sem Validação Empresarial
          </div>
          <h1 className="mt-1 text-2xl font-bold text-[#F4F5F7]">{t("b2bTitle")}</h1>
          <p className="mt-1 max-w-3xl text-sm text-[#969DA6]">{t("b2bSubtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/app/radar"
            className="inline-flex h-9 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
          >
            Radar IA
          </Link>
          <Link
            href="/app/intelligence"
            className="inline-flex h-9 items-center rounded-lg border border-[#363B42] bg-[#282C31] px-3 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
          >
            Inteligência & IPD
          </Link>
          <Link
            href="/app"
            className="inline-flex h-9 items-center rounded-lg border border-[#363B42] px-3 text-xs text-[#969DA6] hover:text-[#F4F5F7]"
          >
            ← Central da Conta
          </Link>
        </div>
      </div>

      {!authorized ? (
        <Card className="border-[#7F3A1D] bg-[#241A15]" data-testid="b2b-gate-blocked">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-[#F4F5F7]">
              <ShieldAlert className="h-5 w-5 text-[#FF9140]" aria-hidden="true" />
              Acesso Restrito a Profissionais com Identidade Verificada
            </CardTitle>
            <CardDescription className="text-sm text-[#969DA6]">
              Código de bloqueio: <code>{initialBlockCode ?? "b2b_verified_pro_required"}</code>.
              É necessário possuir perfil <strong>dealer</strong> ou{" "}
              <strong>independent_pro</strong> ativo e selo pessoal{" "}
              <strong>identity_verified</strong> (nenhum documento empresarial é exigido).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link
              href="/app"
              className="inline-flex h-9 items-center rounded-lg bg-[#FF9140] px-4 text-xs font-bold text-[#14171A] hover:bg-[#FFA45C]"
            >
              Verificar Identidade & Perfil na Central
            </Link>
          </CardContent>
        </Card>
      ) : (
        <>
          {feedback ? (
            <div
              className="rounded-lg border border-[#2D7A4D] bg-[#16231C] px-4 py-3 text-sm text-[#A7F3D0]"
              data-testid="b2b-feedback"
            >
              {feedback}
            </div>
          ) : null}
          {errorMsg ? (
            <div
              className="rounded-lg border border-[#8E2A2A] bg-[#291717] px-4 py-3 text-sm text-[#FCA5A5]"
              data-testid="b2b-error"
            >
              {errorMsg}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <Card className="border-[#363B42] bg-[#1C1F23] lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-[#F4F5F7]">
                  <PlusCircle className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                  Publicar Oferta B2B / Repasse
                </CardTitle>
                <CardDescription className="text-xs text-[#969DA6]">
                  Preços B2B (`b2bPriceMinor`) ficam isolados do catálogo público B2C.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={handleCreateOffer}
                  className="space-y-4"
                  data-testid="b2b-create-offer-form"
                >
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#969DA6]">
                      Veículo Físico do Estoque
                    </label>
                    <Select
                      value={vehicleId}
                      onChange={(e) => setVehicleId(e.target.value)}
                      options={
                        vehicles.length > 0
                          ? vehicles.map((v) => ({
                              value: v.id,
                              label: `${v.modelYear} · ${v.saleCountryCode} (#${v.id.slice(0, 8)})`
                            }))
                          : [{ value: "", label: "Nenhum veículo físico encontrado" }]
                      }
                      data-testid="b2b-vehicle-select"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#969DA6]">
                        Visibilidade
                      </label>
                      <Select
                        value={visibility}
                        onChange={(e) =>
                          setVisibility(e.target.value as "network_verified" | "internal")
                        }
                        options={[
                          { value: "network_verified", label: "Rede Verificada PRO" },
                          { value: "internal", label: "Interna (Mesma Organização)" }
                        ]}
                        data-testid="b2b-visibility-select"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-[#969DA6]">Moeda</label>
                      <Select
                        value={currencyCode}
                        onChange={(e) => setCurrencyCode(e.target.value as CurrencyCode)}
                        options={[
                          { value: "BRL", label: "BRL (R$)" },
                          { value: "PYG", label: "PYG (₲)" },
                          { value: "USD", label: "USD ($)" }
                        ]}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#969DA6]">
                      Preço B2B Protegido (valor inteiro na moeda)
                    </label>
                    <Input
                      type="number"
                      min="1"
                      value={priceMajor}
                      onChange={(e) => setPriceMajor(e.target.value)}
                      data-testid="b2b-price-input"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#969DA6]">
                      Observações de Repasse
                    </label>
                    <Input
                      value={conditionNotes}
                      onChange={(e) => setConditionNotes(e.target.value)}
                      placeholder="Laudo aprovado, pneus novos, entrega imediata"
                      data-testid="b2b-notes-input"
                    />
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    disabled={busy || vehicles.length === 0}
                    className="w-full"
                    data-testid="b2b-submit-offer-btn"
                  >
                    Publicar na Rede B2B
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="border-[#363B42] bg-[#1C1F23] lg:col-span-7">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base text-[#F4F5F7]">
                  <Building2 className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                  Ofertas B2B Visíveis ({offers.length})
                </CardTitle>
                <CardDescription className="text-xs text-[#969DA6]">
                  Ofertas internas só aparecem para membros da mesma organização.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3" data-testid="b2b-offers-list">
                {offers.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[#363B42] p-6 text-center text-sm text-[#969DA6]">
                    Nenhuma oferta B2B disponível neste escopo no momento.
                  </div>
                ) : (
                  offers.map((offer) => (
                    <div
                      key={offer.id}
                      className="rounded-lg border border-[#363B42] bg-[#282C31] p-4"
                      data-testid={`b2b-offer-${offer.id}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-[#F4F5F7]">
                            {offer.vehicleLabel}
                          </div>
                          <div className="text-xs text-[#969DA6]">
                            {offer.organizationName ?? "Profissional Independente PRO"} ·{" "}
                            {offer.conditionNotes ?? "Sem observações"}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Badge variant="default">
                            {offer.visibility === "internal" ? "Interno Org" : "Rede Verificada"}
                          </Badge>
                          <ShieldCheck className="h-4 w-4 text-[#4ADE80]" aria-hidden="true" />
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-[#969DA6]">Preço B2B Protegido:</span>
                        <strong className="text-sm text-[#FF9140]">
                          {formatMinorCurrency(offer.b2bPriceMinor, offer.currencyCode, locale)}
                        </strong>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
