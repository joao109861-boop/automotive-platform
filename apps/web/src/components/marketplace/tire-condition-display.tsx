"use client";

import { Disc } from "lucide-react";
import { getTireConditionMeta } from "@/lib/damage-types";

export interface TireConditionDisplayProps {
  frontTiresCondition?: string | null;
  rearTiresCondition?: string | null;
  isEs?: boolean;
}

export function TireConditionDisplay({
  frontTiresCondition,
  rearTiresCondition,
  isEs = false
}: TireConditionDisplayProps) {
  const front = getTireConditionMeta(frontTiresCondition, isEs);
  const rear = getTireConditionMeta(rearTiresCondition, isEs);

  if (!front && !rear) return null;

  return (
    <div
      className="space-y-2.5 rounded-lg border border-[#363B42] bg-[#1C1F23] p-3.5 text-xs"
      data-testid="tire-condition-display"
    >
      <p className="flex items-center gap-1.5 font-semibold text-[#F4F5F7]">
        <Disc className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
        Estado dos Pneus (Declarado pelo anunciante)
      </p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {front ? (
          <div className="space-y-1.5 rounded border border-[#363B42] bg-[#121416] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#969DA6]">Pneus dianteiros</span>
              <strong
                className="text-[11px] font-semibold"
                style={{ color: front.barColor }}
              >
                {front.label}
              </strong>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#282C31]">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${front.pct}%`, backgroundColor: front.barColor }}
              />
            </div>
          </div>
        ) : null}

        {rear ? (
          <div className="space-y-1.5 rounded border border-[#363B42] bg-[#121416] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#969DA6]">Pneus traseiros</span>
              <strong
                className="text-[11px] font-semibold"
                style={{ color: rear.barColor }}
              >
                {rear.label}
              </strong>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#282C31]">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${rear.pct}%`, backgroundColor: rear.barColor }}
              />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
