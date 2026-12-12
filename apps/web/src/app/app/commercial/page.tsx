import { redirect } from "next/navigation";
import {
  CommercialHub,
  type BuyerOfferItem,
  type CommercialCatalogPayload,
  type CommercialSummaryPayload,
  type ConversationItem,
  type ExchangeProposalItem,
  type SellerOffersResponse
} from "@/components/commercial/commercial-hub";
import {
  callFastApiAuthenticated,
  getApiBaseUrl,
  getServerAuthenticatedSession
} from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function CommercialPage() {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login");
  }

  const baseApi = getApiBaseUrl();
  const [plansRes, summaryRes, receivedRes, sentRes, exchangesRes, convRes, draftsRes] =
    await Promise.all([
      fetch(`${baseApi}/api/v1/plans`, { cache: "no-store" }),
      callFastApiAuthenticated<CommercialSummaryPayload>("/api/v1/commercial/summary", {
        method: "GET",
        token: session.token
      }),
      callFastApiAuthenticated<SellerOffersResponse>("/api/v1/offers/received", {
        method: "GET",
        token: session.token
      }),
      callFastApiAuthenticated<BuyerOfferItem[]>("/api/v1/offers/sent", {
        method: "GET",
        token: session.token
      }),
      callFastApiAuthenticated<ExchangeProposalItem[]>("/api/v1/exchanges/proposals", {
        method: "GET",
        token: session.token
      }),
      callFastApiAuthenticated<ConversationItem[]>("/api/v1/conversations", {
        method: "GET",
        token: session.token
      }),
      callFastApiAuthenticated<Array<{ id: string }>>("/api/v1/autostudio/drafts", {
        method: "GET",
        token: session.token
      })
    ]);

  if (summaryRes.status === 401) {
    redirect("/auth/login");
  }

  const catalog: CommercialCatalogPayload = plansRes.ok
    ? ((await plansRes.json()) as CommercialCatalogPayload)
    : {
        plans: [],
        packages: [],
        topups: [],
        pricingNotice: "",
        paymentsTestMode: true
      };

  const myDraftIds = new Set((draftsRes.data ?? []).map((d) => d.id));
  const listingsRes = await fetch(`${baseApi}/api/v1/marketplace/listings`, { cache: "no-store" });
  const allListings = listingsRes.ok
    ? ((await listingsRes.json()) as Array<{
        id: string;
        draftId: string;
        title: string;
        currencyCode: "BRL" | "PYG" | "USD";
      }>)
    : [];
  const userListings = allListings
    .filter((l) => myDraftIds.has(l.draftId))
    .map((l) => ({ id: l.id, title: l.title, currencyCode: l.currencyCode }));

  return (
    <CommercialHub
      catalog={catalog}
      initialSummary={
        summaryRes.data ?? {
          subscriptions: [],
          publicationOrders: [],
          availableCredits: 0,
          reservedCredits: 0,
          notifications: []
        }
      }
      initialReceivedOffers={
        receivedRes.data ?? {
          items: [],
          metrics: {
            totalCount: 0,
            averageAmountMinor: null,
            maxAmountMinor: null,
            archivedCount: 0,
            thresholdMetCount: 0
          }
        }
      }
      initialSentOffers={sentRes.data ?? []}
      initialExchanges={exchangesRes.data ?? []}
      initialConversations={convRes.data ?? []}
      userListings={userListings}
    />
  );
}
