"use client";

import { useState, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BarChart3, Coins, Eye, Menu, MessageSquare, Repeat } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { SupportedLocale } from "@automotive-platform/types";
import {
  SYNTHETIC_DASHBOARD_SERIES,
  SYNTHETIC_DEMO_VEHICLES,
  type DemoVehicleCardItem
} from "@/data/demo-showcase";
import { formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Drawer } from "@/components/ui/drawer";
import { KpiCard } from "@/components/ui/kpi-card";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/states";

const emptySubscribe = () => () => {};

export function DashboardShowcase() {
  const tDash = useTranslations("dashboard");
  const tCommon = useTranslations("common");
  const locale = useLocale() as SupportedLocale;

  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [country, setCountry] = useState<"ALL" | "BR" | "PY">("ALL");
  const [period, setPeriod] = useState<"7d" | "30d" | "90d">("7d");
  const [dataMode, setDataMode] = useState<"synthetic" | "real-empty">("synthetic");
  const [activeNav, setActiveNav] = useState<string>("overview");

  const isRealEmpty = dataMode === "real-empty";

  const filteredRows = isRealEmpty
    ? []
    : SYNTHETIC_DEMO_VEHICLES.filter((v) => (country === "ALL" ? true : v.countryCode === country));

  const chartSeries = isRealEmpty ? [] : [...SYNTHETIC_DASHBOARD_SERIES[period]];

  const columns: Array<DataTableColumn<DemoVehicleCardItem>> = [
    {
      key: "title",
      header: "Veículo (Demo)",
      sortValue: (row) => row.title,
      render: (row) => <span className="font-medium">{row.title}</span>
    },
    {
      key: "country",
      header: "País",
      sortValue: (row) => row.countryCode,
      render: (row) => <Badge>{row.countryCode}</Badge>
    },
    {
      key: "price",
      header: "Valor",
      align: "right",
      sortValue: (row) => row.amountMinor,
      render: (row) => formatMinorCurrency(row.amountMinor, row.currencyCode, locale)
    },
    {
      key: "exchange",
      header: "Permuta",
      render: (row) => (
        <Badge variant={row.acceptsExchange ? "ok" : "default"}>
          {row.acceptsExchange ? "Sim" : "Não"}
        </Badge>
      )
    }
  ];

  const sidebarItems = [
    { id: "overview", label: "Visão Geral" },
    { id: "listings", label: "Estoque / Anúncios" },
    { id: "offers", label: "Mesa de Negócios" },
    { id: "credits", label: "Créditos & Planos" }
  ] as const;

  const sidebarContent = (
    <nav aria-label={tDash("sidebarTitle")} className="space-y-1.5">
      {sidebarItems.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => {
            setActiveNav(item.id);
            setSidebarOpen(false);
          }}
          aria-current={activeNav === item.id ? "page" : undefined}
          className={`w-full rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] ${
            activeNav === item.id
              ? "bg-[#FF6B00] font-semibold text-[#121416]"
              : "bg-[#282C31] text-[#F4F5F7] hover:bg-[#30353B]"
          }`}
        >
          {item.label}
        </button>
      ))}
    </nav>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-col gap-6 lg:flex-row">
        <aside className="hidden w-60 shrink-0 self-start rounded-xl border border-[#363B42] bg-[#1C1F23] p-4 lg:block">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#969DA6]">
            {tDash("sidebarTitle")}
          </p>
          {sidebarContent}
        </aside>

        <div className="min-w-0 flex-1 space-y-6">
          <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="accent">{tDash("badge")}</Badge>
                  <Badge variant={isRealEmpty ? "default" : "synthetic"}>
                    {isRealEmpty ? tCommon("noData") : tCommon("syntheticBadge")}
                  </Badge>
                </div>
                <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">{tDash("title")}</h1>
                <p className="mt-1 max-w-2xl text-xs text-[#969DA6]">{tDash("subtitle")}</p>
              </div>

              <Button
                variant="secondary"
                size="sm"
                className="lg:hidden"
                onClick={() => setSidebarOpen(true)}
                iconLeft={<Menu className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />}
              >
                {tDash("openSidebar")}
              </Button>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 border-t border-[#363B42] pt-4 sm:grid-cols-3">
              <Select
                label="País"
                value={country}
                onChange={(e) => setCountry(e.target.value as "ALL" | "BR" | "PY")}
                options={[
                  { value: "ALL", label: "BR & PY" },
                  { value: "BR", label: "Brasil (BR)" },
                  { value: "PY", label: "Paraguay (PY)" }
                ]}
              />
              <Select
                label={tDash("periodLabel")}
                value={period}
                onChange={(e) => setPeriod(e.target.value as "7d" | "30d" | "90d")}
                options={[
                  { value: "7d", label: "7 dias" },
                  { value: "30d", label: "30 dias" },
                  { value: "90d", label: "90 dias" }
                ]}
              />
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-[#F4F5F7]">{tDash("modeLabel")}</span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant={dataMode === "synthetic" ? "primary" : "secondary"}
                    onClick={() => setDataMode("synthetic")}
                    data-testid="dashboard-mode-synthetic"
                  >
                    {tDash("modeSynthetic")}
                  </Button>
                  <Button
                    size="sm"
                    variant={dataMode === "real-empty" ? "primary" : "secondary"}
                    onClick={() => setDataMode("real-empty")}
                    data-testid="dashboard-mode-empty"
                  >
                    {tDash("modeRealEmpty")}
                  </Button>
                </div>
              </div>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label={tDash("kpiImpressions")}
              value={isRealEmpty ? null : country === "BR" ? 2140 : country === "PY" ? 1890 : 4190}
              noDataLabel={tCommon("noData")}
              isSynthetic={!isRealEmpty}
              syntheticLabel={tCommon("syntheticBadge")}
              icon={<Eye className="h-4 w-4" aria-hidden="true" />}
            />
            <KpiCard
              label={tDash("kpiContacts")}
              value={isRealEmpty ? null : country === "BR" ? 112 : country === "PY" ? 92 : 204}
              noDataLabel={tCommon("noData")}
              isSynthetic={!isRealEmpty}
              syntheticLabel={tCommon("syntheticBadge")}
              icon={<MessageSquare className="h-4 w-4" aria-hidden="true" />}
            />
            <KpiCard
              label={tDash("kpiOffers")}
              value={isRealEmpty ? null : 19}
              noDataLabel={tCommon("noData")}
              isSynthetic={!isRealEmpty}
              syntheticLabel={tCommon("syntheticBadge")}
              icon={<Repeat className="h-4 w-4" aria-hidden="true" />}
            />
            <KpiCard
              label={tDash("kpiCredits")}
              value={isRealEmpty ? null : 240}
              noDataLabel={tCommon("noData")}
              isSynthetic={!isRealEmpty}
              syntheticLabel={tCommon("syntheticBadge")}
              icon={<Coins className="h-4 w-4" aria-hidden="true" />}
            />
          </section>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                {tDash("chartTitle")}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isRealEmpty ? (
                <EmptyState
                  title={tCommon("noData")}
                  description={tDash("chartEmptyNotice")}
                  actionLabel={tDash("modeSynthetic")}
                  onAction={() => setDataMode("synthetic")}
                />
              ) : (
                <div className="h-72 w-full min-w-0 overflow-hidden" data-testid="dashboard-chart-container">
                  {isClient ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartSeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#363B42" />
                        <XAxis dataKey="day" stroke="#969DA6" fontSize={12} />
                        <YAxis stroke="#969DA6" fontSize={12} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: "#1C1F23",
                            borderColor: "#363B42",
                            color: "#F4F5F7"
                          }}
                        />
                        <Bar dataKey="impressions" fill="#969DA6" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="contacts" fill="#FF6B00" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : null}
                </div>
              )}
            </CardContent>
          </Card>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-[#F4F5F7]">{tDash("tableTitle")}</h2>
            <DataTable
              rows={filteredRows}
              columns={columns}
              getRowKey={(row) => row.id}
              emptyTitle={tCommon("noData")}
              emptyDescription={tDash("chartEmptyNotice")}
              searchFilter={(row, q) => row.title.toLowerCase().includes(q)}
            />
          </section>
        </div>
      </div>

      <Drawer
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        title={tDash("sidebarTitle")}
        closeLabel={tCommon("close")}
      >
        {sidebarContent}
      </Drawer>
    </div>
  );
}
