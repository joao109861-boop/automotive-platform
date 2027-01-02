"use client";

import Link from "next/link";
import { Calendar, Download, FileText, Lock, Search, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import type { AutoReportLibraryItem } from "@/components/autoreport/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

interface ReportsLibraryProps {
  initialItems: AutoReportLibraryItem[];
}

function getAccessLabel(accessType: string, sponsored: boolean): string {
  if (sponsored || accessType === "sponsored_by_seller") return "Oferecido pelo vendedor";
  if (accessType === "dealer_credit") return "Crédito da loja";
  if (accessType === "purchased") return "Compra individual";
  return "Gratuito (modo inicial)";
}

export function ReportsLibrary({ initialItems }: ReportsLibraryProps) {
  const [query, setQuery] = useState("");
  const [accessFilter, setAccessFilter] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return initialItems.filter((item) => {
      if (accessFilter && item.accessType !== accessFilter) return false;
      if (
        q &&
        !item.vehicleLabel.toLowerCase().includes(q) &&
        !item.reportCode.toLowerCase().includes(q) &&
        !item.maskedIdentifier.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [accessFilter, initialItems, query]);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6" data-testid="reports-library">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F3F4F6]">Meus Relatórios AutoReport</h1>
          <p className="text-sm text-[#A7ADB7]">
            Biblioteca permanente de relatórios emitidos (snapshots congelados com download PDF A4).
          </p>
        </div>
        <Link href="/historico-veicular">
          <Button variant="primary" size="sm">
            <Search className="h-4 w-4" aria-hidden="true" />
            Nova consulta por VIN/chassi
          </Button>
        </Link>
      </div>

      <Card className="border-[#363B42] bg-[#181B20]">
        <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Input
              label="Buscar"
              placeholder="Marca, modelo, código AR-... ou VIN mascarado"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <Select
            label="Tipo de acesso"
            value={accessFilter}
            onChange={(e) => setAccessFilter(e.target.value)}
            options={[
              { value: "", label: "Todos" },
              { value: "sponsored_by_seller", label: "Oferecido pelo vendedor" },
              { value: "free_beta", label: "Gratuito (modo inicial)" },
              { value: "purchased", label: "Compra individual" }
            ]}
          />
        </CardContent>
      </Card>

      {filtered.length === 0 ? (
        <Card className="border-[#363B42] bg-[#191C21]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="h-5 w-5 text-[#FF8426]" aria-hidden="true" />
              Nenhum relatório encontrado
            </CardTitle>
            <CardDescription>
              Consulte um veículo por VIN/chassi ou acesse um anúncio elegível para emitir seu
              primeiro AutoReport.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/historico-veicular">
              <Button variant="secondary" size="sm">
                Ir para Histórico Veicular
              </Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((item) => (
            <Card
              key={item.id}
              data-testid={`report-library-item-${item.id}`}
              className="border-[#363B42] bg-[#25292F]"
            >
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant={item.sponsoredBySeller ? "ok" : "default"}>
                    <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
                    {getAccessLabel(item.accessType, item.sponsoredBySeller)}
                  </Badge>
                  <span className="font-mono text-[11px] text-[#939BA3]">{item.reportCode}</span>
                </div>
                <CardTitle className="pt-1 text-base text-[#F3F4F6]">{item.vehicleLabel}</CardTitle>
                <CardDescription className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  <span className="inline-flex items-center gap-1">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    {item.maskedIdentifier}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3" aria-hidden="true" />
                    Corte: {item.cutoffAt.slice(0, 10)}
                  </span>
                  <span>v{item.versionNumber}</span>
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {item.hasNewerEvents ? (
                  <p className="rounded-md border border-amber-500/35 bg-amber-950/20 px-2.5 py-1.5 text-[11px] text-amber-200">
                    Novos eventos registrados após a data de corte desta versão congelada.
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-2">
                  <Link href={`/app/reports/${encodeURIComponent(item.id)}`}>
                    <Button variant="primary" size="sm">
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      Ver relatório
                    </Button>
                  </Link>
                  <a
                    href={`/api/autoreport/reports/${encodeURIComponent(item.id)}/pdf`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <Button variant="outline" size="sm">
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Baixar PDF
                    </Button>
                  </a>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
