"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { AlertCircle, CheckCircle2, Layers, Sparkles } from "lucide-react";
import { colors, contrastRatio, meetsWcagAA } from "@automotive-platform/design-tokens";
import type { SupportedLocale } from "@automotive-platform/types";
import { SYNTHETIC_DEMO_VEHICLES } from "@/data/demo-showcase";
import { formatMinorCurrency } from "@/lib/format";
import { useFavorites } from "@/components/favorites-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { Drawer } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { KpiCard } from "@/components/ui/kpi-card";
import { Select } from "@/components/ui/select";
import { EmptyState, ErrorState, SkeletonCard } from "@/components/ui/states";
import { Tabs } from "@/components/ui/tabs";
import { VehicleCard } from "@/components/ui/vehicle-card";

interface TokenAuditRow {
  token: string;
  hex: string;
  pairedWith: string;
  ratio: number;
  passesAA: boolean;
}

const TOKEN_AUDIT_ROWS: readonly TokenAuditRow[] = [
  {
    token: "--ap-bg-canvas",
    hex: colors.background,
    pairedWith: colors.textPrimary,
    ratio: contrastRatio(colors.textPrimary, colors.background),
    passesAA: meetsWcagAA(colors.textPrimary, colors.background)
  },
  {
    token: "--ap-bg-nav",
    hex: colors.navigation,
    pairedWith: colors.textPrimary,
    ratio: contrastRatio(colors.textPrimary, colors.navigation),
    passesAA: meetsWcagAA(colors.textPrimary, colors.navigation)
  },
  {
    token: "--ap-bg-card",
    hex: colors.card,
    pairedWith: colors.textPrimary,
    ratio: contrastRatio(colors.textPrimary, colors.card),
    passesAA: meetsWcagAA(colors.textPrimary, colors.card)
  },
  {
    token: "--ap-text-secondary",
    hex: colors.textSecondary,
    pairedWith: colors.card,
    ratio: contrastRatio(colors.textSecondary, colors.card),
    passesAA: meetsWcagAA(colors.textSecondary, colors.card)
  },
  {
    token: "--ap-accent-action",
    hex: colors.action,
    pairedWith: colors.actionForeground,
    ratio: contrastRatio(colors.actionForeground, colors.action),
    passesAA: meetsWcagAA(colors.actionForeground, colors.action)
  },
  {
    token: "--ap-accent-highlight",
    hex: colors.actionHover,
    pairedWith: colors.background,
    ratio: contrastRatio(colors.actionHover, colors.background),
    passesAA: meetsWcagAA(colors.actionHover, colors.background)
  }
];

export function DesignSystemShowcase() {
  const t = useTranslations("designSystem");
  const tCommon = useTranslations("common");
  const tHome = useTranslations("home");
  const locale = useLocale() as SupportedLocale;
  const { isFavorite, toggleFavorite } = useFavorites();

  const [modalOpen, setModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [sampleInput, setSampleInput] = useState("");
  const [sampleCurrency, setSampleCurrency] = useState("BRL");
  const [consentChecked, setConsentChecked] = useState(true);
  const [retryCount, setRetryCount] = useState(0);

  const columns: Array<DataTableColumn<TokenAuditRow>> = [
    {
      key: "token",
      header: "Token",
      sortValue: (row) => row.token,
      render: (row) => <span className="font-mono text-xs">{row.token}</span>
    },
    {
      key: "hex",
      header: "Hex",
      render: (row) => (
        <span className="inline-flex items-center gap-2 font-mono text-xs">
          <span
            className="inline-block h-4 w-4 rounded border border-[#454C55]"
            style={{ backgroundColor: row.hex }}
            aria-hidden="true"
          />
          {row.hex}
        </span>
      )
    },
    {
      key: "ratio",
      header: "WCAG Ratio",
      align: "right",
      sortValue: (row) => row.ratio,
      render: (row) => <span className="font-mono text-xs">{row.ratio.toFixed(2)}:1</span>
    },
    {
      key: "passesAA",
      header: "WCAG AA",
      render: (row) => (
        <Badge variant={row.passesAA ? "ok" : "error"}>
          {row.passesAA ? t("wcagPass") : "Fail"}
        </Badge>
      )
    }
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6">
      <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="accent">{t("badge")}</Badge>
          <Badge variant="synthetic">{tCommon("syntheticBadge")}</Badge>
        </div>
        <h1 className="mt-3 text-2xl font-bold text-[#F4F5F7] sm:text-3xl">{t("title")}</h1>
        <p className="mt-2 max-w-3xl text-sm text-[#969DA6]">{t("subtitle")}</p>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-[#F4F5F7]">{t("tokensTitle")}</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {TOKEN_AUDIT_ROWS.map((item) => (
            <Card key={item.token}>
              <CardHeader className="flex flex-row items-center justify-between gap-3">
                <div>
                  <CardTitle className="font-mono text-sm">{item.token}</CardTitle>
                  <CardDescription className="font-mono">{item.hex}</CardDescription>
                </div>
                <span
                  className="h-10 w-10 shrink-0 rounded-lg border border-[#454C55]"
                  style={{ backgroundColor: item.hex }}
                  aria-hidden="true"
                />
              </CardHeader>
              <CardContent className="flex items-center justify-between text-xs">
                <span className="text-[#969DA6] tabular-nums">
                  Contrast vs {item.pairedWith}:{" "}
                  <strong className="text-[#F4F5F7]">{item.ratio.toFixed(2)}:1</strong>
                </span>
                <Badge variant={item.passesAA ? "ok" : "error"}>{t("wcagPass")}</Badge>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-[#F4F5F7]">{t("componentsTitle")}</h2>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => setModalOpen(true)}
              data-testid="ds-open-modal-btn"
            >
              {t("openModalButton")}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setDrawerOpen(true)}
              data-testid="ds-open-drawer-btn"
            >
              {t("openDrawerButton")}
            </Button>
          </div>
        </div>

        <Card>
          <CardContent className="pt-5">
            <Tabs
              ariaLabel={t("tabsTitle")}
              items={[
                {
                  id: "buttons",
                  label: t("tabButtons"),
                  content: (
                    <div className="space-y-5">
                      <div className="flex flex-wrap gap-2">
                        <Button variant="primary">Primary Action</Button>
                        <Button variant="secondary">Secondary</Button>
                        <Button variant="outline">Outline</Button>
                        <Button variant="ghost">Ghost</Button>
                        <Button variant="danger">Danger</Button>
                        <Button variant="primary" loading>
                          Loading
                        </Button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Badge variant="default">Default</Badge>
                        <Badge variant="accent">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          Accent
                        </Badge>
                        <Badge variant="ok">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          OK
                        </Badge>
                        <Badge variant="warning">Warning</Badge>
                        <Badge variant="error">
                          <AlertCircle className="h-3 w-3" aria-hidden="true" />
                          Error
                        </Badge>
                        <Badge variant="synthetic">{tCommon("syntheticBadge")}</Badge>
                      </div>
                    </div>
                  )
                },
                {
                  id: "forms",
                  label: t("tabForms"),
                  content: (
                    <div className="grid max-w-2xl grid-cols-1 gap-4 sm:grid-cols-2">
                      <Input
                        label={t("sampleInputLabel")}
                        value={sampleInput}
                        onChange={(e) => setSampleInput(e.target.value)}
                        placeholder="ABC1D23"
                        error={sampleInput.length > 0 && sampleInput.length < 4 ? t("sampleInputError") : undefined}
                      />
                      <Select
                        label={t("sampleSelectLabel")}
                        value={sampleCurrency}
                        onChange={(e) => setSampleCurrency(e.target.value)}
                        options={[
                          { value: "BRL", label: formatMinorCurrency(10000000, "BRL", locale) },
                          { value: "PYG", label: formatMinorCurrency(185000000, "PYG", locale) },
                          { value: "USD", label: formatMinorCurrency(3500000, "USD", locale) }
                        ]}
                      />
                      <div className="sm:col-span-2">
                        <Checkbox
                          label={t("sampleCheckboxLabel")}
                          checked={consentChecked}
                          onChange={(e) => setConsentChecked(e.target.checked)}
                        />
                      </div>
                    </div>
                  )
                },
                {
                  id: "states",
                  label: t("tabStates"),
                  content: (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                      <SkeletonCard />
                      <EmptyState
                        title={tHome("emptyTitle")}
                        description={tHome("emptyDescription")}
                      />
                      <ErrorState
                        title={t("errorStateTitle")}
                        description={`${t("errorStateDescription")} (retries: ${retryCount})`}
                        retryLabel={tCommon("retry")}
                        onRetry={() => setRetryCount((c) => c + 1)}
                      />
                    </div>
                  )
                }
              ]}
            />
          </CardContent>
        </Card>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-4">
          <KpiCard
            label="Sample KPI (BRL)"
            value={formatMinorCurrency(21490000, "BRL", locale)}
            noDataLabel={tCommon("noData")}
            isSynthetic
            syntheticLabel={tCommon("syntheticBadge")}
            icon={<Layers className="h-4 w-4" aria-hidden="true" />}
          />
          <KpiCard
            label="Real KPI (Empty State)"
            value={null}
            noDataLabel={tCommon("noData")}
          />
          <VehicleCard
            vehicle={SYNTHETIC_DEMO_VEHICLES[0]!}
            locale={locale}
            isFavorite={isFavorite(SYNTHETIC_DEMO_VEHICLES[0]!.id)}
            onToggleFavorite={toggleFavorite}
            onQuickView={() => setModalOpen(true)}
            labels={{
              syntheticBadge: tCommon("syntheticBadge"),
              acceptsExchange: tHome("acceptsExchange"),
              directSale: tHome("directSale"),
              matchScore: tHome("matchScore"),
              favoriteAdd: tHome("favoriteAdd"),
              favoriteRemove: tHome("favoriteRemove"),
              quickView: tHome("quickView")
            }}
          />
        </div>

        <div className="lg:col-span-2">
          <h2 className="mb-3 text-lg font-semibold text-[#F4F5F7]">{t("tableTitle")}</h2>
          <DataTable
            rows={TOKEN_AUDIT_ROWS}
            columns={columns}
            getRowKey={(row) => row.token}
            searchFilter={(row, q) => row.token.toLowerCase().includes(q) || row.hex.toLowerCase().includes(q)}
          />
        </div>
      </section>

      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t("modalTitle")}
        description={t("modalBody")}
        closeLabel={tCommon("close")}
      >
        <div className="flex justify-end">
          <Button variant="primary" size="sm" onClick={() => setModalOpen(false)}>
            {tCommon("close")}
          </Button>
        </div>
      </Dialog>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={t("drawerTitle")}
        side="right"
        closeLabel={tCommon("close")}
      >
        <p className="text-sm text-[#969DA6]">{t("drawerBody")}</p>
      </Drawer>
    </div>
  );
}
