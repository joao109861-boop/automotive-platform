"use client";

import { CalendarClock, Wrench } from "lucide-react";
import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import type { AutoReportDataset } from "@/components/autoreport/types";
import { formatMinorCurrency } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface CostForecastCardProps {
  forecast: NonNullable<AutoReportDataset["costForecast"]>;
}

export function CostForecastCard({ forecast }: CostForecastCardProps) {
  const [horizon, setHorizon] = useState<"6" | "12" | "24">("12");
  const cur = (forecast.currencyCode as "BRL" | "PYG" | "USD") || "BRL";
  const active = forecast.horizons?.[horizon];

  return (
    <Card
      id="section-costs"
      data-testid="cost-forecast-card"
      className="border-[#363B42] bg-[#181B20]"
    >
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarClock className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
              Previsão de Gastos Pós-Compra
            </CardTitle>
            <CardDescription>
              Projeção baseada em {forecast.annualKmUsed.toLocaleString("pt-BR")} km/ano ({cur}).
            </CardDescription>
          </div>
          {forecast.estimable ? (
            <div className="inline-flex rounded-lg border border-[#363B42] bg-[#141619] p-1">
              {(["6", "12", "24"] as const).map((h) => (
                <button
                  key={h}
                  type="button"
                  data-testid={`cost-horizon-${h}`}
                  onClick={() => setHorizon(h)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
                    horizon === h
                      ? "bg-[#F97316] text-[#141619]"
                      : "text-[#A7ADB7] hover:text-[#F3F4F6]"
                  }`}
                >
                  {h} meses
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {!forecast.estimable || !active ? (
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/15 p-4 text-xs text-amber-200">
            <p className="font-semibold">Não foi possível estimar os custos com segurança.</p>
            <p className="mt-1">Dados faltantes: {forecast.missingInputs.join(", ")}.</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-[#F97316]/40 bg-[#25292F] p-4">
                <p className="text-[11px] text-[#A7ADB7]">Total central ({horizon}m)</p>
                <p
                  data-testid="cost-forecast-total"
                  className="mt-1 text-xl font-bold text-[#FF8426] tabular-nums"
                >
                  {formatMinorCurrency(active.totalCentralMinor, cur, "pt-BR")}
                </p>
              </div>
              <div className="rounded-xl border border-[#363B42] bg-[#25292F] p-4">
                <p className="text-[11px] text-[#A7ADB7]">Faixa estimada</p>
                <p className="mt-1 text-sm font-semibold text-[#F3F4F6] tabular-nums">
                  {formatMinorCurrency(active.totalLowMinor, cur, "pt-BR")} –{" "}
                  {formatMinorCurrency(active.totalHighMinor, cur, "pt-BR")}
                </p>
              </div>
              <div className="rounded-xl border border-[#363B42] bg-[#25292F] p-4">
                <p className="text-[11px] text-[#A7ADB7]">Rodagem projetada</p>
                <p className="mt-1 text-sm font-semibold text-[#F3F4F6]">
                  ~{active.projectedKm.toLocaleString("pt-BR")} km
                </p>
              </div>
            </div>

            {active.items.length > 0 ? (
              <div className="h-64 w-full min-w-0 rounded-xl border border-[#363B42] bg-[#141619] p-3">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart
                    data={active.items}
                    layout="vertical"
                    margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                  >
                    <CartesianGrid stroke="#292D33" strokeDasharray="3 3" />
                    <XAxis
                      type="number"
                      stroke="#A7ADB7"
                      fontSize={11}
                      tickFormatter={(v) =>
                        cur === "PYG"
                          ? `${Math.round(Number(v) / 1000)}k`
                          : `${Math.round(Number(v) / 100)}`
                      }
                    />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={130}
                      stroke="#A7ADB7"
                      fontSize={10.5}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#181B20",
                        border: "1px solid #41464F",
                        borderRadius: "8px",
                        fontSize: "12px",
                        color: "#F3F4F6"
                      }}
                      formatter={(val) => [
                        formatMinorCurrency(Number(val), cur, "pt-BR"),
                        "Central"
                      ]}
                    />
                    <Bar dataKey="centralMinor" fill="#F97316" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : null}

            <div className="space-y-2">
              {active.items.map((item) => (
                <div
                  key={item.key}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[#363B42] bg-[#25292F] p-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Wrench className="h-3.5 w-3.5 text-[#FF8426]" aria-hidden="true" />
                      <span className="font-semibold text-[#F3F4F6]">{item.label}</span>
                      <Badge
                        variant={
                          item.urgency === "high"
                            ? "warning"
                            : item.urgency === "medium"
                              ? "default"
                              : "ok"
                        }
                      >
                        Urgência: {item.urgency}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-[#A7ADB7]">{item.basis}</p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-semibold text-[#F3F4F6]">
                      {formatMinorCurrency(item.centralMinor, cur, "pt-BR")}
                    </p>
                    <p className="text-[10px] text-[#939BA3]">Confiança: {item.confidence}</p>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
        <p className="text-[11px] text-[#939BA3]">{forecast.disclaimer}</p>
      </CardContent>
    </Card>
  );
}
