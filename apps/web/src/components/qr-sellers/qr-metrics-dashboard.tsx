"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, BarChart3, QrCode, Sparkles, TrendingUp, Users } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiCard } from "@/components/ui/kpi-card";
import type { AiCommercialOpportunityItem, StoreQrMetricsDashboardPayload } from "./types";

export function QrMetricsDashboard({ organizationId }: { organizationId: string }) {
  const [dashboard, setDashboard] = useState<StoreQrMetricsDashboardPayload | null>(null);
  const [loadedOrgId, setLoadedOrgId] = useState<string | null>(null);
  const [aiItems, setAiItems] = useState<AiCommercialOpportunityItem[]>([]);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const loading = loadedOrgId !== organizationId;

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/qr-metrics/organizations/${encodeURIComponent(organizationId)}/store`, {
      cache: "no-store"
    })
      .then((res) => (res.ok ? (res.json() as Promise<StoreQrMetricsDashboardPayload>) : null))
      .then((data) => {
        if (!cancelled) {
          setDashboard(data);
          setLoadedOrgId(organizationId);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadedOrgId(organizationId);
      });
    return () => {
      cancelled = true;
    };
  }, [organizationId]);

  async function handleRunAiOpportunities() {
    setAiBusy(true);
    setAiNotice(null);
    try {
      const res = await fetch(
        `/api/qr-metrics/organizations/${encodeURIComponent(organizationId)}/ai-opportunities/scan`,
        { method: "POST" }
      );
      const body = (await res.json().catch(() => null)) as {
        recommendations?: AiCommercialOpportunityItem[];
        disclaimer?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok) {
        setAiNotice(
          body?.detail?.message ??
            "Recurso exclusivo para planos com direito Premium ativo."
        );
        return;
      }
      setAiItems(body?.recommendations ?? []);
      setAiNotice(
        body?.disclaimer ??
          "Análise consultiva concluída sem alterações automáticas de preço ou vendedor."
      );
    } finally {
      setAiBusy(false);
    }
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="py-8 text-xs text-[#969DA6]">
          Carregando inteligência QR Code e indicadores da equipe comercial...
        </CardContent>
      </Card>
    );
  }

  if (!dashboard) {
    return (
      <Card>
        <CardContent className="py-8 text-xs text-[#969DA6]">
          Não foi possível carregar os indicadores QR da loja.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6" data-testid="qr-metrics-dashboard">
      <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
        {dashboard.qrPhysicalDisclaimer}
      </div>

      {/* KPIs Principais */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Acessos via QR Code"
          value={String(dashboard.totalQrViews)}
          noDataLabel="0"
          deltaLabel="Leituras válidas (bots filtrados)"
          icon={<QrCode className="h-4 w-4" aria-hidden="true" />}
        />
        <KpiCard
          label="Sessões QR Distintas (Est.)"
          value={String(dashboard.estimatedDistinctQrSessions)}
          noDataLabel="0"
          deltaLabel="Estimativa física (pode incluir compartilhamento)"
          icon={<Users className="h-4 w-4" aria-hidden="true" />}
        />
        <KpiCard
          label="Acessos Digitais"
          value={String(dashboard.totalDigitalViews)}
          noDataLabel="0"
          deltaLabel="Busca interna, links e redes"
          icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
        />
        <KpiCard
          label="Alto Interesse / Baixa Conv."
          value={String(dashboard.highInterestLowConversion.length)}
          noDataLabel="0"
          deltaLabel="Veículos para revisão comercial"
          icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
        />
      </div>

      {/* Gráficos: Horários de Pico QR vs Digital */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
              Horários de Incidência — QR vs Digital (UTC)
            </CardTitle>
            <CardDescription>
              Comparativo por hora do dia para planejamento de escala da equipe na loja.
            </CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dashboard.hourlyQrDistribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#363B42" />
                <XAxis dataKey="hourUtc" stroke="#969DA6" fontSize={11} />
                <YAxis stroke="#969DA6" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#1C1F23",
                    borderColor: "#363B42",
                    color: "#F4F5F7"
                  }}
                />
                <Bar dataKey="qrViews" name="QR Code" fill="#FF6B00" radius={[3, 3, 0, 0]} />
                <Bar dataKey="digitalViews" name="Digital" fill="#3B82F6" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Conversão por Origem de Acesso</CardTitle>
            <CardDescription>
              Cliques em WhatsApp representam intenção de contato, não venda concluída.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {dashboard.conversionBySource.length === 0 ? (
              <p className="text-xs text-[#969DA6]">Ainda sem eventos registrados.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#363B42] text-[#969DA6]">
                    <tr>
                      <th className="py-2">Origem</th>
                      <th className="py-2">Visualizações</th>
                      <th className="py-2">WhatsApp</th>
                      <th className="py-2">Leads</th>
                      <th className="py-2">Conv.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#363B42]">
                    {dashboard.conversionBySource.map((row) => (
                      <tr key={row.source}>
                        <td className="py-2 font-medium text-[#F4F5F7]">{row.source}</td>
                        <td className="py-2 tabular-nums">{row.views}</td>
                        <td className="py-2 tabular-nums">{row.whatsappClicks}</td>
                        <td className="py-2 tabular-nums">{row.qualifiedLeads}</td>
                        <td className="py-2 tabular-nums">{row.conversionRatePct}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Desempenho por Vendedor e por Filial */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle className="text-base">Desempenho Comercial por Vendedor</CardTitle>
            <CardDescription>
              Atribuição preservada no momento do evento mesmo após transferências.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            {dashboard.sellerPerformance.length === 0 ? (
              <p className="text-xs text-[#969DA6]">Nenhum vendedor cadastrado.</p>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#363B42] text-[#969DA6]">
                  <tr>
                    <th className="py-2">Vendedor</th>
                    <th className="py-2">Ativos</th>
                    <th className="py-2">Vendidos</th>
                    <th className="py-2">Ticket Médio</th>
                    <th className="py-2">Views (QR)</th>
                    <th className="py-2">Contatos</th>
                    <th className="py-2">Conv.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#363B42]">
                  {dashboard.sellerPerformance.map((sp) => (
                    <tr key={sp.sellerId}>
                      <td className="py-2 font-medium text-[#F4F5F7]">
                        {sp.displayName}{" "}
                        {sp.status === "inactive" ? (
                          <Badge variant="default">Inativo</Badge>
                        ) : null}
                      </td>
                      <td className="py-2 tabular-nums">{sp.activeListingsCount}</td>
                      <td className="py-2 tabular-nums">{sp.soldCount}</td>
                      <td className="py-2 tabular-nums">
                        {sp.averageTicketMinor !== null
                          ? formatMinorCurrency(sp.averageTicketMinor, sp.currencyCode, "pt-BR")
                          : "—"}
                      </td>
                      <td className="py-2 tabular-nums">
                        {sp.totalViews} ({sp.qrViews})
                      </td>
                      <td className="py-2 tabular-nums">{sp.contactIntentsCount}</td>
                      <td className="py-2 tabular-nums">{sp.commercialConversionRatePct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="text-base">Desempenho por Filial</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {dashboard.branchPerformance.map((bp) => (
              <div
                key={bp.branchId ?? bp.branchName}
                className="rounded-lg border border-[#363B42] bg-[#282C31] p-3"
              >
                <p className="font-semibold text-[#F4F5F7]">{bp.branchName}</p>
                <p className="mt-1 text-[#969DA6]">
                  Ativos: <strong>{bp.activeListings}</strong> • QR:{" "}
                  <strong>{bp.qrViews}</strong> • Contatos: <strong>{bp.whatsappClicks}</strong>{" "}
                  • Vendas: <strong>{bp.soldCount}</strong>
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Agente IA Premium de Oportunidades QR & Estoque */}
      <Card className="border-[#FF6B00]/40">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Badge variant="accent">Premium AI Agent</Badge>
              <CardTitle className="mt-1 flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                Radar de Oportunidades Comerciais (QR & Estoque)
              </CardTitle>
              <CardDescription>
                Recomendações fundamentadas em acessos QR, contatos e permanência em pátio — sem
                execução automática sem autorização humana.
              </CardDescription>
            </div>
            <Button
              type="button"
              onClick={() => void handleRunAiOpportunities()}
              disabled={aiBusy}
              data-testid="qr-ai-scan-btn"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {aiBusy ? "Analisando..." : "Executar Análise IA"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {aiNotice ? (
            <p className="rounded-lg border border-[#363B42] bg-[#282C31] px-3 py-2 text-xs text-[#F4F5F7]">
              {aiNotice}
            </p>
          ) : null}
          {aiItems.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {aiItems.map((rec) => (
                <div
                  key={rec.id}
                  className="rounded-lg border border-[#363B42] bg-[#282C31] p-3 text-xs"
                >
                  <p className="font-semibold text-[#FF9140]">{rec.title}</p>
                  <p className="mt-1 text-[#F4F5F7]">{rec.recommendationBody}</p>
                  <p className="mt-2 text-[11px] text-[#969DA6]">
                    Aprovação humana obrigatória • Dados: {JSON.stringify(rec.evidenceMetrics)}
                  </p>
                </div>
              ))}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
