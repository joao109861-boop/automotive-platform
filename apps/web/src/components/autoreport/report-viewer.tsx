"use client";

import Link from "next/link";
import {
  ArrowLeft,
  ClipboardCheck,
  Download,
  FileText,
  Info,
  ShieldCheck,
  Store,
  Wrench
} from "lucide-react";
import { AutoTrustScoreCard } from "@/components/autoreport/autotrust-score-card";
import { CostForecastCard } from "@/components/autoreport/cost-forecast-card";
import { DamageTopViewMap } from "@/components/autoreport/damage-topview-map";
import { NegotiationSimulator } from "@/components/autoreport/negotiation-simulator";
import { OdometerChartCard } from "@/components/autoreport/odometer-chart-card";
import { PriceHistoryCard } from "@/components/autoreport/price-history-card";
import type { AutoReportDetail } from "@/components/autoreport/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface ReportViewerProps {
  report: AutoReportDetail;
}

export function ReportViewer({ report }: ReportViewerProps) {
  const ds = report.dataset;
  const cov = ds.coverage ?? {};
  const odos = ds.odometerRecords ?? [];
  const passages = ds.passages ?? [];
  const photos = ds.photoHistory ?? [];
  const photoComparisons = ds.photoComparisons ?? [];
  const damages = ds.damages ?? [];
  const maints = ds.maintenanceRecords ?? [];
  const insps = ds.inspections ?? [];
  const docs = ds.documentsSummary ?? [];

  const navItems = [
    ds.autoTrust ? { href: "#section-autotrust", label: "AutoTrust" } : null,
    { href: "#section-odometer", label: "Quilometragem" },
    { href: "#section-damages", label: "Mapa & Fotos" },
    { href: "#section-passages", label: "Passagens" },
    { href: "#section-maintenance", label: "Manutenções" },
    { href: "#section-inspections", label: "Inspeções" },
    ds.priceAnalysis ? { href: "#section-prices", label: "Preços" } : null,
    ds.costForecast ? { href: "#section-costs", label: "Custos" } : null,
    ds.negotiationContext ? { href: "#section-negotiation", label: "Simulador" } : null
  ].filter(Boolean) as Array<{ href: string; label: string }>;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6" data-testid="autoreport-viewer">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/app/reports"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FF8426] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Voltar para Meus Relatórios
        </Link>
        <a
          href={`/api/autoreport/reports/${encodeURIComponent(report.id)}/pdf`}
          data-testid="autoreport-download-pdf-btn"
        >
          <Button variant="primary" size="sm">
            <Download className="h-4 w-4" aria-hidden="true" />
            Baixar PDF A4
          </Button>
        </a>
      </div>

      {/* Cabeçalho técnico */}
      <section className="rounded-2xl border border-[#363B42] bg-[#181B20] p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default" className="font-mono">
                {report.reportCode}
              </Badge>
              <Badge variant="default">v{report.versionNumber} · Snapshot congelado</Badge>
              {report.sponsoredBySeller ? (
                <Badge variant="ok" data-testid="report-sponsored-badge">
                  <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                  Oferecido pelo vendedor
                </Badge>
              ) : null}
            </div>
            <h1 className="text-2xl font-bold text-[#F3F4F6]">
              {report.vehicleSummary.vehicleLabel || "Relatório Veicular"}
            </h1>
            <p className="text-xs text-[#A7ADB7]">
              VIN/Chassi (mascarado): <strong>{report.maskedIdentifier}</strong> · Ano fab/mod:{" "}
              <strong>
                {report.vehicleSummary.manufactureYear ?? "—"}/
                {report.vehicleSummary.modelYear ?? "—"}
              </strong>{" "}
              · Data de corte: <strong>{report.cutoffAt.slice(0, 10)}</strong>
            </p>
          </div>
          <div className="rounded-lg border border-[#363B42] bg-[#25292F] px-3 py-2 text-right text-[11px] text-[#A7ADB7]">
            <p>Token de autenticidade</p>
            <p className="font-mono text-[#F3F4F6]">{report.authenticityToken}</p>
          </div>
        </div>

        {report.hasNewerEvents ? (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-950/20 px-3 py-2 text-xs text-amber-200">
            <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Existem <strong>{report.newerEventsCount}</strong> novo(s) registro(s) após a data de
              corte. Esta versão comprada/emitida permanece congelada para auditoria.
            </span>
          </div>
        ) : null}

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {[
            { label: "Odômetro", val: cov.odometerCount ?? odos.length },
            { label: "Passagens", val: cov.passagesCount ?? passages.length },
            { label: "Fotos", val: cov.photosCount ?? photos.length },
            { label: "Avarias", val: cov.damagesCount ?? damages.length },
            { label: "Manutenções", val: cov.maintenanceCount ?? maints.length },
            { label: "Inspeções", val: cov.inspectionsCount ?? insps.length },
            { label: "Comprovantes", val: cov.documentsCount ?? docs.length }
          ].map((m) => (
            <div
              key={m.label}
              className="rounded-lg border border-[#363B42] bg-[#25292F] p-3 text-center"
            >
              <p className="text-lg font-bold text-[#FF8426]">{m.val}</p>
              <p className="text-[11px] text-[#A7ADB7]">{m.label}</p>
            </div>
          ))}
        </div>

        {/* Navegação rápida por âncoras */}
        <nav aria-label="Seções do relatório" className="mt-5 flex flex-wrap gap-2 border-t border-[#363B42] pt-4">
          {navItems.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="rounded-full border border-[#363B42] bg-[#25292F] px-3 py-1 text-xs font-medium text-[#D1D5DB] transition hover:border-[#F97316] hover:text-[#FF8426]"
            >
              {item.label}
            </a>
          ))}
        </nav>
      </section>

      {/* Tela 7 — AutoTrust Score */}
      {ds.autoTrust ? <AutoTrustScoreCard autoTrust={ds.autoTrust} /> : null}

      {/* Tela 3.1 — Evolução e Divergência de Quilometragem */}
      <OdometerChartCard odometerAnalysis={ds.odometerAnalysis} fallbackRecords={odos} />

      {/* Telas 3.2 & 3.3 — Mapa Top-View de Avarias + Comparação Fotográfica + Galeria */}
      <DamageTopViewMap
        reportId={report.id}
        damages={damages}
        comparisons={photoComparisons}
        photos={photos}
        inspectionsCount={insps.length}
      />

      {/* Tela 3.4 — Passagens Comerciais */}
      <Card id="section-passages" className="border-[#363B42] bg-[#191C21]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Store className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
            Passagens Comerciais e Anúncios (Anonimizados)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {passages.length === 0 ? (
            <p className="text-xs text-[#939BA3]">Sem passagens comerciais registradas.</p>
          ) : (
            passages.map((p, idx) => (
              <div
                key={`${p.startedAt}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#25292F] px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-[#F3F4F6]">{p.passageType}</span> ·{" "}
                  <span className="text-[#A7ADB7]">{p.regionGeneralized || p.countryCode}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#A7ADB7]">
                  <span>
                    {p.startedAt.slice(0, 10)} → {p.endedAt ? p.endedAt.slice(0, 10) : "Ativo"}
                  </span>
                  <Badge variant="default">{p.evidenceLevel}</Badge>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Tela 3.5 — Manutenções e Comprovantes */}
      <Card id="section-maintenance" className="border-[#363B42] bg-[#191C21]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Wrench className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
            Manutenções, Revisões e Comprovantes
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          {maints.length === 0 && docs.length === 0 ? (
            <p className="text-[#939BA3]">
              Sem registros de manutenção ou comprovantes anexados.
            </p>
          ) : null}
          {maints.map((m, idx) => (
            <div
              key={`${m.performedAt}-${idx}`}
              className="rounded-lg border border-[#363B42] bg-[#25292F] p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#F3F4F6]">{m.title}</span>
                <span className="text-[#939BA3]">{m.performedAt.slice(0, 10)}</span>
              </div>
              {m.notes ? <p className="mt-1 text-[#A7ADB7]">{m.notes}</p> : null}
            </div>
          ))}
          {docs.length > 0 ? (
            <div className="space-y-1.5 border-t border-[#363B42] pt-3">
              <p className="flex items-center gap-1.5 font-semibold text-[#F3F4F6]">
                <FileText className="h-3.5 w-3.5 text-[#FF8426]" aria-hidden="true" />
                {docs.length} documento(s) / comprovante(s) anexado(s)
              </p>
              <div className="flex flex-wrap gap-2">
                {docs.map((doc, idx) => (
                  <Badge key={`${doc.createdAt}-${idx}`} variant="default">
                    {doc.documentCategory} · {doc.createdAt.slice(0, 10)}
                  </Badge>
                ))}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Inspeções técnicas */}
      <Card id="section-inspections" className="border-[#363B42] bg-[#191C21]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ClipboardCheck className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
            Inspeções Técnicas e Medições
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          {insps.length === 0 ? (
            <p className="text-[#939BA3]">Sem inspeções técnicas registradas.</p>
          ) : (
            insps.map((insp, idx) => (
              <div
                key={`${insp.performedAt}-${idx}`}
                className="space-y-1.5 rounded-lg border border-[#363B42] bg-[#25292F] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#F3F4F6]">{insp.inspectionType}</span>
                  <span className="text-[#939BA3]">{insp.performedAt.slice(0, 10)}</span>
                </div>
                <p className="text-[#D1D5DB]">{insp.summary}</p>
                {insp.measurements && insp.measurements.length > 0 ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {insp.measurements.map((m, mi) => (
                      <Badge key={`${m.componentKey}-${mi}`} variant="default">
                        {m.componentKey}: {m.measuredValue} {m.unit}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Tela 5 — Histórico de Preços e Comparativo */}
      {ds.priceAnalysis ? <PriceHistoryCard priceAnalysis={ds.priceAnalysis} /> : null}

      {/* Tela 4 — Previsão de Gastos Pós-Compra */}
      {ds.costForecast ? <CostForecastCard forecast={ds.costForecast} /> : null}

      {/* Tela 6 — Simulador de Negociação Assistida */}
      {ds.negotiationContext ? <NegotiationSimulator context={ds.negotiationContext} /> : null}

      {/* Aviso legal e metodologia */}
      <p className="rounded-xl border border-[#363B42] bg-[#181B20] p-4 text-xs text-[#939BA3]">
        <strong>Metodologia &amp; Limitações:</strong> {report.disclaimer} Pipeline{" "}
        <span className="font-mono">{report.pipelineVersion}</span>.
      </p>
    </div>
  );
}
