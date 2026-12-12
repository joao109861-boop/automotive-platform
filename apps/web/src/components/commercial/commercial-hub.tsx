"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  Bell,
  Building2,
  Coins,
  CreditCard,
  Handshake,
  MessageSquare,
  RefreshCw,
  Repeat,
  ShieldAlert
} from "lucide-react";
import { useState, type FormEvent } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import { formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export interface CommercialCatalogPayload {
  plans: Array<{
    code: string;
    name: string;
    targetProfileType: string;
    billingCycle: string;
    amountMinor: number;
    currencyCode: "BRL" | "PYG" | "USD";
    unlimitedListings: boolean;
    aiCreditsMonthlyAllowance: number;
    pricingStatus: string;
    isSandbox: boolean;
    modules: string[];
  }>;
  packages: Array<{
    code: string;
    namePt: string;
    nameEs: string;
    sellerScope: string;
    durationDays: number;
    amountMinor: number;
    currencyCode: "BRL" | "PYG" | "USD";
    isSandbox: boolean;
  }>;
  topups: Array<{
    code: string;
    name: string;
    credits: number;
    amountMinor: number;
    currencyCode: "BRL" | "PYG" | "USD";
    isSandbox: boolean;
  }>;
  pricingNotice: string;
  paymentsTestMode: boolean;
}

export interface CommercialSummaryPayload {
  subscriptions: Array<{
    id: string;
    planCode: string;
    planName: string;
    organizationId: string | null;
    status: string;
    unlimitedListings: boolean;
    aiCreditsMonthlyAllowance: number;
    startsAt: string;
    expiresAt: string;
    isSandbox: boolean;
  }>;
  publicationOrders: Array<{
    id: string;
    packageCode: string;
    listingId: string | null;
    amountMinor: number;
    currencyCode: "BRL" | "PYG" | "USD";
    status: string;
    paidAt: string | null;
    publishedAt: string | null;
    expiresAt: string | null;
    clockStarted: boolean;
  }>;
  availableCredits: number;
  reservedCredits: number;
  notifications: Array<{
    id: string;
    category: string;
    title: string;
    body: string;
    entityType: string;
    entityId: string;
    isRead: boolean;
    createdAt: string;
  }>;
}

export interface SellerOffersResponse {
  items: Array<{
    id: string;
    listingId: string;
    listingTitle: string;
    buyerDisplayName: string;
    amountMinor: number;
    currencyCode: "BRL" | "PYG" | "USD";
    listingAskingMinor: number;
    message: string | null;
    status: "received" | "viewed" | "archived";
    metPrivateThreshold: boolean;
    createdAt: string;
  }>;
  metrics: {
    totalCount: number;
    averageAmountMinor: number | null;
    maxAmountMinor: number | null;
    archivedCount: number;
    thresholdMetCount: number;
  };
}

export interface BuyerOfferItem {
  id: string;
  listingId: string;
  listingTitle: string;
  amountMinor: number;
  currencyCode: "BRL" | "PYG" | "USD";
  message: string | null;
  status: string;
  createdAt: string;
}

export interface ExchangeProposalItem {
  id: string;
  targetListingId: string;
  targetListingTitle: string;
  offeredSummary: string;
  cashDifferenceMinor: number | null;
  currencyCode: "BRL" | "PYG" | "USD";
  isB2b: boolean;
  status: "received" | "viewed" | "archived";
  createdAt: string;
}

export interface ConversationItem {
  id: string;
  listingId: string;
  listingTitle: string;
  buyerUserId: string;
  sellerUserId: string;
  subject: string;
  status: string;
  updatedAt: string;
}

interface ThreadMessage {
  id: string;
  senderUserId: string;
  body: string;
  createdAt: string;
}

interface B2bItem {
  listingId: string;
  organizationName: string;
  title: string;
  city: string;
  amountMinor: number;
  currencyCode: "BRL" | "PYG" | "USD";
  wholesaleNotes: string | null;
}

export function CommercialHub({
  catalog,
  initialSummary,
  initialReceivedOffers,
  initialSentOffers,
  initialExchanges,
  initialConversations,
  userListings
}: {
  catalog: CommercialCatalogPayload;
  initialSummary: CommercialSummaryPayload;
  initialReceivedOffers: SellerOffersResponse;
  initialSentOffers: BuyerOfferItem[];
  initialExchanges: ExchangeProposalItem[];
  initialConversations: ConversationItem[];
  userListings: Array<{ id: string; title: string; currencyCode: "BRL" | "PYG" | "USD" }>;
}) {
  const tComm = useTranslations("commercial");
  const tPortal = useTranslations("portal");
  const locale = useLocale() as SupportedLocale;
  const isEs = locale === "es-PY";

  const [activeTab, setActiveTab] = useState<"plans" | "offers" | "exchanges" | "chat">("plans");
  const [summary, setSummary] = useState<CommercialSummaryPayload>(initialSummary);
  const [receivedOffers, setReceivedOffers] = useState<SellerOffersResponse>(initialReceivedOffers);
  const [sentOffers] = useState<BuyerOfferItem[]>(initialSentOffers);
  const [exchanges, setExchanges] = useState<ExchangeProposalItem[]>(initialExchanges);
  const [conversations, setConversations] = useState<ConversationItem[]>(initialConversations);

  const [selectedListingId, setSelectedListingId] = useState(userListings[0]?.id ?? "");
  const [offersEnabled, setOffersEnabled] = useState(true);
  const [thresholdAmount, setThresholdAmount] = useState("14500000");

  const [b2bItems, setB2bItems] = useState<B2bItem[]>([]);
  const [b2bStatus, setB2bStatus] = useState<string | null>(null);

  const [selectedConvId, setSelectedConvId] = useState(initialConversations[0]?.id ?? "");
  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [replyBody, setReplyBody] = useState("");

  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function refreshAll() {
    const [sumRes, recRes, exRes, convRes] = await Promise.all([
      fetch("/api/commercial/summary", { cache: "no-store" }),
      fetch("/api/commercial/offers?scope=received", { cache: "no-store" }),
      fetch("/api/commercial/exchanges/proposals", { cache: "no-store" }),
      fetch("/api/commercial/conversations", { cache: "no-store" })
    ]);
    if (sumRes.ok) setSummary((await sumRes.json()) as CommercialSummaryPayload);
    if (recRes.ok) setReceivedOffers((await recRes.json()) as SellerOffersResponse);
    if (exRes.ok) setExchanges((await exRes.json()) as ExchangeProposalItem[]);
    if (convRes.ok) setConversations((await convRes.json()) as ConversationItem[]);
  }

  async function handleSandboxCheckout(
    targetType: "subscription" | "publication_order" | "credit_topup",
    code: string
  ) {
    setBusy(`checkout-${code}`);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/commercial/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetType,
          code,
          idempotencyKey: `ui-${targetType}-${code}-${Date.now()}`,
          autoConfirmSandbox: true
        })
      });
      const data = (await res.json().catch(() => null)) as {
        status?: string;
        targetId?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setErrorMsg(data?.detail?.message ?? "Falha ao registrar checkout sandbox.");
        return;
      }
      await refreshAll();
      setFeedback(`Operação sandbox confirmada via webhook HMAC (${data?.status ?? "ok"}).`);
    } finally {
      setBusy(null);
    }
  }

  async function handleExpireSub(subId: string) {
    setBusy(`expire-${subId}`);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/commercial/subscriptions/${encodeURIComponent(subId)}/expire`, {
        method: "POST"
      });
      if (!res.ok) {
        setErrorMsg("Não foi possível simular vencimento.");
        return;
      }
      await refreshAll();
      setFeedback("Vencimento sandbox simulado; novas publicações exigem renovação.");
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveThreshold(event: FormEvent) {
    event.preventDefault();
    if (!selectedListingId) return;
    setBusy("threshold");
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/commercial/listings/${encodeURIComponent(selectedListingId)}/threshold`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            offersEnabled,
            minInterestingAmountMinor: thresholdAmount.trim() ? Number(thresholdAmount) : null,
            currencyCode: "BRL"
          })
        }
      );
      if (!res.ok) {
        setErrorMsg("Falha ao salvar limiar privado.");
        return;
      }
      setFeedback("Limiar privado atualizado (mantido oculto aos compradores).");
    } finally {
      setBusy(null);
    }
  }

  async function handleOfferStatus(offerId: string, status: "viewed" | "archived") {
    setBusy(`offer-${offerId}`);
    try {
      const res = await fetch(`/api/commercial/offers/${encodeURIComponent(offerId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status })
      });
      if (res.ok) {
        await refreshAll();
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleExchangeStatus(propId: string, status: "viewed" | "archived") {
    setBusy(`ex-${propId}`);
    try {
      const res = await fetch(
        `/api/commercial/exchanges/proposals/${encodeURIComponent(propId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status })
        }
      );
      if (res.ok) {
        await refreshAll();
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleLoadB2bNetwork() {
    setBusy("b2b");
    setB2bStatus(null);
    try {
      const res = await fetch("/api/commercial/exchanges/b2b", { cache: "no-store" });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { detail?: { message?: string } } | null;
        setB2bStatus(
          err?.detail?.message ?? "Acesso à rede B2B restrito a lojas/concessionárias ativas."
        );
        return;
      }
      setB2bItems((await res.json()) as B2bItem[]);
    } finally {
      setBusy(null);
    }
  }

  async function handlePollMessages(convId: string, incremental = false) {
    if (!convId) return;
    setSelectedConvId(convId);
    const lastTs =
      incremental && messages.length > 0 ? messages[messages.length - 1]?.createdAt : undefined;
    const qs = lastTs ? `?after=${encodeURIComponent(lastTs)}` : "";
    const res = await fetch(
      `/api/commercial/conversations/${encodeURIComponent(convId)}/messages${qs}`,
      { cache: "no-store" }
    );
    if (res.ok) {
      const fetched = (await res.json()) as ThreadMessage[];
      setMessages((prev) => (incremental ? [...prev, ...fetched] : fetched));
    }
  }

  async function handleSendReply(event: FormEvent) {
    event.preventDefault();
    if (!selectedConvId || !replyBody.trim()) return;
    setBusy("reply");
    setErrorMsg(null);
    try {
      const res = await fetch(
        `/api/commercial/conversations/${encodeURIComponent(selectedConvId)}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: replyBody.trim() })
        }
      );
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as { detail?: { message?: string } } | null;
        setErrorMsg(err?.detail?.message ?? "Falha ao enviar resposta.");
        return;
      }
      setReplyBody("");
      await handlePollMessages(selectedConvId, false);
    } finally {
      setBusy(null);
    }
  }

  async function handleReportAbuse() {
    if (!selectedConvId) return;
    setBusy("report");
    try {
      const res = await fetch(
        `/api/commercial/conversations/${encodeURIComponent(selectedConvId)}/report`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: "Conteúdo abusivo ou suspeito reportado pelo usuário." })
        }
      );
      if (res.ok) {
        await refreshAll();
        setFeedback("Conversa denunciada e bloqueada para auditoria.");
      }
    } finally {
      setBusy(null);
    }
  }

  async function handleMarkRead(notifId: string) {
    const res = await fetch(
      `/api/commercial/notifications/${encodeURIComponent(notifId)}/read`,
      { method: "PATCH" }
    );
    if (res.ok) {
      await refreshAll();
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 space-y-2">
            <Badge variant="accent">{tComm("badge")}</Badge>
            <h1 className="text-2xl font-bold text-[#F4F5F7]">{tComm("title")}</h1>
            <p className="max-w-3xl text-sm text-[#969DA6]">{tComm("subtitle")}</p>
            <p className="text-xs text-[#FF9140]">{tComm("sandboxBanner")}</p>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <Link href="/app" className="text-xs text-[#FF9140] hover:underline">
              ← {tPortal("backToHub")}
            </Link>
            <div
              data-testid="commercial-credits-badge"
              className="flex items-center gap-2 rounded-lg border border-[#363B42] bg-[#282C31] px-3.5 py-2 text-xs tabular-nums"
            >
              <Coins className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              <strong className="text-[#F4F5F7]">{summary.availableCredits} disp.</strong>
              <span className="text-[#969DA6]">({summary.reservedCredits} res.)</span>
            </div>
          </div>
        </div>

        {feedback ? (
          <p
            role="status"
            data-testid="commercial-feedback"
            className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-200"
          >
            {feedback}
          </p>
        ) : null}
        {errorMsg ? (
          <p
            role="alert"
            data-testid="commercial-error"
            className="mt-4 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
          >
            {errorMsg}
          </p>
        ) : null}

        <div className="mt-5 flex flex-wrap gap-2">
          <Button
            type="button"
            variant={activeTab === "plans" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setActiveTab("plans")}
            data-testid="tab-plans"
          >
            <CreditCard className="h-4 w-4" aria-hidden="true" />
            {tComm("tabPlans")}
          </Button>
          <Button
            type="button"
            variant={activeTab === "offers" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setActiveTab("offers")}
            data-testid="tab-offers"
          >
            <Handshake className="h-4 w-4" aria-hidden="true" />
            {tComm("tabOffers")} ({receivedOffers.metrics.totalCount})
          </Button>
          <Button
            type="button"
            variant={activeTab === "exchanges" ? "primary" : "secondary"}
            size="sm"
            onClick={() => setActiveTab("exchanges")}
            data-testid="tab-exchanges"
          >
            <Repeat className="h-4 w-4" aria-hidden="true" />
            {tComm("tabExchanges")} ({exchanges.length})
          </Button>
          <Button
            type="button"
            variant={activeTab === "chat" ? "primary" : "secondary"}
            size="sm"
            onClick={() => {
              setActiveTab("chat");
              if (selectedConvId && messages.length === 0) {
                void handlePollMessages(selectedConvId, false);
              }
            }}
            data-testid="tab-chat"
          >
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
            {tComm("tabChat")} ({conversations.length})
          </Button>
        </div>
      </section>

      {activeTab === "plans" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>Pacotes Avulsos & Assinaturas Sandbox</CardTitle>
              <CardDescription>{catalog.pricingNotice}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="space-y-2">
                <p className="font-semibold text-[#F4F5F7]">Pacotes por Anúncio (Particular)</p>
                {catalog.packages
                  .filter((p) => p.amountMinor > 0)
                  .map((pkg) => (
                    <div
                      key={pkg.code}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                    >
                      <div>
                        <p className="font-semibold text-[#F4F5F7]">
                          {isEs ? pkg.nameEs : pkg.namePt}
                        </p>
                        <p className="text-[#969DA6]">
                          Prazo ({pkg.durationDays}d) inicia somente na publicação ·{" "}
                          {formatMinorCurrency(pkg.amountMinor, pkg.currencyCode, locale)}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        loading={busy === `checkout-${pkg.code}`}
                        onClick={() => void handleSandboxCheckout("publication_order", pkg.code)}
                        data-testid={`buy-package-${pkg.code}`}
                      >
                        Adquirir Sandbox
                      </Button>
                    </div>
                  ))}
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-[#F4F5F7]">
                  Assinaturas Mensais (Anúncios Ilimitados · IA Finita)
                </p>
                {catalog.plans.map((plan) => (
                  <div
                    key={plan.code}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[#F4F5F7]">{plan.name}</p>
                      <p className="text-[#969DA6]">
                        {formatMinorCurrency(plan.amountMinor, plan.currencyCode, locale)} / mês ·{" "}
                        {plan.aiCreditsMonthlyAllowance} créditos IA/mês
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      loading={busy === `checkout-${plan.code}`}
                      onClick={() => void handleSandboxCheckout("subscription", plan.code)}
                      data-testid={`buy-plan-${plan.code}`}
                    >
                      Assinar Sandbox
                    </Button>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-[#F4F5F7]">Recarga de Créditos IA / AutoStudio</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {catalog.topups.map((t) => (
                    <Button
                      key={t.code}
                      type="button"
                      variant="outline"
                      size="sm"
                      loading={busy === `checkout-${t.code}`}
                      onClick={() => void handleSandboxCheckout("credit_topup", t.code)}
                      data-testid={`buy-topup-${t.code}`}
                    >
                      +{t.credits} créditos ·{" "}
                      {formatMinorCurrency(t.amountMinor, t.currencyCode, locale)}
                    </Button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>Vigência, Assinaturas e Ordens de Publicação</CardTitle>
              <CardDescription>
                Relógio do pacote inicia apenas ao publicar; assinaturas expiradas bloqueiam novas
                publicações.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="space-y-2">
                <p className="font-semibold text-[#F4F5F7]">Ordens de Publicação</p>
                {summary.publicationOrders.length === 0 ? (
                  <p className="text-[#969DA6]">Nenhuma ordem adquirida ainda.</p>
                ) : (
                  summary.publicationOrders.map((ord) => (
                    <div
                      key={ord.id}
                      data-testid={`order-item-${ord.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                    >
                      <div>
                        <p className="font-semibold text-[#F4F5F7]">{ord.packageCode}</p>
                        <p className="text-[#969DA6]">
                          Relógio iniciado: {ord.clockStarted ? "Sim (publicado)" : "Não (aguardando publicação)"}
                        </p>
                      </div>
                      <Badge variant={ord.status === "paid_sandbox" ? "ok" : "default"}>
                        {ord.status}
                      </Badge>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-2">
                <p className="font-semibold text-[#F4F5F7]">Assinaturas Ativas / Histórico</p>
                {summary.subscriptions.length === 0 ? (
                  <p className="text-[#969DA6]">Nenhuma assinatura ativada.</p>
                ) : (
                  summary.subscriptions.map((sub) => (
                    <div
                      key={sub.id}
                      data-testid={`sub-item-${sub.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                    >
                      <div>
                        <p className="font-semibold text-[#F4F5F7]">{sub.planName}</p>
                        <p className="text-[#969DA6]">
                          Anúncios ilimitados: {sub.unlimitedListings ? "Sim" : "Não"} · IA:{" "}
                          {sub.aiCreditsMonthlyAllowance}/mês
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={sub.status === "active" ? "ok" : "error"}>
                          {sub.status}
                        </Badge>
                        {sub.status === "active" ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            loading={busy === `expire-${sub.id}`}
                            onClick={() => void handleExpireSub(sub.id)}
                            data-testid={`expire-sub-${sub.id}`}
                          >
                            Simular vencimento
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "offers" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>{tComm("offerThresholdTitle")}</CardTitle>
              <CardDescription>{tComm("noCounterOfferNotice")}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              {userListings.length === 0 ? (
                <p className="text-[#969DA6]">
                  Publique um anúncio pelo AutoStudio para configurar limiar privado.
                </p>
              ) : (
                <form onSubmit={handleSaveThreshold} className="space-y-3">
                  <Select
                    label="Anúncio publicado"
                    value={selectedListingId}
                    onChange={(e) => setSelectedListingId(e.target.value)}
                    data-testid="threshold-listing-select"
                    options={userListings.map((l) => ({ value: l.id, label: l.title }))}
                  />
                  <Checkbox
                    id="threshold-enabled"
                    label="Habilitar recebimento de ofertas simples"
                    checked={offersEnabled}
                    onChange={(e) => setOffersEnabled(e.target.checked)}
                  />
                  <Input
                    label="Valor mínimo interessante privado (unidade mínima BRL)"
                    type="number"
                    min="1"
                    value={thresholdAmount}
                    onChange={(e) => setThresholdAmount(e.target.value)}
                    data-testid="threshold-amount-input"
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    loading={busy === "threshold"}
                    data-testid="threshold-save-btn"
                  >
                    {tComm("saveThresholdBtn")}
                  </Button>
                </form>
              )}

              <div className="space-y-2 border-t border-[#363B42] pt-3">
                <p className="font-semibold text-[#F4F5F7]">Ofertas Enviadas por Mim</p>
                {sentOffers.length === 0 ? (
                  <p className="text-[#969DA6]">Nenhuma oferta enviada ainda.</p>
                ) : (
                  sentOffers.map((so) => (
                    <div
                      key={so.id}
                      className="flex justify-between rounded border border-[#363B42] bg-[#1C1F23] p-2.5"
                    >
                      <span>{so.listingTitle}</span>
                      <strong className="text-[#FF9140] tabular-nums">
                        {formatMinorCurrency(so.amountMinor, so.currencyCode, locale)}
                      </strong>
                    </div>
                  ))
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>Ofertas Recebidas ({receivedOffers.metrics.totalCount})</CardTitle>
              <CardDescription>
                Máxima:{" "}
                {receivedOffers.metrics.maxAmountMinor !== null
                  ? formatMinorCurrency(receivedOffers.metrics.maxAmountMinor, "BRL", locale)
                  : "N/D"}{" "}
                · Atingiram limiar: {receivedOffers.metrics.thresholdMetCount}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {receivedOffers.items.length === 0 ? (
                <p className="text-[#969DA6]">Nenhuma oferta recebida até o momento.</p>
              ) : (
                receivedOffers.items.map((off) => (
                  <div
                    key={off.id}
                    data-testid={`received-offer-${off.id}`}
                    className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#F4F5F7]">
                          {off.listingTitle} · {off.buyerDisplayName}
                        </p>
                        <p className="text-sm font-bold text-[#FF9140] tabular-nums">
                          {formatMinorCurrency(off.amountMinor, off.currencyCode, locale)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {off.metPrivateThreshold ? (
                          <Badge
                            variant="ok"
                            data-testid={`offer-threshold-met-badge-${off.id}`}
                          >
                            Atingiu limiar privado
                          </Badge>
                        ) : null}
                        <Badge variant="default">{off.status}</Badge>
                      </div>
                    </div>
                    {off.message ? <p className="text-[#969DA6]">{off.message}</p> : null}
                    {off.status !== "archived" ? (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleOfferStatus(off.id, "viewed")}
                        >
                          Marcar visualizada
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void handleOfferStatus(off.id, "archived")}
                          data-testid={`archive-offer-${off.id}`}
                        >
                          Arquivar
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "exchanges" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>Propostas de Permuta</CardTitle>
              <CardDescription>
                Propostas individuais recebidas ou enviadas (sem fechamento automático).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {exchanges.length === 0 ? (
                <p className="text-[#969DA6]">Nenhuma proposta de permuta registrada.</p>
              ) : (
                exchanges.map((ex) => (
                  <div
                    key={ex.id}
                    data-testid={`exchange-proposal-${ex.id}`}
                    className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-[#F4F5F7]">{ex.targetListingTitle}</strong>
                      <Badge variant="default">{ex.status}</Badge>
                    </div>
                    <p className="text-[#969DA6]">{ex.offeredSummary}</p>
                    {ex.status !== "archived" ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleExchangeStatus(ex.id, "archived")}
                        data-testid={`archive-exchange-${ex.id}`}
                      >
                        Arquivar proposta
                      </Button>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                Rede Privada B2B de Lojas
              </CardTitle>
              <CardDescription>
                Exclusiva para organizações dealer ativas; bloqueada com 403 para demais perfis.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={busy === "b2b"}
                onClick={() => void handleLoadB2bNetwork()}
                data-testid="load-b2b-network-btn"
              >
                Consultar estoque B2B entre lojas
              </Button>
              {b2bStatus ? <p className="text-[#FF9140]">{b2bStatus}</p> : null}
              <div data-testid="b2b-network-list" className="space-y-2">
                {b2bItems.map((b) => (
                  <div
                    key={b.listingId}
                    className="rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                  >
                    <p className="font-semibold text-[#F4F5F7]">
                      {b.title} · {b.organizationName}
                    </p>
                    <p className="text-[#969DA6]">
                      {b.city} · {formatMinorCurrency(b.amountMinor, b.currencyCode, locale)}
                    </p>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeTab === "chat" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                Notificações ({summary.notifications.filter((n) => !n.isRead).length} não lidas)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {summary.notifications.length === 0 ? (
                <p className="text-[#969DA6]">Sem notificações no momento.</p>
              ) : (
                summary.notifications.map((n) => (
                  <div
                    key={n.id}
                    data-testid={`notification-item-${n.id}`}
                    className="space-y-1.5 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-[#F4F5F7]">{n.title}</strong>
                      <Badge variant={n.isRead ? "default" : "accent"}>{n.category}</Badge>
                    </div>
                    <p className="text-[#969DA6]">{n.body}</p>
                    {!n.isRead ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => void handleMarkRead(n.id)}
                        data-testid={`mark-read-${n.id}`}
                      >
                        Marcar como lida
                      </Button>
                    ) : null}
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card className="min-w-0 lg:col-span-2">
            <CardHeader>
              <CardTitle>Chat Interno Auditado (Polling Incremental)</CardTitle>
              <CardDescription>
                Sem WebSocket persistente em serverless; membros isolados por conversa.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="flex flex-wrap gap-2">
                {conversations.map((c) => (
                  <Button
                    key={c.id}
                    type="button"
                    variant={selectedConvId === c.id ? "primary" : "outline"}
                    size="sm"
                    onClick={() => void handlePollMessages(c.id, false)}
                    data-testid={`conversation-item-${c.id}`}
                  >
                    {c.listingTitle} ({c.status})
                  </Button>
                ))}
              </div>

              {selectedConvId ? (
                <div className="space-y-3 rounded-lg border border-[#363B42] bg-[#1C1F23] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void handlePollMessages(selectedConvId, true)}
                      data-testid="chat-poll-btn"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Polling incremental (?after=)
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      loading={busy === "report"}
                      onClick={() => void handleReportAbuse()}
                      data-testid="chat-report-btn"
                    >
                      <ShieldAlert className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                      Denunciar abuso
                    </Button>
                  </div>

                  <div className="max-h-56 space-y-2 overflow-y-auto rounded bg-[#121416] p-3">
                    {messages.length === 0 ? (
                      <p className="text-[#969DA6]">Clique na conversa para carregar mensagens.</p>
                    ) : (
                      messages.map((m) => (
                        <div
                          key={m.id}
                          className="rounded border border-[#363B42] bg-[#282C31] px-3 py-2 text-[#F4F5F7]"
                        >
                          {m.body}
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={handleSendReply} className="flex flex-col gap-2 sm:flex-row">
                    <div className="flex-1">
                      <Input
                        value={replyBody}
                        onChange={(e) => setReplyBody(e.target.value)}
                        placeholder="Responder ao interessado..."
                        data-testid="chat-reply-input"
                        required
                      />
                    </div>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      loading={busy === "reply"}
                      data-testid="chat-reply-submit"
                    >
                      Enviar resposta
                    </Button>
                  </form>
                </div>
              ) : (
                <p className="text-[#969DA6]">Nenhuma conversa iniciada ainda.</p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
