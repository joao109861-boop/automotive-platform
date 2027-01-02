"use client";

import Image from "next/image";
import { Camera, ScanSearch, ShieldAlert } from "lucide-react";
import { useState } from "react";
import type { AutoReportDataset } from "@/components/autoreport/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface DamageTopViewMapProps {
  reportId: string;
  damages: NonNullable<AutoReportDataset["damages"]>;
  comparisons: NonNullable<AutoReportDataset["photoComparisons"]>;
  photos: NonNullable<AutoReportDataset["photoHistory"]>;
  inspectionsCount: number;
}

const ZONE_META: Array<{ key: string; label: string }> = [
  { key: "exterior_panel", label: "Carroceria / Painéis externos" },
  { key: "glass_light", label: "Vidros / Faróis" },
  { key: "wheel_tire", label: "Rodas / Pneus" },
  { key: "interior", label: "Interior / Estofamento" },
  { key: "general", label: "Geral" }
];

export function DamageTopViewMap({
  reportId,
  damages,
  comparisons,
  photos,
  inspectionsCount
}: DamageTopViewMapProps) {
  const [selectedZone, setSelectedZone] = useState<string>("all");

  function zoneColor(zoneKey: string): string {
    const items = damages.filter((d) => d.componentZone === zoneKey);
    if (items.some((d) => !d.isRepaired)) return "#E05A50"; // avaria atual
    if (items.some((d) => d.isRepaired)) return "#E5A23B"; // reparo histórico
    if (inspectionsCount > 0) return "#35A878"; // inspecionado
    return "#525866"; // não inspecionado
  }

  const filteredDamages =
    selectedZone === "all" ? damages : damages.filter((d) => d.componentZone === selectedZone);

  return (
    <Card
      id="section-damages"
      data-testid="damage-topview-map"
      className="border-[#363B42] bg-[#191C21]"
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ShieldAlert className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
          Mapa de Avarias, Reparos e Comparação Fotográfica
        </CardTitle>
        <CardDescription>
          Clique nas zonas do veículo para filtrar as evidências registradas até a data de corte.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* SVG Top-View interativo */}
          <div className="flex flex-col items-center justify-center rounded-xl border border-[#363B42] bg-[#141619] p-4">
            <svg viewBox="0 0 220 340" className="h-64 w-auto" role="img" aria-label="Mapa vista superior de avarias">
              {/* Carroceria externa */}
              <rect
                x="44"
                y="22"
                width="132"
                height="296"
                rx="38"
                fill="#1F2329"
                stroke={zoneColor("exterior_panel")}
                strokeWidth="5"
                className="cursor-pointer transition hover:opacity-85"
                onClick={() => setSelectedZone("exterior_panel")}
              />
              {/* Para-brisa e vidro traseiro */}
              <rect
                x="62"
                y="76"
                width="96"
                height="38"
                rx="10"
                fill={zoneColor("glass_light")}
                fillOpacity="0.35"
                stroke={zoneColor("glass_light")}
                strokeWidth="2.5"
                className="cursor-pointer"
                onClick={() => setSelectedZone("glass_light")}
              />
              <rect
                x="64"
                y="228"
                width="92"
                height="34"
                rx="10"
                fill={zoneColor("glass_light")}
                fillOpacity="0.35"
                stroke={zoneColor("glass_light")}
                strokeWidth="2.5"
                className="cursor-pointer"
                onClick={() => setSelectedZone("glass_light")}
              />
              {/* Interior */}
              <rect
                x="62"
                y="124"
                width="96"
                height="94"
                rx="12"
                fill={zoneColor("interior")}
                fillOpacity="0.3"
                stroke={zoneColor("interior")}
                strokeWidth="2.5"
                className="cursor-pointer"
                onClick={() => setSelectedZone("interior")}
              />
              <text x="110" y="175" textAnchor="middle" fill="#F3F4F6" fontSize="11" fontWeight="600">
                Interior
              </text>
              {/* Rodas / Pneus */}
              {[
                { x: 24, y: 66 },
                { x: 176, y: 66 },
                { x: 24, y: 222 },
                { x: 176, y: 222 }
              ].map((w, i) => (
                <rect
                  key={i}
                  x={w.x}
                  y={w.y}
                  width="20"
                  height="52"
                  rx="6"
                  fill={zoneColor("wheel_tire")}
                  stroke="#141619"
                  strokeWidth="2"
                  className="cursor-pointer"
                  onClick={() => setSelectedZone("wheel_tire")}
                />
              ))}
              {/* Hotspots numéricos */}
              <text x="110" y="52" textAnchor="middle" fill="#A7ADB7" fontSize="10">
                Frente
              </text>
              <text x="110" y="298" textAnchor="middle" fill="#A7ADB7" fontSize="10">
                Traseira
              </text>
            </svg>

            <div className="mt-3 flex flex-wrap justify-center gap-3 text-[11px] text-[#A7ADB7]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[#35A878]" /> Inspecionado
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[#E5A23B]" /> Reparo histórico
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[#E05A50]" /> Avaria atual
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[#525866]" /> Não inspecionado
              </span>
            </div>
          </div>

          {/* Lista de evidências por zona */}
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedZone("all")}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                  selectedZone === "all"
                    ? "border-[#F97316] bg-[#F97316]/15 text-[#FF8426]"
                    : "border-[#363B42] bg-[#25292F] text-[#A7ADB7]"
                }`}
              >
                Todas ({damages.length})
              </button>
              {ZONE_META.map((z) => {
                const cnt = damages.filter((d) => d.componentZone === z.key).length;
                if (cnt === 0) return null;
                return (
                  <button
                    key={z.key}
                    type="button"
                    onClick={() => setSelectedZone(z.key)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                      selectedZone === z.key
                        ? "border-[#F97316] bg-[#F97316]/15 text-[#FF8426]"
                        : "border-[#363B42] bg-[#25292F] text-[#A7ADB7]"
                    }`}
                  >
                    {z.label} ({cnt})
                  </button>
                );
              })}
            </div>

            {filteredDamages.length === 0 ? (
              <p className="rounded-lg border border-[#363B42] bg-[#141619] p-3 text-xs text-[#939BA3]">
                Sem avarias ou reparos registrados para o filtro selecionado.
              </p>
            ) : (
              <div className="space-y-2">
                {filteredDamages.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-lg border border-[#363B42] bg-[#25292F] p-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant={d.isRepaired ? "ok" : "warning"}>
                          {d.isRepaired ? "Reparado · Antes e Depois" : "Não reparado"}
                        </Badge>
                        <span className="font-semibold text-[#F3F4F6]">{d.damageType}</span>
                      </div>
                      <span className="text-[11px] text-[#939BA3]">
                        {d.observedAt.slice(0, 10)}
                      </span>
                    </div>
                    {d.notes ? <p className="mt-1 text-[#D1D5DB]">{d.notes}</p> : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Comparação Fotográfica Antes vs. Depois (Tela 3.2) */}
        {comparisons.length > 0 ? (
          <div className="space-y-3 border-t border-[#363B42] pt-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-[#F3F4F6]">
              <ScanSearch className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
              Comparação Fotográfica (Antes vs. Depois)
            </p>
            {comparisons.map((cmp, idx) => (
              <div
                key={`${cmp.beforeMediaVersionId}-${cmp.afterMediaVersionId}-${idx}`}
                className="space-y-2 rounded-xl border border-[#363B42] bg-[#141619] p-3"
              >
                <p className="text-xs font-semibold text-[#F3F4F6]">{cmp.label}</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="overflow-hidden rounded-lg border border-[#363B42] bg-[#25292F]">
                    <div className="relative aspect-[4/3] w-full">
                      <Image
                        src={`/api/autoreport/reports/${encodeURIComponent(reportId)}/photos/${encodeURIComponent(cmp.beforeMediaVersionId)}`}
                        alt="Antes"
                        fill
                        unoptimized
                        sizes="(max-width: 768px) 100vw, 45vw"
                        className="object-cover"
                      />
                    </div>
                    <p className="px-2.5 py-1.5 text-[11px] text-[#A7ADB7]">
                      Antes · {cmp.beforeDate}
                    </p>
                  </div>
                  <div className="overflow-hidden rounded-lg border border-[#363B42] bg-[#25292F]">
                    <div className="relative aspect-[4/3] w-full">
                      <Image
                        src={`/api/autoreport/reports/${encodeURIComponent(reportId)}/photos/${encodeURIComponent(cmp.afterMediaVersionId)}`}
                        alt="Depois"
                        fill
                        unoptimized
                        sizes="(max-width: 768px) 100vw, 45vw"
                        className="object-cover"
                      />
                    </div>
                    <p className="px-2.5 py-1.5 text-[11px] text-[#A7ADB7]">
                      Depois · {cmp.afterDate}
                    </p>
                  </div>
                </div>
                <p className="text-[11px] text-[#939BA3]">
                  Registro comparativo — possível alteração visual; confirmar reparo em inspeção.
                </p>
              </div>
            ))}
          </div>
        ) : null}

        {/* Galeria de fotos públicas anonimizadas */}
        {photos.length > 0 ? (
          <div className="space-y-3 border-t border-[#363B42] pt-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-[#F3F4F6]">
              <Camera className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
              Registro Fotográfico Anonimizado ({photos.length})
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {photos.map((ph) => (
                <div
                  key={ph.id}
                  className="overflow-hidden rounded-lg border border-[#363B42] bg-[#25292F]"
                >
                  <div className="relative aspect-[4/3] w-full bg-[#141619]">
                    <Image
                      src={`/api/autoreport/reports/${encodeURIComponent(reportId)}/photos/${encodeURIComponent(ph.mediaVersionId)}`}
                      alt={`Foto ${ph.captureStepCode}`}
                      fill
                      unoptimized
                      sizes="(max-width: 768px) 100vw, 33vw"
                      className="object-cover"
                    />
                  </div>
                  <div className="flex items-center justify-between px-3 py-2 text-[11px] text-[#A7ADB7]">
                    <span className="font-medium text-[#F3F4F6]">{ph.captureStepCode}</span>
                    <span>{ph.capturedAt.slice(0, 10)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
