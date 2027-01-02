import { redirect } from "next/navigation";
import { type AutoTradeEvaluationPayload } from "@/components/intelligence/autotrade-panel";
import {
  IntelligenceConsole,
  type AiAgentsCatalogPayload,
  type MarketIntelligencePayload
} from "@/components/intelligence/intelligence-console";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function IntelligencePage() {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login?next=/app/intelligence");
  }

  const [marketRes, catalogRes, evaluationsRes] = await Promise.all([
    callFastApiAuthenticated<MarketIntelligencePayload>("/api/v1/intelligence/market", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<AiAgentsCatalogPayload>("/api/v1/ai-agents/catalog", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<AutoTradeEvaluationPayload[]>("/api/v1/autotrade/evaluations", {
      method: "GET",
      token: session.token
    })
  ]);

  if (marketRes.status === 401 || catalogRes.status === 401) {
    redirect("/auth/login?next=/app/intelligence");
  }

  const fallbackMarket: MarketIntelligencePayload = marketRes.data ?? {
    tier: "INDIVIDUAL",
    countryCode: null,
    make: null,
    model: null,
    currencyCode: "BRL",
    activeSupplyCount: 0,
    uniqueInterestedUsers: 0,
    ipdValue: null,
    ipdStatus: "no_supply",
    sampleCount: 0,
    insufficientData: true,
    avgPriceMinor: null,
    minPriceMinor: null,
    maxPriceMinor: null,
    tierNotice: "Dados carregados com segurança.",
    breakdown: []
  };

  const fallbackCatalog: AiAgentsCatalogPayload = catalogRes.data ?? {
    agents: [],
    dailyQuotaLimit: 1,
    dailyQuotaUsed: 0,
    recentRecommendations: [],
    recentLogs: []
  };

  return (
    <IntelligenceConsole
      initialMarket={fallbackMarket}
      initialCatalog={fallbackCatalog}
      initialEvaluations={Array.isArray(evaluationsRes.data) ? evaluationsRes.data : []}
      currentUserId={session.user.id}
    />
  );
}
