"use client";

import { AlertTriangle, Gauge } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import type { AutoReportDataset } from "@/components/autoreport/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface OdometerChartCardProps {
  odometerAnalysis?: AutoReportDataset["odometerAnalysis"];
  fallbackRecords: NonNullable<AutoReportDataset["odometerRecords"]>;
}

export function OdometerChartCard({ odometerAnalysis, fallbackRecords }: OdometerChartCardProps) {
  const points =
    odometerAnalysis?.points ??
    fallbackRecords.map((r) => ({
      date: r.recordedAt.slice(0, 10),
      recordedAt: r.recordedAt,
      readingKm: r.readingKm,
      rawValue: r.rawValue,
      originalUnit: r.originalUnit,
      evidenceLevel: r.evidenceLevel,
      sourceLabel: r.sourceLabel,
      deltaKm: null,
      deltaDays: null,
      annualizedKmPerYear: null,
      divergenceFlag: r.rollbackReviewFlagged,
      dropKm: null,
      gapFlag: false,
      statusLabel: r.rollbackReviewFlagged ? "Divergência a esclarecer" : "Consistente"
    }));

  const divergences = odometerAnalysis?.divergences ?? [];

  return (
    <Card
      id="section-odometer"
      data-testid="odometer-chart-card"
      className="border-[#363B42] bg-[#191C21]"
    >
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Gauge className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
            Evolução e Divergência de Quilometragem
          </CardTitle>
          {odometerAnalysis?.hasDivergence ? (
            <Badge variant="warning">
              <AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" />
              Divergência a esclarecer
            </Badge>
          ) : points.length > 0 ? (
            <Badge variant="ok">Trajetória consistente</Badge>
          ) : null}
        </div>
        <CardDescription>
          {odometerAnalysis?.notice ??
            "Leituras registradas até a data de corte sem interpolação de períodos desconhecidos."}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {divergences.length > 0 ? (
          <div className="space-y-1.5 rounded-lg border border-amber-500/40 bg-amber-950/20 p-3 text-xs text-amber-200">
            {divergences.map((div, idx) => (
              <p key={`${div.recordedAt}-${idx}`} className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  <strong>{div.recordedAt}:</strong> {div.message}
                </span>
              </p>
            ))}
          </div>
        ) : null}

        {points.length > 0 ? (
          <div className="h-64 w-full min-w-0 rounded-xl border border-[#363B42] bg-[#141619] p-3">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <LineChart data={points} margin={{ top: 10, right: 16, left: 6, bottom: 5 }}>
                <CartesianGrid stroke="#292D33" strokeDasharray="3 3" />
                <XAxis dataKey="date" stroke="#A7ADB7" fontSize={11} />
                <YAxis
                  stroke="#A7ADB7"
                  fontSize={11}
                  tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#181B20",
                    border: "1px solid #41464F",
                    borderRadius: "8px",
                    fontSize: "12px",
                    color: "#F3F4F6"
                  }}
                  formatter={(value) => [
                    `${Number(value).toLocaleString("pt-BR")} km`,
                    "Leitura"
                  ]}
                />
                <Line
                  type="monotone"
                  dataKey="readingKm"
                  stroke="#F97316"
                  strokeWidth={2.5}
                  dot={(props) => {
                    const { cx, cy, payload, index } = props;
                    if (cx === undefined || cy === undefined) return <g key={`empty-${index}`} />;
                    const isDiv = Boolean(payload?.divergenceFlag);
                    return (
                      <circle
                        key={`dot-${index}`}
                        cx={cx}
                        cy={cy}
                        r={isDiv ? 6 : 4}
                        fill={isDiv ? "#E05A50" : "#F97316"}
                        stroke="#141619"
                        strokeWidth={1.5}
                      />
                    );
                  }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <p className="text-xs text-[#939BA3]">Sem leituras registradas até a data de corte.</p>
        )}

        {points.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#363B42] text-[#A7ADB7]">
                <tr>
                  <th className="py-2 pr-3">Data</th>
                  <th className="py-2 pr-3">Leitura</th>
                  <th className="py-2 pr-3">Evidência</th>
                  <th className="py-2 pr-3">Fonte</th>
                  <th className="py-2">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2C3138]">
                {points.map((pt, idx) => (
                  <tr key={`${pt.recordedAt}-${idx}`}>
                    <td className="py-2 pr-3">{pt.date}</td>
                    <td className="py-2 pr-3 font-semibold text-[#F3F4F6]">
                      {pt.readingKm.toLocaleString("pt-BR")} km
                    </td>
                    <td className="py-2 pr-3">{pt.evidenceLevel}</td>
                    <td className="py-2 pr-3">{pt.sourceLabel}</td>
                    <td className="py-2">
                      {pt.divergenceFlag ? (
                        <Badge variant="warning">Divergência a esclarecer</Badge>
                      ) : (
                        <Badge variant="ok">Consistente</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
