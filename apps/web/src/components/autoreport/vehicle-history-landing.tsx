"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Camera,
  ChartLine,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Gauge,
  LockKeyhole,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  Wrench
} from "lucide-react";
import { useState, type FormEvent } from "react";
import type { AutoReportAuthenticity, AutoReportAvailability } from "@/components/autoreport/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

interface VehicleHistoryLandingProps {
  isAuthenticated: boolean;
}

const ECOSYSTEM_CARDS = [
  { icon: Camera, title: "Histórico fotográfico", desc: "Registros públicos anonimizados ao longo do tempo." },
  { icon: Gauge, title: "Quilometragem", desc: "Evolução temporal com sinalização de divergências." },
  { icon: Wrench, title: "Manutenções", desc: "Revisões e serviços declarados ou documentados." },
  { icon: Users, title: "Propriedade", desc: "Passagens comerciais e períodos anonimizados." },
  { icon: ClipboardCheck, title: "Inspeções", desc: "Medições técnicas de pintura, pneus e testes." },
  { icon: ChartLine, title: "Histórico de preços", desc: "Variações de preço pedido e tempo de anúncio." },
  { icon: ShieldCheck, title: "Integridade", desc: "VIN/Chassi protegido por HMAC e auditoria interna." },
  { icon: FileText, title: "Documentação", desc: "Comprovantes e manuais vinculados sem PII." },
  { icon: CalendarClock, title: "Vida útil", desc: "Elegibilidade para veículos de até 10 anos de fabricação." }
] as const;

export function VehicleHistoryLanding({ isAuthenticated }: VehicleHistoryLandingProps) {
  const router = useRouter();
  const [identifierType, setIdentifierType] = useState<"vin_iso17" | "chassis_jdm" | "chassis_non_standard">(
    "vin_iso17"
  );
  const [identifierValue, setIdentifierValue] = useState("");
  const [checking, setChecking] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [availability, setAvailability] = useState<AutoReportAvailability | null>(null);

  const [verifyToken, setVerifyToken] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<AutoReportAuthenticity | null>(null);

  async function handleCheck(e: FormEvent) {
    e.preventDefault();
    const clean = identifierValue.trim();
    if (clean.length < 3) {
      setErrorMsg("Informe o VIN ou número de chassi completo para consultar.");
      return;
    }
    setChecking(true);
    setErrorMsg(null);
    setAvailability(null);
    try {
      const res = await fetch("/api/autoreport/availability", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifierType,
          identifierValue: clean
        })
      });
      const body = (await res.json().catch(() => null)) as
        | (AutoReportAvailability & { detail?: { message?: string } })
        | null;
      if (!res.ok || !body) {
        setErrorMsg(body?.detail?.message ?? "Não foi possível consultar disponibilidade agora.");
        return;
      }
      setAvailability(body);
    } finally {
      setChecking(false);
    }
  }

  async function handleGenerateReport() {
    if (!isAuthenticated) {
      router.push("/auth/login?next=/historico-veicular");
      return;
    }
    setGenerating(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/autoreport/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifierType,
          identifierValue: identifierValue.trim(),
          listingId: availability?.listingId ?? null
        })
      });
      const body = (await res.json().catch(() => null)) as {
        id?: string;
        detail?: { message?: string };
      } | null;
      if (!res.ok || !body?.id) {
        setErrorMsg(body?.detail?.message ?? "Não foi possível emitir o AutoReport.");
        return;
      }
      router.push(`/app/reports/${encodeURIComponent(body.id)}`);
    } finally {
      setGenerating(false);
    }
  }

  async function handleVerifyToken(e: FormEvent) {
    e.preventDefault();
    if (verifyToken.trim().length < 6) return;
    setVerifying(true);
    setVerifyResult(null);
    try {
      const res = await fetch(`/api/autoreport/verify/${encodeURIComponent(verifyToken.trim())}`, {
        cache: "no-store"
      });
      const body = (await res.json().catch(() => null)) as AutoReportAuthenticity | null;
      if (body) setVerifyResult(body);
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
      {/* Hero + Consulta segura via POST */}
      <section className="rounded-2xl border border-[#363B42] bg-[#181B20] p-6 sm:p-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-5">
          <div className="space-y-4 lg:col-span-3">
            <Badge variant="warning">AutoPassport · AutoReport</Badge>
            <h1 className="text-3xl font-bold tracking-tight text-[#F3F4F6] sm:text-4xl">
              Histórico veicular com identidade digital protegida
            </h1>
            <p className="max-w-2xl text-sm text-[#A7ADB7] sm:text-base">
              Consulte a disponibilidade de relatório para qualquer veículo com até 10 anos de
              fabricação (Brasil e Paraguai), mesmo sem anúncio ativo. O VIN/chassi nunca é exposto
              em URLs ou logs públicos.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link href="/app/reports">
                <Button variant="outline" size="sm">
                  <FileText className="h-4 w-4" aria-hidden="true" />
                  Meus Relatórios
                </Button>
              </Link>
              <Link href="/marketplace">
                <Button variant="ghost" size="sm">
                  Explorar Marketplace
                </Button>
              </Link>
            </div>
          </div>

          <Card className="border-[#41464F] bg-[#25292F] lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Search className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
                Consultar disponibilidade
              </CardTitle>
              <CardDescription>
                Verificação segura via POST. Nenhum dado histórico é exposto antes da emissão.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleCheck(e)} className="space-y-3">
                <Select
                  label="Tipo de identificador"
                  value={identifierType}
                  onChange={(e) =>
                    setIdentifierType(
                      e.target.value as "vin_iso17" | "chassis_jdm" | "chassis_non_standard"
                    )
                  }
                  data-testid="autoreport-id-type-select"
                  options={[
                    { value: "vin_iso17", label: "VIN padrão ISO (17 dígitos)" },
                    { value: "chassis_jdm", label: "Chassi JDM / Importado" },
                    { value: "chassis_non_standard", label: "Chassi não padronizado" }
                  ]}
                />
                <Input
                  label="VIN / Número de chassi"
                  placeholder="Ex.: 9BRBLWHE0N0123456"
                  value={identifierValue}
                  onChange={(e) => setIdentifierValue(e.target.value.toUpperCase())}
                  data-testid="autoreport-id-input"
                  required
                />
                <Button
                  type="submit"
                  variant="primary"
                  loading={checking}
                  className="w-full"
                  data-testid="autoreport-check-btn"
                >
                  Consultar disponibilidade de relatório
                </Button>
              </form>
              {errorMsg ? (
                <p
                  role="alert"
                  className="mt-3 rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs text-rose-200"
                >
                  {errorMsg}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>

        {/* Resultado da consulta */}
        {availability ? (
          <div
            data-testid="autoreport-availability-result"
            className={`mt-6 rounded-xl border p-5 ${
              availability.available
                ? "border-emerald-500/45 bg-emerald-950/20"
                : "border-amber-500/40 bg-amber-950/15"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  {availability.available ? (
                    <Badge variant="ok">
                      <CheckCircle2 className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                      Relatório disponível
                    </Badge>
                  ) : (
                    <Badge variant="warning">
                      <ShieldAlert className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                      Indisponível · sem cobrança
                    </Badge>
                  )}
                  {availability.sponsoredBySeller ? (
                    <Badge variant="ok">Oferecido pelo vendedor</Badge>
                  ) : (
                    <Badge variant="default">{availability.priceLabel}</Badge>
                  )}
                </div>
                <p className="text-base font-semibold text-[#F3F4F6]">
                  {availability.vehicleLabel || "Veículo consultado"}{" "}
                  {availability.maskedIdentifier ? (
                    <span className="text-xs font-normal text-[#A7ADB7]">
                      ({availability.maskedIdentifier})
                    </span>
                  ) : null}
                </p>
                <p className="text-xs text-[#D1D5DB]">{availability.reason}</p>
                <p className="text-[11px] text-[#939BA3]">{availability.limitationsNotice}</p>
              </div>

              {availability.available ? (
                <Button
                  type="button"
                  variant="primary"
                  loading={generating}
                  onClick={() => void handleGenerateReport()}
                  data-testid="autoreport-generate-btn"
                >
                  {isAuthenticated
                    ? availability.sponsoredBySeller
                      ? "Abrir relatório oferecido pelo vendedor"
                      : "Emitir AutoReport agora"
                    : "Entrar para emitir AutoReport"}
                </Button>
              ) : null}
            </div>

            {availability.available ? (
              <div className="mt-4 grid grid-cols-1 gap-2 border-t border-emerald-500/20 pt-4 sm:grid-cols-2 lg:grid-cols-4">
                {availability.scopeCategories.map((cat) => (
                  <div
                    key={cat}
                    className="flex items-center gap-1.5 text-xs text-emerald-100"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" aria-hidden="true" />
                    <span>{cat}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Grade 3x3 — AutoPassport / Ecossistema (Tela Visual 1) */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-bold text-[#F3F4F6]">AutoPassport · Ecossistema</h2>
          <p className="text-sm text-[#A7ADB7]">
            Identidade e histórico digital do veículo em nove dimensões integradas.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ECOSYSTEM_CARDS.map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.title} className="border-[#363B42] bg-[#191C21]">
                <CardContent className="flex items-start gap-3 p-4">
                  <div className="rounded-lg border border-[#F97316]/30 bg-[#F97316]/10 p-2 text-[#FF8426]">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#F3F4F6]">{item.title}</p>
                    <p className="mt-0.5 text-xs text-[#A7ADB7]">{item.desc}</p>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
        <p className="flex items-center gap-2 text-xs text-[#939BA3]">
          <LockKeyhole className="h-3.5 w-3.5 text-[#FF8426]" aria-hidden="true" />
          Histórico protegido com acesso controlado e anonimização de dados pessoais.
        </p>
      </section>

      {/* Verificador de autenticidade do PDF */}
      <Card className="border-[#363B42] bg-[#181B20]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
            Verificar autenticidade de um PDF AutoReport
          </CardTitle>
          <CardDescription>
            Informe o token impresso no rodapé do PDF para confirmar emissão e data de corte sem
            abrir dados privados.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => void handleVerifyToken(e)}
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
          >
            <div className="flex-1">
              <Input
                label="Token de autenticidade"
                placeholder="Cole o token do rodapé do PDF"
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
                data-testid="autoreport-verify-input"
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              loading={verifying}
              data-testid="autoreport-verify-btn"
            >
              Verificar
            </Button>
          </form>
          {verifyResult ? (
            <div
              data-testid="autoreport-verify-result"
              className={`mt-3 rounded-lg border px-3 py-2.5 text-xs ${
                verifyResult.valid
                  ? "border-emerald-500/40 bg-emerald-950/20 text-emerald-200"
                  : "border-rose-500/40 bg-rose-950/20 text-rose-200"
              }`}
            >
              {verifyResult.valid ? (
                <p>
                  <strong>Autêntico:</strong> {verifyResult.reportCode} · Corte{" "}
                  {verifyResult.cutoffAt?.slice(0, 10)} · {verifyResult.maskedIdentifier} —{" "}
                  {verifyResult.notice}
                </p>
              ) : (
                <p>{verifyResult.notice}</p>
              )}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
