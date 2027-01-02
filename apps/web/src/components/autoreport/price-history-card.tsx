"use client";

import { ChartLine } from "lucide-react";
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
import { formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface PriceHistoryCardProps {
  priceAnalysis: NonNullable<AutoReportDataset["priceAnalysis"]>;
}

export function PriceHistoryCard({ priceAnalysis }: PriceHistoryCardProps) {
  const cur = (priceAnalysis.currencyCode as "BRL" | "PYG" | "USD") || "BRL";
  const comp = priceAnalysis.marketComparison;

  return (
    <Card
      id="section-prices"
      data-testid="price-history-card"
      className="border-[#363B42] bg-[#191C21]"
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ChartLine className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
          Histórico de Preços e Comparativo de Mercado
        </CardTitle>
        <CardDescription>
          Série em moeda única ({cur}). Separa preços pedidos públicos de propostas privadas.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-[#363B42] bg-[#25292F] p-3">
            <p className="text-[11px] text-[#A7ADB7]">Preço inicial</p>
            <p className="mt-1 text-sm font-bold text-[#F3F4F6] tabular-nums">
              {priceAnalysis.initialAmountMinor !== null
                ? formatMinorCurrency(priceAnalysis.initialAmountMinor, cur, "pt-BR")
                : "—"}
            </p>
          </div>
          <div className="rounded-lg border border-[#363B42] bg-[#25292F] p-3">
            <p className="text-[11px] text-[#A7ADB7]">Preço atual</p>
            <p className="mt-1 text-sm font-bold text-[#FF8426] tabular-nums">
              {priceAnalysis.currentAmountMinor !== null
                ? formatMinorCurrency(priceAnalysis.currentAmountMinor, cur, "pt-BR")
                : "—"}
            </p>
          </div>
          <div className="rounded-lg border border-[#363B42] bg-[#25292F] p-3">
            <p className="text-[11px] text-[#A7ADB7]">Variação</p>
            <p className="mt-1 text-sm font-bold text-[#F3F4F6]">
              {priceAnalysis.deltaPct !== null ? `${priceAnalysis.deltaPct}%` : "0%"}
            </p>
          </div>
          <div className="rounded-lg border border-[#363B42] bg-[#25292F] p-3">
            <p className="text-[11px] text-[#A7ADB7]">Tempo registrado</p>
            <p className="mt-1 text-sm font-bold text-[#F3F4F6]">
              {priceAnalysis.listingDurationDays !== null
                ? `${priceAnalysis.listingDurationDays} dia(s)`
                : "—"}
            </p>
          </div>
        </div>

        {priceAnalysis.series.length > 0 ? (
          <div className="h-56 w-full min-w-0 rounded-xl border border-[#363B42] bg-[#141619] p-3">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <LineChart data={priceAnalysis.series} margin={{ top: 10, right: 16, left: 6, bottom: 5 }}>
                <CartesianGrid stroke="#292D33" strokeDasharray="3 3" />
                <XAxis dataKey="date" stroke="#A7ADB7" fontSize={11} />
                <YAxis
                  stroke="#A7ADB7"
                  fontSize={11}
                  tickFormatter={(v) =>
                    cur === "PYG"
                      ? `${Math.round(Number(v) / 1000000)}M`
                      : `${Math.round(Number(v) / 100000)}k`
                  }
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#181B20",
                    border: "1px solid #41464F",
                    borderRadius: "8px",
                    fontSize: "12px",
                    color: "#F3F4F6"
                  }}
                  formatter={(v) => [
                    formatMinorCurrency(Number(v), cur, "pt-BR"),
                    "Preço pedido"
                  ]}
                />
                <Line type="monotone" dataKey="amountMinor" stroke="#F97316" strokeWidth={2.5} dot={{ r: 4, fill: "#F97316" }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : null}

        <div className="space-y-2 rounded-xl border border-[#363B42] bg-[#141619] p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-[#F3F4F6]">Comparativo de mercado</p>
            <Badge variant={comp.sampleSize > 0 ? "ok" : "default"}>
              {comp.sampleSize} anúncio(s) na amostra
            </Badge>
          </div>
          {comp.sampleSize > 0 ? (
            <div className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-4">
              <div>
                <p className="text-[11px] text-[#939BA3]">Mínimo</p>
                <p className="font-semibold text-[#F3F4F6] tabular-nums">
                  {comp.minMinor !== null ? formatMinorCurrency(comp.minMinor, cur, "pt-BR") : "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#939BA3]">Mediana</p>
                <p className="font-semibold text-[#FF8426] tabular-nums">
                  {comp.medianMinor !== null
                    ? formatMinorCurrency(comp.medianMinor, cur, "pt-BR")
                    : "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#939BA3]">Média</p>
                <p className="font-semibold text-[#F3F4F6] tabular-nums">
                  {comp.avgMinor !== null ? formatMinorCurrency(comp.avgMinor, cur, "pt-BR") : "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#939BA3]">Máximo</p>
                <p className="font-semibold text-[#F3F4F6] tabular-nums">
                  {comp.maxMinor !== null ? formatMinorCurrency(comp.maxMinor, cur, "pt-BR") : "—"}
                </p>
              </div>
            </div>
          ) : null}
          <p className="text-[11px] text-[#939BA3]">{comp.methodology}</p>
        </div>
      </CardContent>
    </Card>
  );
}
