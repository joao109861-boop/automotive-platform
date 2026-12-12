import type { ReactNode } from "react";
import { Badge } from "./badge";

export interface KpiCardProps {
  label: string;
  value: string | number | null;
  noDataLabel: string;
  deltaLabel?: string;
  isSynthetic?: boolean;
  syntheticLabel?: string;
  icon?: ReactNode;
}

export function KpiCard({
  label,
  value,
  noDataLabel,
  deltaLabel,
  isSynthetic = false,
  syntheticLabel = "Demo",
  icon
}: KpiCardProps) {
  return (
    <div className="rounded-xl border border-[#363B42] bg-[#282C31] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[#969DA6]">{label}</span>
        {icon ? <span className="text-[#FF9140]">{icon}</span> : null}
      </div>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <p className="text-2xl font-bold text-[#F4F5F7] tabular-nums">
          {value === null ? noDataLabel : value}
        </p>
        {isSynthetic && value !== null ? <Badge variant="synthetic">{syntheticLabel}</Badge> : null}
      </div>
      {deltaLabel && value !== null ? (
        <p className="mt-1 text-xs text-[#969DA6]">{deltaLabel}</p>
      ) : null}
    </div>
  );
}
