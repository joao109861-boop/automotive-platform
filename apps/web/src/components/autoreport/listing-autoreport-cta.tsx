"use client";

import { useRouter } from "next/navigation";
import { FileCheck, ShieldCheck } from "lucide-react";
import { useState } from "react";
import type { AutoReportAvailability } from "@/components/autoreport/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface ListingAutoReportCtaProps {
  listingId: string;
  sponsoredBySeller: boolean;
  isAuthenticated: boolean;
}

export function ListingAutoReportCta({
  listingId,
  sponsoredBySeller,
  isAuthenticated
}: ListingAutoReportCtaProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);

  async function handleEmitir() {
    setBusy(true);
    setFeedback(null);
    setIsError(false);
    try {
      const availRes = await fetch("/api/autoreport/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingId })
      });
      const avail = (await availRes.json().catch(() => null)) as AutoReportAvailability | null;
      if (!availRes.ok || !avail) {
        setIsError(true);
        setFeedback("Não foi possível verificar disponibilidade agora.");
        return;
      }
      if (!avail.available) {
        setFeedback(avail.reason);
        return;
      }
      if (!isAuthenticated) {
        router.push(`/auth/login?next=/marketplace/${encodeURIComponent(listingId)}`);
        return;
      }
      const genRes = await fetch("/api/autoreport/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingId })
      });
      const body = (await genRes.json().catch(() => null)) as {
        id?: string;
        detail?: { message?: string };
      } | null;
      if (!genRes.ok || !body?.id) {
        setIsError(true);
        setFeedback(body?.detail?.message ?? "Não foi possível emitir o AutoReport.");
        return;
      }
      router.push(`/app/reports/${encodeURIComponent(body.id)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      data-testid="listing-autoreport-cta"
      className="space-y-2.5 rounded-xl border border-[#F97316]/35 bg-[#181B20] p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-[#F3F4F6]">
          <FileCheck className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
          AutoReport · Histórico Veicular
        </p>
        {sponsoredBySeller ? (
          <Badge variant="ok">
            <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
            Oferecido pelo vendedor
          </Badge>
        ) : null}
      </div>
      <p className="text-xs text-[#A7ADB7]">
        {sponsoredBySeller
          ? "O vendedor liberou o relatório completo deste veículo (sem custo adicional após login)."
          : "Consulte disponibilidade de histórico, quilometragem, fotos antigas e avarias/reparos."}
      </p>
      <Button
        type="button"
        variant={sponsoredBySeller ? "primary" : "secondary"}
        size="sm"
        loading={busy}
        onClick={() => void handleEmitir()}
        className="w-full"
        data-testid="listing-autoreport-btn"
      >
        {sponsoredBySeller ? "Emitir AutoReport liberado" : "Consultar e emitir AutoReport"}
      </Button>
      {feedback ? (
        <p
          role={isError ? "alert" : "status"}
          className={`text-[11px] ${isError ? "text-rose-300" : "text-amber-200"}`}
        >
          {feedback}
        </p>
      ) : null}
    </div>
  );
}
