"use client";

import { Calculator, MessageSquareText } from "lucide-react";
import { useState } from "react";
import type { AutoReportDataset } from "@/components/autoreport/types";
import { formatMinorCurrency, parseMajorToMinorCurrency } from "@/lib/format";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface NegotiationSimulatorProps {
  context: NonNullable<AutoReportDataset["negotiationContext"]>;
}

function minorToInputString(minor: number | null | undefined, currency: string): string {
  if (minor === null || minor === undefined) return "";
  if (currency === "PYG") return String(Math.round(minor));
  return String(Math.round(minor / 100));
}

export function NegotiationSimulator({ context }: NegotiationSimulatorProps) {
  const cur = (context.currencyCode as "BRL" | "PYG" | "USD") || "BRL";
  const [asking, setAsking] = useState<string>(() =>
    minorToInputString(context.askingPriceMinor, cur)
  );
  const [marketRef, setMarketRef] = useState<string>(() =>
    minorToInputString(context.marketReferenceMinor, cur)
  );
  const [maintenance, setMaintenance] = useState<string>(() =>
    minorToInputString(context.estimatedMaintenance12mMinor, cur)
  );
  const [extras, setExtras] = useState<string>("");

  const askingMinor = parseMajorToMinorCurrency(asking || "0", cur) ?? 0;
  const marketRefMinor = marketRef.trim() ? parseMajorToMinorCurrency(marketRef, cur) : null;
  const maintMinor = parseMajorToMinorCurrency(maintenance || "0", cur) ?? 0;
  const extrasMinor = parseMajorToMinorCurrency(extras || "0", cur) ?? 0;

  const totalCostMinor = Math.max(0, askingMinor) + Math.max(0, maintMinor) + Math.max(0, extrasMinor);
  const diffVsRefMinor = marketRefMinor !== null ? totalCostMinor - marketRefMinor : null;

  return (
    <Card
      id="section-negotiation"
      data-testid="negotiation-simulator"
      className="border-[#363B42] bg-[#181B20]"
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Calculator className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
          Simulador de Negociação Assistida
        </CardTitle>
        <CardDescription>
          Edite livremente os valores em {cur} para simular o custo total pós-compra sem alterar o
          relatório original.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            label={`Preço proposto (${cur})`}
            type="number"
            min={0}
            value={asking}
            onChange={(e) => setAsking(e.target.value)}
            data-testid="sim-asking-input"
          />
          <Input
            label={`Referência de mercado (${cur})`}
            type="number"
            min={0}
            placeholder="Opcional"
            value={marketRef}
            onChange={(e) => setMarketRef(e.target.value)}
            data-testid="sim-market-input"
          />
          <Input
            label={`Manutenções previstas (${cur})`}
            type="number"
            min={0}
            value={maintenance}
            onChange={(e) => setMaintenance(e.target.value)}
            data-testid="sim-maintenance-input"
          />
          <Input
            label={`Despesas adicionais (${cur})`}
            type="number"
            min={0}
            placeholder="Transferência, laudo..."
            value={extras}
            onChange={(e) => setExtras(e.target.value)}
            data-testid="sim-extras-input"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-[#F97316]/40 bg-[#25292F] p-4">
            <p className="text-[11px] text-[#A7ADB7]">Custo total estimado (preço + manutenção + extras)</p>
            <p
              data-testid="sim-total-cost"
              className="mt-1 text-2xl font-bold text-[#FF8426] tabular-nums"
            >
              {formatMinorCurrency(totalCostMinor, cur, "pt-BR")}
            </p>
          </div>
          <div className="rounded-xl border border-[#363B42] bg-[#25292F] p-4">
            <p className="text-[11px] text-[#A7ADB7]">Diferença frente à referência de mercado</p>
            <p
              data-testid="sim-diff-ref"
              className="mt-1 text-2xl font-bold text-[#F3F4F6] tabular-nums"
            >
              {diffVsRefMinor !== null
                ? `${diffVsRefMinor >= 0 ? "+" : ""}${formatMinorCurrency(diffVsRefMinor, cur, "pt-BR")}`
                : "Informe referência"}
            </p>
          </div>
        </div>

        {context.suggestedQuestions.length > 0 ? (
          <div className="space-y-2 rounded-xl border border-[#363B42] bg-[#141619] p-4">
            <p className="flex items-center gap-2 text-xs font-semibold text-[#F3F4F6]">
              <MessageSquareText className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
              Perguntas verificáveis sugeridas ao vendedor
            </p>
            <ul className="space-y-1.5 text-xs text-[#D1D5DB]">
              {context.suggestedQuestions.map((q, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="font-bold text-[#FF8426]">{idx + 1}.</span>
                  <span>{q}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <p className="text-[11px] text-[#939BA3]">{context.disclaimer}</p>
      </CardContent>
    </Card>
  );
}
