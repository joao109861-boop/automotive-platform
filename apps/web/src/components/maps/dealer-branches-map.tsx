"use client";

import dynamic from "next/dynamic";
import type { MapBranchPin } from "./branch-map-canvas";

const BranchMapCanvas = dynamic(() => import("./branch-map-canvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-64 w-full items-center justify-center rounded-lg border border-[#363B42] bg-[#121416] text-xs text-[#969DA6]">
      Carregando mapa das filiais...
    </div>
  )
});

export function DealerBranchesMap({ pins }: { pins: MapBranchPin[] }) {
  if (pins.length === 0) return null;
  const first = pins[0]!;
  return (
    <div className="space-y-2" data-testid="dealer-branches-map">
      <BranchMapCanvas
        latitude={first.latitude}
        longitude={first.longitude}
        interactive={false}
        pins={pins}
        heightClassName="h-64"
      />
    </div>
  );
}
