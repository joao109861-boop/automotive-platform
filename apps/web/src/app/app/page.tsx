import { redirect } from "next/navigation";
import { AccountHub, type IdentityMePayload } from "@/components/portal/account-hub";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function AccountPortalPage() {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login");
  }

  const res = await callFastApiAuthenticated<IdentityMePayload>("/api/v1/identity/me", {
    method: "GET",
    token: session.token
  });

  if (!res.data) {
    redirect("/auth/login");
  }

  return <AccountHub initialData={res.data} />;
}
