import Link from "next/link";
import { redirect } from "next/navigation";
import {
  OrganizationConsole,
  type OrgHierarchyOverviewPayload
} from "@/components/organization/organization-console";
import { type IdentityMePayload } from "@/components/portal/account-hub";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function OrganizationConsolePage({
  searchParams
}: {
  searchParams: Promise<{ orgId?: string }>;
}) {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login?next=/app/organization");
  }

  const identityRes = await callFastApiAuthenticated<IdentityMePayload>("/api/v1/identity/me", {
    method: "GET",
    token: session.token
  });
  if (!identityRes.data) {
    redirect("/auth/login?next=/app/organization");
  }

  const orgs = identityRes.data.organizations;
  if (orgs.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <Card>
          <CardHeader>
            <CardTitle>Nenhuma organização vinculada ainda</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-xs text-[#969DA6]">
            <p>
              Crie sua organização na Central da Conta para configurar hierarquia, cargos RBAC,
              filiais no mapa e verificação física.
            </p>
            <Link
              href="/app"
              className="inline-flex h-9 items-center rounded-lg bg-[#FF6B00] px-4 font-semibold text-[#121416] hover:bg-[#FF9140]"
            >
              Ir para Central da Conta
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { orgId: requestedOrgId } = await searchParams;
  const selectedOrg =
    orgs.find((o) => o.id === requestedOrgId) ?? orgs.find((o) => o.orgType === "dealer") ?? orgs[0]!;

  const overviewRes = await callFastApiAuthenticated<OrgHierarchyOverviewPayload>(
    `/api/v1/organizations/${encodeURIComponent(selectedOrg.id)}/hierarchy/overview`,
    { method: "GET", token: session.token }
  );

  if (!overviewRes.data) {
    redirect("/app");
  }

  return (
    <OrganizationConsole
      organizationsList={orgs.map((o) => ({ id: o.id, name: o.name, orgType: o.orgType }))}
      initialOverview={overviewRes.data}
    />
  );
}
