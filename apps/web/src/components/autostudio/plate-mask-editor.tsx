"use client";

import {
  clientPointToNormalized,
  computeRenderedImageRect,
  createTapPlateBBox,
  DEFAULT_MANUAL_PLATE_BBOX,
  drawNormalizedBBox,
  moveNormalizedBBox,
  resizeNormalizedBBox,
  type NormalizedBBox,
  type PlateMaskResizeCorner
} from "@automotive-platform/validation";
import { EyeOff, Loader2, Maximize2, Minimize2, RefreshCw, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Button } from "@/components/ui/button";

type DragMode =
  | { kind: "move"; startX: number; startY: number; initial: NormalizedBBox }
  | {
      kind: "resize";
      corner: PlateMaskResizeCorner;
      startX: number;
      startY: number;
      initial: NormalizedBBox;
    }
  | { kind: "draw"; startX: number; startY: number };

const CORNERS: readonly PlateMaskResizeCorner[] = ["nw", "ne", "sw", "se"];

export function PlateMaskEditor({
  imageUrl,
  plateDetected,
  bbox,
  detecting = false,
  confidence = null,
  manuallyAdjusted = false,
  onChange,
  onRunAutoDetect,
  onSkipDetect
}: {
  imageUrl: string;
  plateDetected: boolean;
  bbox: NormalizedBBox | null;
  detecting?: boolean;
  confidence?: number | null;
  manuallyAdjusted?: boolean;
  onChange: (next: { plateDetected: boolean; bbox: NormalizedBBox | null; manual: boolean }) => void;
  onRunAutoDetect?: () => void;
  onSkipDetect?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [drag, setDrag] = useState<DragMode | null>(null);
  const [expanded, setExpanded] = useState<boolean>(false);

  useEffect(() => {
    if (!expanded) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopImmediatePropagation();
        event.preventDefault();
        setExpanded(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [expanded]);

  function toNormalized(clientX: number, clientY: number): { nx: number; ny: number } | null {
    const el = imgRef.current ?? containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const img = imgRef.current;
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const rendered = computeRenderedImageRect(
        rect.width,
        rect.height,
        img.naturalWidth,
        img.naturalHeight
      );
      return clientPointToNormalized(clientX, clientY, {
        left: rect.left + rendered.left,
        top: rect.top + rendered.top,
        width: rendered.width,
        height: rendered.height
      });
    }

    return clientPointToNormalized(clientX, clientY, {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height
    });
  }

  function handleContainerPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!plateDetected || bbox || detecting) return;
    const pt = toNormalized(event.clientX, event.clientY);
    if (!pt) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ kind: "draw", startX: pt.nx, startY: pt.ny });
    onChange({
      plateDetected: true,
      bbox: createTapPlateBBox(pt.nx, pt.ny),
      manual: true
    });
  }

  function handleBoxPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!bbox || detecting) return;
    event.stopPropagation();
    const pt = toNormalized(event.clientX, event.clientY);
    if (!pt) return;
    containerRef.current?.setPointerCapture(event.pointerId);
    setDrag({ kind: "move", startX: pt.nx, startY: pt.ny, initial: [...bbox] as NormalizedBBox });
  }

  function handleCornerPointerDown(
    event: ReactPointerEvent<HTMLButtonElement>,
    corner: PlateMaskResizeCorner
  ) {
    if (!bbox || detecting) return;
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
      const drawn = drawNormalizedBBox(drag.startX, drag.startY, pt.nx, pt.ny);
      if (drawn) {
        onChange({ plateDetected: true, bbox: drawn, manual: true });
      }
      return;
    }

    const dx = pt.nx - drag.startX;
    const dy = pt.ny - drag.startY;

    if (drag.kind === "move") {
      onChange({
        plateDetected: true,
        bbox: moveNormalizedBBox(drag.initial, dx, dy),
        manual: true
      });
      return;
    }

    onChange({
      plateDetected: true,
      bbox: resizeNormalizedBBox(drag.initial, drag.corner, dx, dy),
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

  const interactiveStage = (isFullscreen: boolean) => (
    <div
      className={`flex w-full items-center justify-center overflow-hidden rounded-lg border border-[#363B42] bg-[#121416] p-3 ${
        isFullscreen ? "min-h-0 flex-1 border-[#282C31]" : ""
      }`}
    >
      <div
        ref={containerRef}
        onPointerDown={handleContainerPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`relative inline-block max-w-full leading-none select-none touch-none ${
          plateDetected && !bbox && !detecting ? "cursor-crosshair" : ""
        }`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imgRef}
          src={imageUrl}
          alt="Prévia para posicionamento da tarja da placa"
          draggable={false}
          className={
            isFullscreen
              ? "block h-auto max-h-[76dvh] w-auto max-w-[94vw]"
              : "block h-auto max-h-[52dvh] w-auto max-w-full sm:max-h-[380px]"
          }
        />

        {detecting ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#121416]/60 px-3 backdrop-blur-[1px]">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#FF6B00]/60 bg-[#1C1F23] px-3 py-1.5 text-center text-xs font-medium text-[#FF9140]">
              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
              Analisando placa localmente (YOLOv9)...
            </span>
            {onSkipDetect ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onSkipDetect}
                data-testid="plate-skip-detect-btn"
                className="h-8 bg-[#1C1F23]/95 text-[11px]"
              >
                Posicionar manualmente
              </Button>
            ) : null}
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
            className={`absolute cursor-move touch-none rounded-[4px] border-2 border-[#FF6B00] bg-[#121416]/90 shadow-lg ${
              drag ? "ring-2 ring-[#FF9140]/70" : ""
            }`}
          >
            <div className="h-[22%] w-full bg-[#FF6B00]" />
            <div className="flex h-[78%] items-center justify-center overflow-hidden px-0.5">
              <span className="truncate text-[8px] font-bold tracking-wider text-[#F4F5F7]">
                AUTOPLATFORM
              </span>
            </div>

            {CORNERS.map((corner) => {
              const posClass =
                corner === "nw"
                  ? "left-0 top-0 cursor-nwse-resize"
                  : corner === "ne"
                    ? "left-full top-0 cursor-nesw-resize"
                    : corner === "sw"
                      ? "left-0 top-full cursor-nesw-resize"
                      : "left-full top-full cursor-nwse-resize";
              return (
                <button
                  key={corner}
                  type="button"
                  aria-label={`Redimensionar tarja (${corner})`}
                  onPointerDown={(e) => handleCornerPointerDown(e, corner)}
                  className={`absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] ${posClass}`}
                >
                  <span className="h-3.5 w-3.5 rounded-full border-2 border-[#121416] bg-[#FF9140] shadow-md transition-transform active:scale-125" />
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );

  const toolbar = (isFullscreen: boolean) => (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#363B42] bg-[#1C1F23] px-2.5 py-2 text-[11px]">
      <span className="inline-flex items-center gap-1.5 text-[#D1D5DB]">
        {detecting ? (
          <Loader2 className="h-3 w-3 shrink-0 animate-spin text-[#FF9140]" aria-hidden="true" />
        ) : plateDetected ? (
          <Sparkles className="h-3 w-3 shrink-0 text-[#FF9140]" aria-hidden="true" />
        ) : (
          <EyeOff className="h-3 w-3 shrink-0 text-[#969DA6]" aria-hidden="true" />
        )}
        {statusText}
      </span>

      <div className="flex flex-wrap items-center gap-1.5">
        {!isFullscreen ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setExpanded(true)}
            data-testid="plate-expand-btn"
            className="h-7 px-2 text-[11px]"
          >
            <Maximize2 className="h-3 w-3" aria-hidden="true" />
            Expandir
          </Button>
        ) : null}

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
                bbox: [...DEFAULT_MANUAL_PLATE_BBOX] as NormalizedBBox,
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
  );

  return (
    <div className="space-y-2" data-testid="plate-mask-editor">
      {!expanded ? (
        <>
          {interactiveStage(false)}
          {toolbar(false)}
        </>
      ) : (
        <div
          className="fixed inset-0 z-[60] flex flex-col items-center justify-between gap-3 bg-[#121416]/95 p-3 sm:p-6 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Ajuste fino da tarja da placa"
        >
          <div className="flex w-full max-w-5xl items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-[#F4F5F7]">Ajuste fino da tarja</p>
              <p className="text-[11px] text-[#969DA6]">
                Arraste a tarja ou os cantos laranja para cobrir exatamente a placa.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="primary"
              onClick={() => setExpanded(false)}
              data-testid="plate-collapse-btn"
            >
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              Concluir
            </Button>
          </div>
          <div className="flex min-h-0 w-full max-w-5xl flex-1 items-center justify-center">
            {interactiveStage(true)}
          </div>
          <div className="w-full max-w-5xl">{toolbar(true)}</div>
        </div>
      )}

      {plateDetected && !expanded ? (
        <p className="text-[10px] text-[#969DA6]">
          Arraste a tarja ou os cantos laranja para ajustar exatamente sobre a placa. A correção
          manual fica salva para manter a anonimização fiel em todas as versões.
        </p>
      ) : null}
    </div>
  );
}
