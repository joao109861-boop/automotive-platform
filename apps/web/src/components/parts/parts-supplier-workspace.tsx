"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { BarChart3, Building2, PackagePlus, Send } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import { formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type {
  PartsCategoryItem,
  PartsOrgSummary,
  PartsRequestItem,
  PartsSupplierDashboardItem
} from "@/components/parts/types";

export function PartsSupplierWorkspace({
  categories,
  supplierOrgs,
  initialDashboard,
  initialRequests
}: {
  categories: PartsCategoryItem[];
  supplierOrgs: PartsOrgSummary[];
  initialDashboard: PartsSupplierDashboardItem | null;
  initialRequests: PartsRequestItem[];
}) {
  const tParts = useTranslations("parts");
  const locale = useLocale() as SupportedLocale;

  const [dashboard, setDashboard] = useState<PartsSupplierDashboardItem | null>(initialDashboard);
  const [requests, setRequests] = useState<PartsRequestItem[]>(initialRequests);

  const [orgId, setOrgId] = useState(supplierOrgs[0]?.id ?? "");
  const [supName, setSupName] = useState("AutoPeças Sul Regional");
  const [supCountry, setSupCountry] = useState<"BR" | "PY">("BR");
  const [supCity, setSupCity] = useState("Curitiba");
  const [supRegion, setSupRegion] = useState("Região Metropolitana");
  const [supCategory, setSupCategory] = useState("");

  const [prodCategory, setProdCategory] = useState(categories[0]?.code ?? "engine_filters");
  const [prodTitle, setProdTitle] = useState("Filtro de Óleo Genuine Toyota");
  const [prodBrand, setProdBrand] = useState("Denso / Toyota");
  const [prodOem, setProdOem] = useState("90915-YZZN1");
  const [prodApp, setProdApp] = useState("Toyota Corolla 2.0 2020-2025");
  const [prodPrice, setProdPrice] = useState("8900");

  const [quoteForms, setQuoteForms] = useState<
    Record<
      string,
      {
        price: string;
        brand: string;
        condition: "new_genuine" | "new_oem" | "new_aftermarket";
        oem: string;
        days: string;
        warranty: string;
      }
    >
  >({});
  const [saleAmounts, setSaleAmounts] = useState<Record<string, string>>({});

  const [busy, setBusy] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeSupplier = dashboard?.supplier ?? null;

  async function refreshSupplierData() {
    const [dashRes, reqRes] = await Promise.all([
      fetch("/api/parts/dashboard", { cache: "no-store" }),
      fetch("/api/parts/requests?scope=supplier", { cache: "no-store" })
    ]);
    if (dashRes.ok) {
      setDashboard((await dashRes.json()) as PartsSupplierDashboardItem);
    }
    if (reqRes.ok) {
      setRequests((await reqRes.json()) as PartsRequestItem[]);
    }
  }

  async function handleRegisterSupplier(event: FormEvent) {
    event.preventDefault();
    if (!orgId) {
      setErrorMsg("Crie ou selecione uma organização do tipo Fornecedor no Painel (/app) primeiro.");
      return;
    }
    setBusy("register");
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/parts/suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationId: orgId,
          name: supName.trim(),
          countryCode: supCountry,
          city: supCity.trim(),
          regionLabel: supRegion.trim(),
          deliveryModes: ["pickup", "regional_delivery"],
          categoryCodes: supCategory ? [supCategory] : [],
          specializedMakes: ["Toyota", "Honda", "Volkswagen"]
        })
      });
      const data = (await res.json().catch(() => null)) as {
        id?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !data?.id) {
        setErrorMsg(data?.detail?.message ?? "Falha ao cadastrar fornecedor.");
        return;
      }
      await refreshSupplierData();
      setStatusMsg(
        "Fornecedor cadastrado! Você já recebe solicitações regionais mesmo sem cadastrar catálogo."
      );
    } finally {
      setBusy(null);
    }
  }

  async function handleAddProduct(event: FormEvent) {
    event.preventDefault();
    if (!activeSupplier) {
      setErrorMsg("Cadastre o fornecedor antes de adicionar itens opcionais ao catálogo.");
      return;
    }
    setBusy("product");
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(
        `/api/parts/suppliers/${encodeURIComponent(activeSupplier.id)}/products`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            categoryCode: prodCategory,
            title: prodTitle.trim(),
            manufacturerBrand: prodBrand.trim(),
            oemCode: prodOem.trim() || null,
            equivalentCodes: [],
            applicationSummary: prodApp.trim(),
            condition: "new_oem",
            optionalPriceMinor: prodPrice.trim() ? Number(prodPrice) : null,
            currencyCode: supCountry === "PY" ? "PYG" : "BRL",
            warrantyDays: 90
          })
        }
      );
      const data = (await res.json().catch(() => null)) as {
        id?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !data?.id) {
        setErrorMsg(data?.detail?.message ?? "Falha ao cadastrar item no catálogo opcional.");
        return;
      }
      await refreshSupplierData();
      setStatusMsg("Item adicionado ao catálogo opcional (sem controle de estoque).");
    } finally {
      setBusy(null);
    }
  }

  async function handleSubmitQuote(reqId: string, defaultOem: string | null) {
    if (!activeSupplier) {
      setErrorMsg("Cadastre seu fornecedor para responder cotações.");
      return;
    }
    const form = quoteForms[reqId] ?? {
      price: "8400",
      brand: "Tecfil OEM",
      condition: "new_oem",
      oem: defaultOem ?? "90915-YZZN1",
      days: "1",
      warranty: "180"
    };
    setBusy(`quote-${reqId}`);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/parts/requests/${encodeURIComponent(reqId)}/quotes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: activeSupplier.id,
          totalPriceMinor: Number(form.price),
          currencyCode: activeSupplier.countryCode === "PY" ? "PYG" : "BRL",
          manufacturerBrand: form.brand.trim(),
          condition: form.condition,
          oemCodeConfirmed: form.oem.trim() || null,
          deliveryDays: Number(form.days),
          warrantyDays: Number(form.warranty),
          notes: "Disponibilidade confirmada na cotação; pagamento direto ao fornecedor."
        })
      });
      const data = (await res.json().catch(() => null)) as {
        id?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !data?.id) {
        setErrorMsg(data?.detail?.message ?? "Falha ao enviar cotação.");
        return;
      }
      await refreshSupplierData();
      setStatusMsg("Cotação enviada ao comprador.");
    } finally {
      setBusy(null);
    }
  }

  async function handleReportSale(req: PartsRequestItem) {
    if (!activeSupplier) return;
    const myQuote = req.quotes.find((q) => q.supplierId === activeSupplier.id);
    const amountStr =
      saleAmounts[req.id] ?? String(myQuote?.totalPriceMinor ?? 8400);
    setBusy(`sale-${req.id}`);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/parts/sales-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partsRequestId: req.id,
          partsQuoteId: myQuote?.id ?? null,
          supplierId: activeSupplier.id,
          declaredAmountMinor: Number(amountStr) || null,
          currencyCode: activeSupplier.countryCode === "PY" ? "PYG" : "BRL",
          notes: "Venda declarada pelo fornecedor com pagamento externo direto."
        })
      });
      const data = (await res.json().catch(() => null)) as {
        id?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !data?.id) {
        setErrorMsg(data?.detail?.message ?? "Falha ao registrar venda declarada.");
        return;
      }
      await refreshSupplierData();
      setStatusMsg("Venda declarada registrada nos KPIs do fornecedor.");
    } finally {
      setBusy(null);
    }
  }

  const categoryOptions = categories.map((c) => ({
    value: c.code,
    label: locale === "es-PY" ? c.nameEs : c.namePt
  }));

  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-2">
            <Badge variant="accent">{tParts("supplierBadge")}</Badge>
            <h1 className="text-2xl font-semibold text-[#F4F5F7]">{tParts("supplierTitle")}</h1>
            <p className="text-sm text-[#C7CCD1]">{tParts("supplierSubtitle")}</p>
            <p className="text-xs text-[#969DA6]">{tParts("noStockReviewNotice")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/app/parts"
              data-testid="supplier-to-parts-link"
              className="rounded-lg border border-[#363B42] bg-[#282C31] px-4 py-2 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Busca & Cotações (Comprador)
            </Link>
            <Link
              href="/app"
              className="rounded-lg border border-[#363B42] bg-[#282C31] px-4 py-2 text-xs font-semibold text-[#F4F5F7] hover:border-[#FF9140]"
            >
              Minha Conta (/app)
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

      {dashboard ? (
        <section
          data-testid="sup-dashboard-kpis"
          className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-5"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-[#FF9140]" />
              <h2 className="text-base font-semibold text-[#F4F5F7]">
                KPIs do Fornecedor — {dashboard.supplier.name} ({dashboard.supplier.city}/{dashboard.supplier.countryCode})
              </h2>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant={dashboard.supplier.hasOptionalCatalog ? "ok" : "warning"}>
                {dashboard.supplier.hasOptionalCatalog
                  ? "Catálogo opcional ativo"
                  : "Sem catálogo (recebe leads normalmente)"}
              </Badge>
              <Badge variant="default">Sem controle de estoque</Badge>
              <Badge variant="default">Sem avaliações públicas</Badge>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
            <div className="rounded-lg border border-[#363B42] bg-[#16191D] p-3">
              <p className="text-xs text-[#969DA6]">Leads recebidos</p>
              <p className="text-xl font-semibold text-[#F4F5F7]">{dashboard.leadsReceived}</p>
            </div>
            <div className="rounded-lg border border-[#363B42] bg-[#16191D] p-3">
              <p className="text-xs text-[#969DA6]">Leads pendentes</p>
              <p className="text-xl font-semibold text-[#F4F5F7]">{dashboard.leadsPending}</p>
            </div>
            <div className="rounded-lg border border-[#363B42] bg-[#16191D] p-3">
              <p className="text-xs text-[#969DA6]">Cotações enviadas</p>
              <p className="text-xl font-semibold text-[#F4F5F7]">{dashboard.quotesSubmitted}</p>
            </div>
            <div className="rounded-lg border border-[#363B42] bg-[#16191D] p-3">
              <p className="text-xs text-[#969DA6]">Vendas declaradas</p>
              <p className="text-xl font-semibold text-[#22C55E]">{dashboard.declaredSalesCount}</p>
            </div>
            <div className="rounded-lg border border-[#363B42] bg-[#16191D] p-3">
              <p className="text-xs text-[#969DA6]">Conversão</p>
              <p className="text-xl font-semibold text-[#FF9140]">{dashboard.conversionRatePct}%</p>
            </div>
            <div className="rounded-lg border border-[#363B42] bg-[#16191D] p-3">
              <p className="text-xs text-[#969DA6]">Ticket médio declarado</p>
              <p className="text-sm font-semibold text-[#F4F5F7]">
                {dashboard.averageTicketMinor
                  ? formatMinorCurrency(
                      dashboard.averageTicketMinor,
                      dashboard.supplier.countryCode === "PY" ? "PYG" : "BRL",
                      locale
                    )
                  : "—"}
              </p>
            </div>
          </div>
        </section>
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-4 w-4 text-[#FF9140]" />
              1. Cadastro Regional do Fornecedor
            </CardTitle>
            <CardDescription>
              Ative sua loja por cidade/país e categorias atendidas. Cadastro de produtos é opcional; todos os fornecedores elegíveis recebem leads igualmente.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {supplierOrgs.length === 0 ? (
              <p className="text-xs text-[#F59E0B]">
                Nenhuma organização do tipo Fornecedor de Autopeças vinculada a esta conta. Crie uma em /app.
              </p>
            ) : (
              <form onSubmit={handleRegisterSupplier} className="space-y-3">
                <Select
                  label="Organização Fornecedor"
                  data-testid="sup-org-select"
                  value={orgId}
                  onChange={(e) => setOrgId(e.target.value)}
                  options={supplierOrgs.map((o) => ({
                    value: o.id,
                    label: `${o.name} (${o.countryCode})`
                  }))}
                />
                <Input
                  label="Nome comercial do fornecedor"
                  data-testid="sup-name-input"
                  value={supName}
                  onChange={(e) => setSupName(e.target.value)}
                  required
                />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Select
                    label="País"
                    data-testid="sup-country-select"
                    value={supCountry}
                    onChange={(e) => setSupCountry(e.target.value as "BR" | "PY")}
                    options={[
                      { value: "BR", label: "Brasil (BR)" },
                      { value: "PY", label: "Paraguai (PY)" }
                    ]}
                  />
                  <Input
                    label="Cidade"
                    data-testid="sup-city-input"
                    value={supCity}
                    onChange={(e) => setSupCity(e.target.value)}
                    required
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Input
                    label="Região atendida"
                    data-testid="sup-region-input"
                    value={supRegion}
                    onChange={(e) => setSupRegion(e.target.value)}
                    required
                  />
                  <Select
                    label="Especialidade (opcional)"
                    data-testid="sup-category-select"
                    value={supCategory}
                    onChange={(e) => setSupCategory(e.target.value)}
                    options={[
                      { value: "", label: "Todas as categorias" },
                      ...categoryOptions
                    ]}
                  />
                </div>
                <Button
                  type="submit"
                  data-testid="sup-register-btn"
                  disabled={busy === "register" || Boolean(activeSupplier)}
                >
                  {activeSupplier ? "Fornecedor ativo nesta conta" : "Ativar perfil de fornecedor"}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <PackagePlus className="h-4 w-4 text-[#FF9140]" />
              2. Catálogo Opcional (Sem Controle de Estoque)
            </CardTitle>
            <CardDescription>
              Cadastre itens se desejar aparecer nas buscas referenciais. Nenhuma quantidade de estoque é armazenada ou controlada.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAddProduct} className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Select
                  label="Categoria"
                  data-testid="prod-category-select"
                  value={prodCategory}
                  onChange={(e) => setProdCategory(e.target.value)}
                  options={categoryOptions}
                />
                <Input
                  label="Código OEM (opcional)"
                  data-testid="prod-oem-input"
                  value={prodOem}
                  onChange={(e) => setProdOem(e.target.value)}
                />
              </div>
              <Input
                label="Título da peça"
                data-testid="prod-title-input"
                value={prodTitle}
                onChange={(e) => setProdTitle(e.target.value)}
                required
              />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  label="Marca fabricante"
                  data-testid="prod-brand-input"
                  value={prodBrand}
                  onChange={(e) => setProdBrand(e.target.value)}
                  required
                />
                <Input
                  label="Preço referencial em centavos (opcional)"
                  data-testid="prod-price-input"
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                />
              </div>
              <Input
                label="Aplicação resumida"
                data-testid="prod-app-input"
                value={prodApp}
                onChange={(e) => setProdApp(e.target.value)}
                required
              />
              <p className="text-xs text-[#969DA6]">
                Catálogo opcional sem controle de estoque — disponibilidade é sempre confirmada na cotação.
              </p>
              <Button
                type="submit"
                data-testid="prod-submit-btn"
                disabled={busy === "product" || !activeSupplier}
              >
                {busy === "product" ? "Salvando..." : "Adicionar ao catálogo opcional"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card className="min-w-0">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Send className="h-4 w-4 text-[#FF9140]" />
              3. Solicitações Regionais Recebidas & Envio de Cotação
            </CardTitle>
            <CardDescription>
              Envie cotações estruturadas com marca, condição, prazo e garantia. Após o fechamento fora da plataforma, declare a venda para atualizar seus KPIs.
            </CardDescription>
          </div>
          <Button variant="secondary" onClick={refreshSupplierData}>
            Atualizar leads
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {requests.length === 0 ? (
            <p className="text-sm text-[#969DA6]">
              Nenhuma solicitação compatível recebida para este fornecedor ainda.
            </p>
          ) : (
            requests.map((req) => {
              const form = quoteForms[req.id] ?? {
                price: "8400",
                brand: "Tecfil OEM",
                condition: "new_oem" as const,
                oem: req.oemCode ?? "90915-YZZN1",
                days: "1",
                warranty: "180"
              };
              const myQuote = activeSupplier
                ? req.quotes.find((q) => q.supplierId === activeSupplier.id)
                : undefined;

              return (
                <div
                  key={req.id}
                  data-testid={`sup-req-${req.id}`}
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
                    <Badge variant={myQuote ? "ok" : "accent"}>
                      {myQuote ? `Cotação enviada (${myQuote.status})` : "Aguardando cotação"}
                    </Badge>
                  </div>

                  {!myQuote ? (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <Input
                        label="Preço total (centavos)"
                        data-testid={`sup-quote-price-${req.id}`}
                        value={form.price}
                        onChange={(e) =>
                          setQuoteForms((prev) => ({
                            ...prev,
                            [req.id]: { ...form, price: e.target.value }
                          }))
                        }
                      />
                      <Input
                        label="Marca da peça"
                        data-testid={`sup-quote-brand-${req.id}`}
                        value={form.brand}
                        onChange={(e) =>
                          setQuoteForms((prev) => ({
                            ...prev,
                            [req.id]: { ...form, brand: e.target.value }
                          }))
                        }
                      />
                      <Select
                        label="Condição"
                        data-testid={`sup-quote-condition-${req.id}`}
                        value={form.condition}
                        onChange={(e) =>
                          setQuoteForms((prev) => ({
                            ...prev,
                            [req.id]: {
                              ...form,
                              condition: e.target.value as "new_genuine" | "new_oem" | "new_aftermarket"
                            }
                          }))
                        }
                        options={[
                          { value: "new_genuine", label: "Genuína" },
                          { value: "new_oem", label: "OEM" },
                          { value: "new_aftermarket", label: "Aftermarket" }
                        ]}
                      />
                      <Input
                        label="OEM confirmado"
                        data-testid={`sup-quote-oem-${req.id}`}
                        value={form.oem}
                        onChange={(e) =>
                          setQuoteForms((prev) => ({
                            ...prev,
                            [req.id]: { ...form, oem: e.target.value }
                          }))
                        }
                      />
                      <Input
                        label="Prazo (dias)"
                        data-testid={`sup-quote-days-${req.id}`}
                        value={form.days}
                        onChange={(e) =>
                          setQuoteForms((prev) => ({
                            ...prev,
                            [req.id]: { ...form, days: e.target.value }
                          }))
                        }
                      />
                      <Input
                        label="Garantia (dias)"
                        data-testid={`sup-quote-warranty-${req.id}`}
                        value={form.warranty}
                        onChange={(e) =>
                          setQuoteForms((prev) => ({
                            ...prev,
                            [req.id]: { ...form, warranty: e.target.value }
                          }))
                        }
                      />
                      <div className="sm:col-span-3">
                        <Button
                          type="button"
                          data-testid={`sup-quote-submit-${req.id}`}
                          disabled={busy === `quote-${req.id}`}
                          onClick={() => handleSubmitQuote(req.id, req.oemCode)}
                        >
                          Enviar cotação com disponibilidade confirmada
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-end gap-3 rounded-lg border border-[#363B42] bg-[#21252B] p-3">
                      <div className="w-48">
                        <Input
                          label="Valor vendido (centavos)"
                          data-testid={`sale-amount-input-${req.id}`}
                          value={saleAmounts[req.id] ?? String(myQuote.totalPriceMinor)}
                          onChange={(e) =>
                            setSaleAmounts((prev) => ({ ...prev, [req.id]: e.target.value }))
                          }
                        />
                      </div>
                      <Button
                        type="button"
                        variant="secondary"
                        data-testid={`sale-report-btn-${req.id}`}
                        disabled={busy === `sale-${req.id}`}
                        onClick={() => handleReportSale(req)}
                      >
                        Declarar venda concluída
                      </Button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
