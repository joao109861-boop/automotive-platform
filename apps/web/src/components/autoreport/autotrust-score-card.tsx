"use client";

import { ShieldCheck } from "lucide-react";
import type { AutoReportDataset } from "@/components/autoreport/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface AutoTrustScoreCardProps {
  autoTrust: NonNullable<AutoReportDataset["autoTrust"]>;
}

export function AutoTrustScoreCard({ autoTrust }: AutoTrustScoreCardProps) {
  const isCalculated = autoTrust.status === "calculated" && autoTrust.score !== null;
  const score = isCalculated ? (autoTrust.score ?? 0) : 0;

  const ringColor =
    autoTrust.band === "high"
      ? "#35A878"
      : autoTrust.band === "partial"
        ? "#E5A23B"
        : autoTrust.band === "low"
          ? "#E05A50"
          : "#939BA3";

  const bandLabel =
    autoTrust.band === "high"
      ? "Alta transparência"
      : autoTrust.band === "partial"
        ? "Transparência parcial"
        : autoTrust.band === "low"
          ? "Baixa cobertura"
          : "Dados insuficientes";

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = isCalculated ? circumference * (1 - score / 100) : circumference;

  return (
    <Card
      id="section-autotrust"
      data-testid="autotrust-score-card"
      className="border-[#363B42] bg-[#181B20]"
    >
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-[#FF8426]" aria-hidden="true" />
            AutoTrust Score
          </CardTitle>
          <Badge
            variant={
              autoTrust.band === "high"
                ? "ok"
                : autoTrust.band === "partial"
                  ? "warning"
                  : "default"
            }
          >
            {bandLabel}
          </Badge>
        </div>
        <CardDescription>
          Transparência informacional (fórmula {autoTrust.formulaVersion} ·{" "}
          {autoTrust.activeDimensions}/{autoTrust.totalDimensions} dimensões com dados).
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-3">
          {/* Anel SVG 0–100 */}
          <div className="flex flex-col items-center justify-center">
            <svg width="136" height="136" viewBox="0 0 136 136" aria-label={`AutoTrust Score ${bandLabel}`}>
              <circle
                cx="68"
                cy="68"
                r={radius}
                fill="none"
                stroke="#292D33"
                strokeWidth="12"
              />
              <circle
                cx="68"
                cy="68"
                r={radius}
                fill="none"
                stroke={ringColor}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                transform="rotate(-90 68 68)"
              />
              <text
                x="68"
                y="66"
                textAnchor="middle"
                fill="#F3F4F6"
                fontSize={isCalculated ? "30" : "13"}
                fontWeight="700"
              >
                {isCalculated ? `${score}` : "N/A"}
              </text>
              <text x="68" y="86" textAnchor="middle" fill="#A7ADB7" fontSize="11">
                {isCalculated ? "de 100" : "sem base"}
              </text>
            </svg>
          </div>

          {/* Barras por dimensão */}
          <div className="space-y-3 md:col-span-2">
            {autoTrust.dimensions.map((dim) => {
              const barColor = !dim.hasData
                ? "#525866"
                : dim.subscore >= 75
                  ? "#35A878"
                  : dim.subscore >= 45
                    ? "#E5A23B"
                    : "#E05A50";
              return (
                <div key={dim.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#F3F4F6]">
                      {dim.label}{" "}
                      <span className="font-normal text-[#939BA3]">({dim.weight}%)</span>
                    </span>
                    <span className="font-mono text-[#D1D5DB]">
                      {dim.hasData ? `${dim.subscore}%` : "Sem dados"}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#292D33]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${dim.hasData ? Math.max(4, dim.subscore) : 0}%`,
                        backgroundColor: barColor
                      }}
                    />
                  </div>
                  <p className="text-[11px] text-[#939BA3]">{dim.explanation}</p>
                </div>
              );
            })}
          </div>
        </div>

        <p className="rounded-lg border border-[#363B42] bg-[#141619] px-3 py-2 text-[11px] text-[#939BA3]">
          {autoTrust.disclaimer}
        </p>
      </CardContent>
    </Card>
  );
}
