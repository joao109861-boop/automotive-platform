import Link from "next/link";
import { redirect } from "next/navigation";
import { CommercialTeamConsole } from "@/components/qr-sellers/commercial-team-console";
import type { OrgSellersOverview } from "@/components/qr-sellers/types";
import type { IdentityMePayload } from "@/components/portal/account-hub";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function TeamManagementPage({
  searchParams
}: {
  searchParams: Promise<{ orgId?: string }>;
}) {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login?next=/app/team");
  }

  const query = await searchParams;
  const meRes = await callFastApiAuthenticated<IdentityMePayload>("/api/v1/identity/me", {
    method: "GET",
    token: session.token
  });
  const orgs = meRes.data?.organizations ?? [];
  const selectedOrg = orgs.find((o) => o.id === query.orgId) ?? orgs[0] ?? null;

  let initialOverview: OrgSellersOverview | null = null;
  if (selectedOrg) {
    const ovRes = await callFastApiAuthenticated<OrgSellersOverview>(
      `/api/v1/organizations/${encodeURIComponent(selectedOrg.id)}/sellers`,
      { method: "GET", token: session.token }
    );
    initialOverview = ovRes.data ?? null;
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#F4F5F7]">Equipe Comercial & Vendedores</h1>
          <p className="text-xs text-[#969DA6]">
            Gerencie vendedores, WhatsApp comercial, convites e transferência de veículos.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-xs">
          <Link href="/app/organization" className="text-[#FF9140] hover:underline">
            Hierarquia & Filiais →
          </Link>
          <Link href="/app/inventory" className="text-[#FF9140] hover:underline">
            Estoque & Métricas QR →
          </Link>
        </div>
      </div>

      {selectedOrg ? (
        <CommercialTeamConsole
          organizationId={selectedOrg.id}
          initialOverview={initialOverview}
        />
      ) : (
        <div className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6 text-sm text-[#969DA6]">
          Nenhuma loja vinculada ainda. Cadastre uma loja em{" "}
          <Link href="/app" className="text-[#FF9140] underline">
            Minha Conta
          </Link>{" "}
          para gerenciar vendedores.
        </div>
      )}
    </div>
  );
}
