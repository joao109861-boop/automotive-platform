"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { AlertTriangle, CheckCircle2, Search, ShieldCheck, Wrench } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import { formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type {
  PartsCategoryItem,
  PartsRequestItem,
  PartsSearchResponse
} from "@/components/parts/types";

const CONDITION_LABELS: Record<string, string> = {
  new_genuine: "Genuína (Nova)",
  new_oem: "OEM (Nova)",
  new_aftermarket: "Aftermarket (Nova)"
};

const CONFIDENCE_VARIANTS: Record<string, { label: string; variant: "ok" | "warning" | "accent" }> = {
  confirmed_oem: { label: "Compatibilidade OEM confirmada", variant: "ok" },
  probable_verify_vin: { label: "Provável — confirmar chassi/aplicação", variant: "warning" },
  uncertain_needs_details: { label: "Incerta — exige dados do veículo", variant: "accent" }
};

export function PartsBuyerWorkspace({
  categories,
  initialRequests,
  vehicles
}: {
  categories: PartsCategoryItem[];
  initialRequests: PartsRequestItem[];
  vehicles: PhysicalVehicleItem[];
}) {
  const tParts = useTranslations("parts");
  const locale = useLocale() as SupportedLocale;

  const [requests, setRequests] = useState<PartsRequestItem[]>(initialRequests);
  const [searchMode, setSearchMode] = useState<"text" | "oem" | "voice" | "photo_sandbox">("oem");
  const [searchQuery, setSearchQuery] = useState("90915-YZZN1");
  const [searchConfigId, setSearchConfigId] = useState("");
  const [searchResult, setSearchResult] = useState<PartsSearchResponse | null>(null);

  const [reqCategory, setReqCategory] = useState(categories[0]?.code ?? "engine_filters");
  const [reqQuery, setReqQuery] = useState("Filtro de Óleo Motor 90915-YZZN1");
  const [reqOem, setReqOem] = useState("90915-YZZN1");
  const [reqVehicle, setReqVehicle] = useState("Toyota Corolla 2.0 2022");
  const [reqCountry, setReqCountry] = useState<"BR" | "PY">("BR");
  const [reqCity, setReqCity] = useState("Curitiba");
  const [reqPartType, setReqPartType] = useState<"any" | "new_genuine" | "new_oem" | "new_aftermarket">("any");
  const [reqAuthorized, setReqAuthorized] = useState(false);

  const [selectedQuotes, setSelectedQuotes] = useState<
    Record<string, { whatsappUrl: string; paymentNotice: string }>
  >({});

  const [busy, setBusy] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function refreshRequests() {
    const res = await fetch("/api/parts/requests?scope=mine", { cache: "no-store" });
    if (res.ok) {
      setRequests((await res.json()) as PartsRequestItem[]);
    }
  }

  async function handleSearch(event: FormEvent) {
    event.preventDefault();
    if (searchQuery.trim().length < 2) {
      setErrorMsg("Informe ao menos 2 caracteres para pesquisar.");
      return;
    }
    setBusy("search");
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/parts/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: searchQuery.trim(),
          inputMode: searchMode,
          configurationId: searchConfigId || null
        })
      });
      const data = (await res.json().catch(() => null)) as PartsSearchResponse & {
        detail?: { message?: string };
      } | null;
      if (!res.ok || !data) {
        setErrorMsg(data?.detail?.message ?? "Falha ao executar busca de peças.");
        return;
      }
      setSearchResult(data);
      if (data.extractedOemCode) {
        setReqOem(data.extractedOemCode);
      }
      if (data.inferredCategory) {
        setReqCategory(data.inferredCategory);
      }
      setReqQuery(data.query);
    } finally {
      setBusy(null);
    }
  }

  async function handleCreateRequest(event: FormEvent) {
    event.preventDefault();
    if (!reqAuthorized) {
      setErrorMsg("Marque a autorização explícita antes de distribuir leads aos fornecedores.");
      return;
    }
    setBusy("create-request");
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/parts/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          categoryCode: reqCategory,
          partQuery: reqQuery.trim(),
          oemCode: reqOem.trim() || null,
          vehicleSummary: reqVehicle.trim(),
          countryCode: reqCountry,
          city: reqCity.trim(),
          preferredPartType: reqPartType,
          authorizedDistribution: true,
          idempotencyKey: `parts-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        })
      });
      const data = (await res.json().catch(() => null)) as PartsRequestItem & {
        detail?: { message?: string };
      } | null;
      if (!res.ok || !data?.id) {
        setErrorMsg(data?.detail?.message ?? "Falha ao enviar solicitação autorizada.");
        return;
      }
      await refreshRequests();
      setStatusMsg(
        `Solicitação enviada uma única vez a ${data.deliveredLeadCount} fornecedor(es) regional(is) compatível(is).`
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleSelectQuote(quoteId: string) {
    setBusy(`select-${quoteId}`);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/parts/quotes/${encodeURIComponent(quoteId)}/select`, {
        method: "POST"
      });
      const data = (await res.json().catch(() => null)) as {
        quoteId?: string;
        whatsappUrl?: string;
        paymentNotice?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !data?.whatsappUrl) {
        setErrorMsg(data?.detail?.message ?? "Falha ao selecionar cotação.");
        return;
      }
      setSelectedQuotes((prev) => ({
        ...prev,
        [quoteId]: {
          whatsappUrl: data.whatsappUrl!,
          paymentNotice: data.paymentNotice ?? tParts("noStockReviewNotice")
        }
      }));
      await refreshRequests();
      setStatusMsg("Cotação selecionada. Link rastreado do WhatsApp liberado com pagamento direto.");
    } finally {
      setBusy(null);
    }
  }

  const categoryOptions = categories.map((c) => ({
    value: c.code,
    label: locale === "es-PY" ? c.nameEs : c.namePt
  }));

  const vehicleConfigOptions = [
    { value: "", label: "Sem configuração específica (informar no texto)" },
    ...vehicles
      .filter((v) => v.configurationId)
      .map((v) => ({
        value: v.configurationId!,
        label: `${v.modelYear} · ${v.maskedIdentifier}`
      }))
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-2">
            <Badge variant="accent">{tParts("badge")}</Badge>
            <h1 className="text-2xl font-semibold text-[#F4F5F7]">{tParts("title")}</h1>
            <p className="text-sm text-[#C7CCD1]">{tParts("subtitle")}</p>
            <p className="text-xs text-[#22C55E]">{tParts("noLeadNotice")}</p>
            <p className="text-xs text-[#969DA6]">{tParts("noStockReviewNotice")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/app/parts/supplier"
              data-testid="parts-to-supplier-link"
              className="rounded-lg bg-[#FF6B00] px-4 py-2 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
            >
              Portal do Fornecedor
            </Link>
            <Link
              href="/app/intelligence"
              className="rounded-lg border border-[#363B42] bg-[#282C31] px-4 py-2 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              AutoTrade Intelligence
            </Link>
            <Link
              href="/app/garage"
              className="rounded-lg border border-[#363B42] bg-[#282C31] px-4 py-2 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Minha Garagem
            </Link>
          </div>
        </div>
        {statusMsg ? (
          <p role="status" className="mt-3 text-xs text-[#22C55E]">
            {statusMsg}
          </p>
        ) : null}
        {errorMsg ? (
          <p role="alert" className="mt-3 text-xs text-[#EF4444]">
            {errorMsg}
          </p>
        ) : null}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Search className="h-4 w-4 text-[#FF9140]" />
              1. Busca de Peças & Compatibilidade (0 Leads)
            </CardTitle>
            <CardDescription>
              Pesquise por código OEM, texto livre, voz ou foto (sandbox gratuito). Nenhum lead é gerado nesta etapa.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleSearch} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="Modo de entrada"
                  data-testid="search-mode-select"
                  value={searchMode}
                  onChange={(e) =>
                    setSearchMode(e.target.value as "text" | "oem" | "voice" | "photo_sandbox")
                  }
                  options={[
                    { value: "oem", label: "Código OEM / Referência" },
                    { value: "text", label: "Texto livre" },
                    { value: "voice", label: "Voz transcrita (sandbox)" },
                    { value: "photo_sandbox", label: "Foto da peça (sandbox gratuito)" }
                  ]}
                />
                <Select
                  label="Configuração do veículo (opcional)"
                  data-testid="search-config-select"
                  value={searchConfigId}
                  onChange={(e) => setSearchConfigId(e.target.value)}
                  options={vehicleConfigOptions}
                />
              </div>
              <Input
                label="Código OEM, referência ou descrição da peça"
                data-testid="search-query-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ex: 90915-YZZN1 ou pastilha dianteira Corolla"
              />
              <Button
                type="submit"
                data-testid="search-submit-btn"
                disabled={busy === "search"}
              >
                {busy === "search" ? "Pesquisando..." : "Buscar sem gerar lead"}
              </Button>
            </form>

            {searchResult ? (
              <div className="space-y-3 rounded-lg border border-[#363B42] bg-[#16191D] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="ok" data-testid="search-lead-badge">
                    {searchResult.leadGenerated ? "Lead gerado" : "0 leads gerados na busca"}
                  </Badge>
                  {searchResult.paidCallBlocked ? (
                    <Badge variant="synthetic" data-testid="search-paid-badge">
                      IA paga bloqueada (sandbox)
                    </Badge>
                  ) : null}
                  {searchResult.extractedOemCode ? (
                    <Badge variant="accent">OEM: {searchResult.extractedOemCode}</Badge>
                  ) : null}
                </div>
                <p className="text-xs text-[#22C55E]">{searchResult.noLeadNotice}</p>
                {searchResult.compatibilityWarning ? (
                  <p className="flex items-start gap-2 rounded border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-2.5 text-xs text-[#F59E0B]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{searchResult.compatibilityWarning}</span>
                  </p>
                ) : null}
                {searchResult.clarifyingQuestions.length > 0 ? (
                  <ul className="list-disc space-y-1 pl-4 text-xs text-[#C7CCD1]">
                    {searchResult.clarifyingQuestions.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                ) : null}
                <div className="space-y-2">
                  {searchResult.results.length === 0 ? (
                    <p className="text-xs text-[#969DA6]">
                      Nenhuma referência exata no catálogo opcional — você ainda pode solicitar cotação direta aos fornecedores regionais ao lado.
                    </p>
                  ) : (
                    searchResult.results.map((item, idx) => {
                      const conf = CONFIDENCE_VARIANTS[item.compatibilityConfidence] ?? {
                        label: item.compatibilityConfidence,
                        variant: "warning" as const
                      };
                      return (
                        <div
                          key={`${item.partCatalogId ?? "cat"}-${item.supplierProductId ?? idx}`}
                          data-testid="search-result-card"
                          className="rounded-lg border border-[#363B42] bg-[#21252B] p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-semibold text-[#F4F5F7]">{item.title}</p>
                            <Badge variant={conf.variant}>{conf.label}</Badge>
                          </div>
                          <p className="mt-1 text-[#C7CCD1]">
                            Marca: {item.manufacturerBrand} · OEM: {item.oemCode ?? "Não informado"} · Fornecedor: {item.supplierName ?? "Referência de catálogo"}
                          </p>
                          {item.equivalentCodes.length > 0 ? (
                            <p className="mt-1 text-[#969DA6]">
                              Equivalentes: {item.equivalentCodes.join(", ")}
                            </p>
                          ) : null}
                          {item.referencePriceMinMinor ? (
                            <p className="mt-1 font-medium text-[#FF9140]">
                              Faixa referencial:{" "}
                              {formatMinorCurrency(item.referencePriceMinMinor, item.currencyCode, locale)}
                              {item.referencePriceMaxMinor &&
                              item.referencePriceMaxMinor !== item.referencePriceMinMinor
                                ? ` – ${formatMinorCurrency(item.referencePriceMaxMinor, item.currencyCode, locale)}`
                                : ""}
                            </p>
                          ) : null}
                          <p className="mt-1 text-[#969DA6]">{item.compatibilityNotes}</p>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-4 w-4 text-[#FF9140]" />
              2. Solicitação Autorizada de Cotação Regional
            </CardTitle>
            <CardDescription>
              Quando autorizado por você, a solicitação é distribuída uma única vez para todos os fornecedores compatíveis da cidade (com ou sem catálogo).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateRequest} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="Categoria da peça"
                  data-testid="parts-req-category-select"
                  value={reqCategory}
                  onChange={(e) => setReqCategory(e.target.value)}
                  options={categoryOptions}
                />
                <Select
                  label="Condição preferida"
                  data-testid="parts-req-type-select"
                  value={reqPartType}
                  onChange={(e) =>
                    setReqPartType(
                      e.target.value as "any" | "new_genuine" | "new_oem" | "new_aftermarket"
                    )
                  }
                  options={[
                    { value: "any", label: "Qualquer peça nova" },
                    { value: "new_genuine", label: "Somente genuína" },
                    { value: "new_oem", label: "OEM" },
                    { value: "new_aftermarket", label: "Aftermarket" }
                  ]}
                />
              </div>
              <Input
                label="Peça solicitada"
                data-testid="parts-req-query-input"
                value={reqQuery}
                onChange={(e) => setReqQuery(e.target.value)}
                required
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Código OEM (opcional)"
                  data-testid="parts-req-oem-input"
                  value={reqOem}
                  onChange={(e) => setReqOem(e.target.value)}
                />
                <Input
                  label="Veículo / motor / ano"
                  data-testid="parts-req-vehicle-input"
                  value={reqVehicle}
                  onChange={(e) => setReqVehicle(e.target.value)}
                  required
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="País"
                  data-testid="parts-req-country-select"
                  value={reqCountry}
                  onChange={(e) => setReqCountry(e.target.value as "BR" | "PY")}
                  options={[
                    { value: "BR", label: "Brasil (BR)" },
                    { value: "PY", label: "Paraguai (PY)" }
                  ]}
                />
                <Input
                  label="Cidade de entrega / retirada"
                  data-testid="parts-req-city-input"
                  value={reqCity}
                  onChange={(e) => setReqCity(e.target.value)}
                  required
                />
              </div>
              <Checkbox
                data-testid="parts-req-auth-checkbox"
                label="Autorizo enviar esta solicitação aos fornecedores regionais compatíveis (sem exclusão por plano)."
                checked={reqAuthorized}
                onChange={(e) => setReqAuthorized(e.target.checked)}
              />
              <Button
                type="submit"
                data-testid="parts-req-submit-btn"
                disabled={busy === "create-request"}
              >
                {busy === "create-request" ? "Distribuindo..." : "Autorizar e solicitar cotações"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card className="min-w-0">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Wrench className="h-4 w-4 text-[#FF9140]" />
              3. Minhas Solicitações & Cotações Comparáveis
            </CardTitle>
            <CardDescription>
              Compare preço, marca, condição, prazo e garantia diretamente dos fornecedores. Sem controle de estoque e sem avaliações públicas.
            </CardDescription>
          </div>
          <Button variant="secondary" onClick={refreshRequests}>
            Atualizar cotações
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {requests.length === 0 ? (
            <p className="text-sm text-[#969DA6]">
              Nenhuma solicitação de peça enviada ainda. Utilize o formulário acima para receber cotações.
            </p>
          ) : (
            requests.map((req) => (
              <div
                key={req.id}
                data-testid={`buyer-req-${req.id}`}
                className="space-y-3 rounded-xl border border-[#363B42] bg-[#16191D] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#F4F5F7] break-words">
                      {req.partQuery} {req.oemCode ? `(${req.oemCode})` : ""}
                    </p>
                    <p className="text-xs text-[#969DA6]">
                      {req.vehicleSummary} · {req.city}/{req.countryCode} · Categoria {req.categoryCode}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="accent" data-testid="req-delivered-leads">
                      {req.deliveredLeadCount} fornecedor(es) notificado(s)
                    </Badge>
                    <Badge variant="default">{req.status}</Badge>
                  </div>
                </div>

                {req.quotes.length === 0 ? (
                  <p className="text-xs text-[#969DA6]">
                    Aguardando resposta dos fornecedores regionais.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {req.quotes.map((q) => {
                      const selInfo = selectedQuotes[q.id];
                      return (
                        <div
                          key={q.id}
                          data-testid={`buyer-quote-${q.id}`}
                          className="space-y-2 rounded-lg border border-[#363B42] bg-[#21252B] p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-semibold text-[#F4F5F7]">{q.supplierName}</p>
                            <Badge variant={q.status === "selected" ? "ok" : "accent"}>
                              {formatMinorCurrency(q.totalPriceMinor, q.currencyCode, locale)}
                            </Badge>
                          </div>
                          <p className="text-[#C7CCD1]">
                            Marca: {q.manufacturerBrand} · {CONDITION_LABELS[q.condition] ?? q.condition}
                          </p>
                          <p className="text-[#969DA6]">
                            OEM confirmado: {q.oemCodeConfirmed ?? "Sob conferência"} · Prazo: {q.deliveryDays} dia(s) · Garantia: {q.warrantyDays} dias
                          </p>
                          <p className="text-[#969DA6]">{q.paymentNotice}</p>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <Button
                              type="button"
                              data-testid={`select-quote-${q.id}`}
                              disabled={busy === `select-${q.id}`}
                              onClick={() => handleSelectQuote(q.id)}
                            >
                              {q.status === "selected" ? (
                                <>
                                  <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                                  Selecionada
                                </>
                              ) : (
                                "Selecionar cotação (WhatsApp)"
                              )}
                            </Button>
                            {selInfo ? (
                              <a
                                href={selInfo.whatsappUrl}
                                target="_blank"
                                rel="noreferrer"
                                data-testid={`selected-quote-wa-${q.id}`}
                                className="rounded-lg border border-[#22C55E] bg-[#22C55E]/10 px-3 py-2 text-xs font-semibold text-[#22C55E] hover:bg-[#22C55E]/20"
                              >
                                Abrir WhatsApp rastreado
                              </a>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
