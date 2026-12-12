import Link from "next/link";
import { Check, Layers, Lock, ShieldCheck, Sparkles } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { CurrencyCode } from "@automotive-platform/types";
import type {
  MatrixFeatureItem,
  MatrixPlanItem
} from "@/components/admin/admin-console";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMinorCurrency } from "@/lib/format";
import { getApiBaseUrl } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

interface PublicPlanMatrixPayload {
  plans: MatrixPlanItem[];
  features: MatrixFeatureItem[];
  cells: Array<{
    planCode: string;
    featureKey: string;
    accessMode:
      | "included"
      | "excluded"
      | "quota"
      | "unlimited"
      | "addon"
      | "verification_required"
      | "premium"
      | "custom"
      | "future_disabled";
    quotaLimit: number | null;
  }>;
  addOns: Array<{
    code: string;
    namePt: string;
    nameEs: string;
    featureKey: string | null;
    quotaIncrement: number | null;
    amountMinor: number;
    currencyCode: CurrencyCode;
  }>;
}

function formatCellLabel(
  cell: PublicPlanMatrixPayload["cells"][number] | undefined
): string {
  if (!cell) return "—";
  switch (cell.accessMode) {
    case "included":
      return "Incluído";
    case "excluded":
      return "Não incluído";
    case "quota":
      return `${cell.quotaLimit ?? 0} unidade(s)`;
    case "unlimited":
      return "Ilimitado";
    case "addon":
      return "Disponível como add-on";
    case "verification_required":
      return "Requer verificação";
    case "premium":
      return "Premium";
    case "custom":
      return "Sob medida";
    default:
      return "—";
  }
}

export default async function PublicPlansMatrixPage({
  searchParams
}: {
  searchParams: Promise<{ profile?: string }>;
}) {
  const { profile } = await searchParams;
  const tM2 = await getTranslations("marco2");
  const qs = profile && profile !== "all" ? `?profile=${encodeURIComponent(profile)}` : "";
  const res = await fetch(`${getApiBaseUrl()}/api/v1/plans/matrix/public${qs}`, {
    cache: "no-store"
  });
  const payload = res.ok
    ? ((await res.json()) as PublicPlanMatrixPayload)
    : { plans: [], features: [], cells: [], addOns: [] };

  return (
    <div
      className="mx-auto max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6"
      data-testid="public-plans-page"
    >
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Badge variant="accent">
              <Layers className="h-3 w-3" aria-hidden="true" />
              Matriz Comercial
            </Badge>
            <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">
              {tM2("plansPublicTitle")}
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-[#969DA6]">{tM2("plansPublicSubtitle")}</p>
          </div>
          <Link
            href="/app/commercial"
            className="inline-flex h-9 items-center rounded-lg bg-[#FF6B00] px-4 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
          >
            Contratar em Sandbox
          </Link>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          {[
            { id: "all", label: "Todos" },
            { id: "private_seller", label: "Particulares" },
            { id: "independent_pro", label: "Independente PRO" },
            { id: "dealer", label: "Lojas Próprias & Enterprise" }
          ].map((item) => {
            const active = (profile ?? "all") === item.id;
            return (
              <Link
                key={item.id}
                href={item.id === "all" ? "/plans" : `/plans?profile=${item.id}`}
                className={`rounded-lg px-3 py-1.5 font-medium ${
                  active
                    ? "bg-[#FF6B00] font-semibold text-[#121416]"
                    : "border border-[#363B42] bg-[#282C31] text-[#F4F5F7] hover:border-[#FF9140]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Comparativo de Planos × Funcionalidades</CardTitle>
          <CardDescription>
            Valores em ambiente sandbox (pendentes de aprovação comercial); limites e recursos são
            parametrizados diretamente na matriz da plataforma.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#363B42] text-[#969DA6]">
                <th className="py-2 pr-3 font-semibold">Recurso</th>
                {payload.plans.map((plan) => (
                  <th key={plan.code} className="px-2 py-2 font-semibold">
                    <div className="text-[#F4F5F7]">{plan.name}</div>
                    <div className="text-[11px] font-bold text-[#FF9140] tabular-nums">
                      {formatMinorCurrency(plan.amountMinor, plan.currencyCode, "pt-BR")}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {payload.features.map((feat) => (
                <tr key={feat.key} className="border-b border-[#363B42]/60">
                  <td className="py-2.5 pr-3">
                    <p className="font-semibold text-[#F4F5F7]">{feat.namePt}</p>
                    <p className="text-[11px] text-[#969DA6]">{feat.descriptionPt}</p>
                  </td>
                  {payload.plans.map((plan) => {
                    const cell = payload.cells.find(
                      (c) => c.planCode === plan.code && c.featureKey === feat.key
                    );
                    const text = formatCellLabel(cell);
                    return (
                      <td
                        key={`${plan.code}-${feat.key}`}
                        data-testid={`public-cell-${plan.code}-${feat.key}`}
                        className="px-2 py-2.5 text-[#F4F5F7]"
                      >
                        <span className="inline-flex items-center gap-1">
                          {cell?.accessMode === "included" || cell?.accessMode === "unlimited" ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                          ) : cell?.accessMode === "premium" ? (
                            <Sparkles className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                          ) : cell?.accessMode === "verification_required" ? (
                            <ShieldCheck className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                          ) : cell?.accessMode === "excluded" ? (
                            <Lock className="h-3 w-3 text-[#969DA6]" aria-hidden="true" />
                          ) : null}
                          <span>{text}</span>
                        </span>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {payload.addOns.length > 0 ? (
        <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {payload.addOns.map((addon) => (
            <Card key={addon.code}>
              <CardHeader>
                <CardTitle>{addon.namePt}</CardTitle>
                <CardDescription>Complemento avulso parametrizável</CardDescription>
              </CardHeader>
              <CardContent className="text-sm font-bold text-[#FF9140] tabular-nums">
                {formatMinorCurrency(addon.amountMinor, addon.currencyCode, "pt-BR")}
              </CardContent>
            </Card>
          ))}
        </section>
      ) : null}
    </div>
  );
}
