import { redirect } from "next/navigation";
import { ApiUnavailableState } from "@/components/layout/api-unavailable-state";
import {
  AccountHub,
  type IdentityMePayload,
  type PendingIdentityVerificationItem,
  type TradeInItem,
  type VerificationsSummaryPayload
} from "@/components/portal/account-hub";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function AccountPortalPage() {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login");
  }

  const [identityRes, verifRes, tradeInsRes] = await Promise.all([
    callFastApiAuthenticated<IdentityMePayload>("/api/v1/identity/me", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<VerificationsSummaryPayload>("/api/v1/verifications/me", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<TradeInItem[]>("/api/v1/trade-ins", {
      method: "GET",
      token: session.token
    })
  ]);

  if (identityRes.status === 401) {
    redirect("/auth/login");
  }

  if (!identityRes.data) {
    return <ApiUnavailableState status={identityRes.status} area="Minha Conta" />;
  }

  const isAdmin = identityRes.data.profiles.some(
    (p) => p.profileType === "admin" && p.status === "active"
  );
  let pendingAdminVerifications: PendingIdentityVerificationItem[] = [];
  if (isAdmin) {
    const pendingRes = await callFastApiAuthenticated<PendingIdentityVerificationItem[]>(
      "/api/v1/admin/verifications/pending",
      { method: "GET", token: session.token }
    );
    pendingAdminVerifications = pendingRes.data ?? [];
  }

  return (
    <AccountHub
      initialData={identityRes.data}
      initialVerifications={verifRes.data}
      initialTradeIns={tradeInsRes.data ?? []}
      initialPendingAdminVerifications={pendingAdminVerifications}
    />
  );
}
