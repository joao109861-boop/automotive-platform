"use client";

import { EyeOff, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { NormalizedBBox } from "@/lib/plate-detector";
import { Button } from "@/components/ui/button";

type DragMode =
  | { kind: "move"; startX: number; startY: number; initial: NormalizedBBox }
  | { kind: "resize"; corner: "nw" | "ne" | "sw" | "se"; startX: number; startY: number; initial: NormalizedBBox }
  | { kind: "draw"; startX: number; startY: number };

const MIN_W = 0.04;
const MIN_H = 0.03;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export function PlateMaskEditor({
  imageUrl,
  plateDetected,
  bbox,
  detecting = false,
  confidence = null,
  manuallyAdjusted = false,
  onChange,
  onRunAutoDetect
}: {
  imageUrl: string;
  plateDetected: boolean;
  bbox: NormalizedBBox | null;
  detecting?: boolean;
  confidence?: number | null;
  manuallyAdjusted?: boolean;
  onChange: (next: { plateDetected: boolean; bbox: NormalizedBBox | null; manual: boolean }) => void;
  onRunAutoDetect?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<DragMode | null>(null);

  function toNormalized(clientX: number, clientY: number): { nx: number; ny: number } | null {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      nx: clamp01((clientX - rect.left) / rect.width),
      ny: clamp01((clientY - rect.top) / rect.height)
    };
  }

  function handleContainerPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!plateDetected || bbox) return;
    const pt = toNormalized(event.clientX, event.clientY);
    if (!pt) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ kind: "draw", startX: pt.nx, startY: pt.ny });
    const x1 = clamp01(pt.nx - 0.08);
    const y1 = clamp01(pt.ny - 0.035);
    const x2 = clamp01(pt.nx + 0.08);
    const y2 = clamp01(pt.ny + 0.035);
    onChange({
      plateDetected: true,
      bbox: [x1, y1, Math.max(x1 + MIN_W, x2), Math.max(y1 + MIN_H, y2)],
      manual: true
    });
  }

  function handleBoxPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!bbox) return;
    event.stopPropagation();
    const pt = toNormalized(event.clientX, event.clientY);
    if (!pt) return;
    containerRef.current?.setPointerCapture(event.pointerId);
    setDrag({ kind: "move", startX: pt.nx, startY: pt.ny, initial: [...bbox] as NormalizedBBox });
  }

  function handleCornerPointerDown(
    event: ReactPointerEvent<HTMLButtonElement>,
    corner: "nw" | "ne" | "sw" | "se"
  ) {
    if (!bbox) return;
    event.stopPropagation();
    const pt = toNormalized(event.clientX, event.clientY);
    if (!pt) return;
    containerRef.current?.setPointerCapture(event.pointerId);
    setDrag({
      kind: "resize",
      corner,
      startX: pt.nx,
      startY: pt.ny,
      initial: [...bbox] as NormalizedBBox
    });
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drag) return;
    const pt = toNormalized(event.clientX, event.clientY);
    if (!pt) return;

    if (drag.kind === "draw") {
      const x1 = Math.min(drag.startX, pt.nx);
      const y1 = Math.min(drag.startY, pt.ny);
      const x2 = Math.max(drag.startX, pt.nx);
      const y2 = Math.max(drag.startY, pt.ny);
      if (x2 - x1 >= MIN_W && y2 - y1 >= MIN_H) {
        onChange({ plateDetected: true, bbox: [x1, y1, x2, y2], manual: true });
      }
      return;
    }

    const dx = pt.nx - drag.startX;
    const dy = pt.ny - drag.startY;
    const [ix1, iy1, ix2, iy2] = drag.initial;

    if (drag.kind === "move") {
      const w = ix2 - ix1;
      const h = iy2 - iy1;
      const nx1 = Math.max(0, Math.min(1 - w, ix1 + dx));
      const ny1 = Math.max(0, Math.min(1 - h, iy1 + dy));
      onChange({
        plateDetected: true,
        bbox: [nx1, ny1, nx1 + w, ny1 + h],
        manual: true
      });
      return;
    }

    let x1 = ix1;
    let y1 = iy1;
    let x2 = ix2;
    let y2 = iy2;
    if (drag.corner === "nw" || drag.corner === "sw") {
      x1 = Math.max(0, Math.min(ix2 - MIN_W, ix1 + dx));
    }
    if (drag.corner === "ne" || drag.corner === "se") {
      x2 = Math.min(1, Math.max(ix1 + MIN_W, ix2 + dx));
    }
    if (drag.corner === "nw" || drag.corner === "ne") {
      y1 = Math.max(0, Math.min(iy2 - MIN_H, iy1 + dy));
    }
    if (drag.corner === "sw" || drag.corner === "se") {
      y2 = Math.min(1, Math.max(iy1 + MIN_H, iy2 + dy));
    }
    onChange({
      plateDetected: true,
      bbox: [x1, y1, x2, y2],
      manual: true
    });
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    if (!drag) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDrag(null);
  }

  const statusText = detecting
    ? "Detectando placa com IA local (YOLOv9)..."
    : !plateDetected
      ? "Nenhuma placa marcada nesta foto."
      : manuallyAdjusted
        ? "Tarja ajustada manualmente"
        : confidence !== null && confidence > 0
          ? `Placa detectada pela IA (${Math.round(confidence * 100)}%)`
          : "Posicione a tarja sobre a placa";

  return (
    <div className="space-y-2" data-testid="plate-mask-editor">
      <div
        ref={containerRef}
        onPointerDown={handleContainerPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative w-full overflow-hidden rounded-lg border border-[#363B42] bg-[#121416] select-none touch-none ${
          plateDetected && !bbox ? "cursor-crosshair" : ""
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrl}
          alt="Prévia para posicionamento da tarja da placa"
          draggable={false}
          className="block h-auto max-h-[380px] w-full object-contain"
        />

        {detecting ? (
          <div className="absolute inset-0 flex items-center justify-center bg-[#121416]/55 backdrop-blur-[1px]">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#FF6B00]/60 bg-[#1C1F23] px-3 py-1.5 text-xs font-medium text-[#FF9140]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Analisando placa localmente (YOLOv9)...
            </span>
          </div>
        ) : null}

        {plateDetected && bbox ? (
          <div
            onPointerDown={handleBoxPointerDown}
            role="presentation"
            data-testid="plate-mask-box"
            style={{
              left: `${bbox[0] * 100}%`,
              top: `${bbox[1] * 100}%`,
              width: `${(bbox[2] - bbox[0]) * 100}%`,
              height: `${(bbox[3] - bbox[1]) * 100}%`
            }}
            className="absolute cursor-move rounded-[4px] border-2 border-[#FF6B00] bg-[#121416]/90 shadow-lg"
          >
            <div className="h-[22%] w-full bg-[#FF6B00]" />
            <div className="flex h-[78%] items-center justify-center overflow-hidden px-0.5">
              <span className="truncate text-[8px] font-bold tracking-wider text-[#F4F5F7]">
                AUTOPLATFORM
              </span>
            </div>

            {(["nw", "ne", "sw", "se"] as const).map((corner) => {
              const posClass =
                corner === "nw"
                  ? "-left-1.5 -top-1.5 cursor-nwse-resize"
                  : corner === "ne"
                    ? "-right-1.5 -top-1.5 cursor-nesw-resize"
                    : corner === "sw"
                      ? "-bottom-1.5 -left-1.5 cursor-nesw-resize"
                      : "-bottom-1.5 -right-1.5 cursor-nwse-resize";
              return (
                <button
                  key={corner}
                  type="button"
                  aria-label={`Redimensionar tarja (${corner})`}
                  onPointerDown={(e) => handleCornerPointerDown(e, corner)}
                  className={`absolute h-3 w-3 rounded-full border border-[#121416] bg-[#FF9140] shadow ${posClass}`}
                />
              );
            })}
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] px-2.5 py-2 text-[11px]">
        <span className="inline-flex items-center gap-1.5 text-[#D1D5DB]">
          {detecting ? (
            <Loader2 className="h-3 w-3 animate-spin text-[#FF9140]" aria-hidden="true" />
          ) : plateDetected ? (
            <Sparkles className="h-3 w-3 text-[#FF9140]" aria-hidden="true" />
          ) : (
            <EyeOff className="h-3 w-3 text-[#969DA6]" aria-hidden="true" />
          )}
          {statusText}
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          {onRunAutoDetect ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={detecting}
              onClick={onRunAutoDetect}
              data-testid="plate-redetect-btn"
              className="h-7 px-2 text-[11px]"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              Re-detectar IA
            </Button>
          ) : null}

          {plateDetected ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onChange({ plateDetected: false, bbox: null, manual: true })}
              data-testid="plate-mark-none-btn"
              className="h-7 px-2 text-[11px]"
            >
              Sem placa
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() =>
                onChange({
                  plateDetected: true,
                  bbox: [0.32, 0.56, 0.56, 0.66],
                  manual: true
                })
              }
              data-testid="plate-mark-manual-btn"
              className="h-7 px-2 text-[11px]"
            >
              Marcar placa manual
            </Button>
          )}
        </div>
      </div>

      {plateDetected ? (
        <p className="text-[10px] text-[#969DA6]">
          Arraste a tarja ou os cantos laranja para ajustar exatamente sobre a placa. A correção
          manual fica salva para melhorar a detecção futura.
        </p>
      ) : null}
    </div>
  );
}
