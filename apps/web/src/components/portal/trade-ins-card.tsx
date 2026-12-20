"use client";

import { useLocale, useTranslations } from "next-intl";
import { Repeat, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { CurrencyCode, SupportedLocale } from "@automotive-platform/types";
import { formatMinorCurrency, parseMajorToMinorCurrency } from "@/lib/format";
import type { TradeInItem } from "@/components/portal/account-hub";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

/** Veículos para Troca — separado da quota de anúncio público. */
export function TradeInsCard({ initialTradeIns = [] }: { initialTradeIns?: readonly TradeInItem[] }) {
  const tCad = useTranslations("cadastros");
  const locale = useLocale() as SupportedLocale;
  const [feedback, setFeedback] = useState<string | null>(null);
  const [tradeIns, setTradeIns] = useState<TradeInItem[]>([...initialTradeIns]);
  const [tiTitle, setTiTitle] = useState("");
  const [tiSummary, setTiSummary] = useState("");
  const [tiYear, setTiYear] = useState("2020");
  const [tiKm, setTiKm] = useState("55000");
  const [tiCondition, setTiCondition] = useState("Revisões em dia, único dono");
  const [tiEstimatedMajor, setTiEstimatedMajor] = useState("85000");
  const [tiCurrency, setTiCurrency] = useState<CurrencyCode>("BRL");
  const [tiBusy, setTiBusy] = useState(false);

  async function handleCreateTradeIn(event: FormEvent) {
    event.preventDefault();
    if (!tiTitle.trim() || !tiSummary.trim()) return;
    setTiBusy(true);
    try {
      const estMinor = tiEstimatedMajor.trim()
        ? parseMajorToMinorCurrency(tiEstimatedMajor, tiCurrency)
        : null;
      const res = await fetch("/api/trade-ins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: tiTitle.trim(),
          makeModelSummary: tiSummary.trim(),
          modelYear: Number(tiYear),
          odometerKm: tiKm.trim() ? Number(tiKm) : null,
          conditionNotes: tiCondition.trim(),
          estimatedValueMinor: estMinor,
          currencyCode: tiCurrency
        })
      });
      if (res.ok) {
        const created = (await res.json()) as TradeInItem;
        setTradeIns((prev) => [created, ...prev]);
        setTiTitle("");
        setTiSummary("");
        setFeedback("Veículo para troca cadastrado (não consome quota de anúncio público).");
      }
    } finally {
      setTiBusy(false);
    }
  }

  async function handleDeleteTradeIn(tradeInId: string) {
    const res = await fetch(`/api/trade-ins/${encodeURIComponent(tradeInId)}`, {
      method: "DELETE"
    });
    if (res.ok) {
      setTradeIns((prev) => prev.filter((item) => item.id !== tradeInId));
    }
  }

  return (
    <div className="space-y-2">
  <Card data-testid="account-tradeins-card">
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <Repeat className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
        {tCad("tradeInsTitle")}
      </CardTitle>
      <CardDescription>
        Cadastre veículos para oferecer em troca sem consumir sua quota de anúncio público.
      </CardDescription>
    </CardHeader>
    <CardContent className="space-y-4 text-xs">
      <form onSubmit={handleCreateTradeIn} className="space-y-2.5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Input
            label="Título do veículo de troca"
            value={tiTitle}
            onChange={(e) => setTiTitle(e.target.value)}
            placeholder="Honda Fit EXL 2020"
            required
            data-testid="tradein-title-input"
          />
          <Input
            label="Marca / Modelo / Versão"
            value={tiSummary}
            onChange={(e) => setTiSummary(e.target.value)}
            placeholder="Honda Fit EXL 1.5 CVT"
            required
            data-testid="tradein-summary-input"
          />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Input
            label="Ano"
            type="number"
            value={tiYear}
            onChange={(e) => setTiYear(e.target.value)}
            required
          />
          <Input
            label="Km"
            type="number"
            value={tiKm}
            onChange={(e) => setTiKm(e.target.value)}
          />
          <Input
            label="Valor estimado"
            value={tiEstimatedMajor}
            onChange={(e) => setTiEstimatedMajor(e.target.value)}
          />
          <Select
            label="Moeda"
            value={tiCurrency}
            onChange={(e) => setTiCurrency(e.target.value as CurrencyCode)}
            options={[
              { value: "BRL", label: "BRL" },
              { value: "PYG", label: "PYG" },
              { value: "USD", label: "USD" }
            ]}
          />
        </div>
        <Input
          label="Condição geral"
          value={tiCondition}
          onChange={(e) => setTiCondition(e.target.value)}
          required
        />
        <Button
          type="submit"
          size="sm"
          variant="primary"
          loading={tiBusy}
          data-testid="tradein-submit-btn"
        >
          Salvar veículo de troca (sem quota pública)
        </Button>
      </form>

      <div className="space-y-2 border-t border-[#363B42] pt-3">
        {tradeIns.length === 0 ? (
          <p className="text-[#969DA6]">Nenhum veículo para troca cadastrado ainda.</p>
        ) : (
          tradeIns.map((ti) => (
            <div
              key={ti.id}
              data-testid={`tradein-item-${ti.id}`}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-2.5"
            >
              <div>
                <p className="font-semibold text-[#F4F5F7]">
                  {ti.title} ({ti.modelYear})
                </p>
                <p className="text-[11px] text-[#969DA6]">
                  {ti.makeModelSummary}
                  {ti.estimatedValueMinor
                    ? ` · Est. ${formatMinorCurrency(ti.estimatedValueMinor, ti.currencyCode, locale)}`
                    : ""}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void handleDeleteTradeIn(ti.id)}
                aria-label="Remover veículo de troca"
              >
                <Trash2 className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
              </Button>
            </div>
          ))
        )}
      </div>
    </CardContent>
  </Card>
      {feedback ? <p className="text-xs text-emerald-400">{feedback}</p> : null}
    </div>
  );
}
