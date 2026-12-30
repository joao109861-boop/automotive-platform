"use client";

import { Eye, EyeOff, Maximize2 } from "lucide-react";
import { useState } from "react";
import type { DamageMarkerPoint } from "@/lib/damage-types";

export interface DamagePhotoOverlayProps {
  src: string;
  alt: string;
  markers?: readonly DamageMarkerPoint[];
  onExpand?: () => void;
  expandTestId?: string;
  maxHeightClass?: string;
}

export function DamagePhotoOverlay({
  src,
  alt,
  markers = [],
  onExpand,
  expandTestId,
  maxHeightClass = "max-h-60"
}: DamagePhotoOverlayProps) {
  const [showMarkers, setShowMarkers] = useState(true);
  const hasMarkers = markers.length > 0;

  return (
    <div className="relative flex min-h-36 w-full items-center justify-center overflow-hidden rounded bg-[#121416] p-1">
      <div className="relative inline-block max-w-full leading-none">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          onClick={onExpand}
          className={`block ${maxHeightClass} h-auto max-w-full w-auto cursor-zoom-in rounded object-contain`}
        />
        {hasMarkers && showMarkers ? (
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {markers.map((pt, idx) => {
              const sizePct = Math.max(4, Math.min(70, pt.r * 200));
              return (
                <div
                  key={`${idx}-${pt.x}-${pt.y}`}
                  style={{
                    left: `${pt.x * 100}%`,
                    top: `${pt.y * 100}%`,
                    width: `${sizePct}%`,
                    aspectRatio: "1 / 1",
                    transform: "translate(-50%, -50%)"
                  }}
                  className="absolute flex items-start justify-end rounded-full border-2 border-[#FF6B00] bg-[#FF6B00]/15 shadow-[0_0_0_1px_rgba(18,20,22,0.85)]"
                >
                  {markers.length > 1 ? (
                    <span className="-mr-1.5 -mt-1.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#FF6B00] text-[10px] font-bold text-[#121416] shadow">
                      {idx + 1}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : null}
      </div>

      {hasMarkers ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setShowMarkers((prev) => !prev);
          }}
          aria-label={showMarkers ? "Ocultar destaque" : "Mostrar destaque"}
          title={showMarkers ? "Ocultar destaque" : "Mostrar destaque"}
          data-testid="damage-markers-toggle-btn"
          className="absolute left-2 top-2 inline-flex h-7 items-center gap-1 rounded-md border border-white/15 bg-black/75 px-2 text-[10px] font-semibold text-[#F4F5F7] transition hover:border-[#FF9140] hover:text-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
        >
          {showMarkers ? (
            <>
              <EyeOff className="h-3 w-3" aria-hidden="true" />
              Ocultar destaque
            </>
          ) : (
            <>
              <Eye className="h-3 w-3" aria-hidden="true" />
              Mostrar destaque
            </>
          )}
        </button>
      ) : null}

      {onExpand ? (
        <button
          type="button"
          onClick={onExpand}
          aria-label="Ver foto em tamanho real"
          title="Ver em tamanho real"
          data-testid={expandTestId}
          className="absolute right-2 top-2 inline-flex min-h-8 min-w-8 items-center justify-center rounded-md border border-white/15 bg-black/70 text-[#F4F5F7] transition hover:border-[#FF9140] hover:text-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
        >
          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
