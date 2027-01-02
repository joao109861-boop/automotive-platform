"use client";

import { ChevronLeft, ChevronRight, Eye, EyeOff, X, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState, type TouchEvent } from "react";
import { createPortal } from "react-dom";
import type { DamageMarkerPoint } from "@/lib/damage-types";
import { Badge } from "@/components/ui/badge";

export interface LightboxPhotoItem {
  id: string;
  url: string;
  alt: string;
  title?: string;
  badgeLabel?: string;
  badgeVariant?: "default" | "accent" | "ok" | "warning";
  subtitle?: string | null;
  damageMarkers?: readonly DamageMarkerPoint[];
}

export interface PhotoLightboxProps {
  items: readonly LightboxPhotoItem[];
  activeIndex: number | null;
  onClose: () => void;
  onIndexChange?: (nextIndex: number) => void;
}

export function PhotoLightbox({
  items,
  activeIndex,
  onClose,
  onIndexChange
}: PhotoLightboxProps) {
  const [internalIndex, setInternalIndex] = useState<number>(activeIndex ?? 0);
  const [zoomed, setZoomed] = useState<boolean>(false);
  const [showMarkers, setShowMarkers] = useState<boolean>(true);
  const [prevActiveIndex, setPrevActiveIndex] = useState<number | null>(activeIndex);
  const touchStartRef = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastTapRef = useRef<{ x: number; y: number; t: number } | null>(null);

  if (activeIndex !== prevActiveIndex) {
    setPrevActiveIndex(activeIndex);
    setZoomed(false);
    setShowMarkers(true);
    if (activeIndex !== null) {
      setInternalIndex(Math.max(0, Math.min(Math.max(0, items.length - 1), activeIndex)));
    }
  }

  const isOpen = activeIndex !== null && items.length > 0;
  const currentIndex =
    isOpen
      ? Math.max(0, Math.min(items.length - 1, onIndexChange ? activeIndex : internalIndex))
      : 0;
  const currentItem = isOpen ? items[currentIndex] : null;

  function goToIndex(next: number) {
    if (items.length <= 1) return;
    const wrapped = (next + items.length) % items.length;
    setZoomed(false);
    setShowMarkers(true);
    if (onIndexChange) {
      onIndexChange(wrapped);
    } else {
      setInternalIndex(wrapped);
    }
  }

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        onClose();
      } else if (event.key === "ArrowLeft" && items.length > 1) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const prev = (currentIndex - 1 + items.length) % items.length;
        setZoomed(false);
        if (onIndexChange) {
          onIndexChange(prev);
        } else {
          setInternalIndex(prev);
        }
      } else if (event.key === "ArrowRight" && items.length > 1) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const next = (currentIndex + 1) % items.length;
        setZoomed(false);
        if (onIndexChange) {
          onIndexChange(next);
        } else {
          setInternalIndex(next);
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [isOpen, currentIndex, items.length, onClose, onIndexChange]);

  function handleTouchStart(event: TouchEvent<HTMLDivElement>) {
    if (zoomed || event.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const touch = event.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY, t: event.timeStamp };
  }

  function handleTouchEnd(event: TouchEvent<HTMLDivElement>) {
    if (zoomed || !touchStartRef.current || event.changedTouches.length !== 1) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const start = touchStartRef.current;
    touchStartRef.current = null;

    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (absX > 50 && absX > absY * 1.2 && items.length > 1) {
      goToIndex(dx < 0 ? currentIndex + 1 : currentIndex - 1);
      return;
    }
    if (dy > 80 && dy > absX * 1.5) {
      onClose();
      return;
    }

    if (absX < 12 && absY < 12) {
      const prevTap = lastTapRef.current;
      if (
        prevTap &&
        event.timeStamp - prevTap.t < 280 &&
        Math.abs(touch.clientX - prevTap.x) < 28 &&
        Math.abs(touch.clientY - prevTap.y) < 28
      ) {
        lastTapRef.current = null;
        setZoomed(true);
      } else {
        lastTapRef.current = { x: touch.clientX, y: touch.clientY, t: event.timeStamp };
      }
    }
  }

  if (!isOpen || !currentItem || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={currentItem.title || currentItem.alt || "Foto em tamanho real"}
      data-testid="photo-lightbox-overlay"
      className="fixed inset-0 z-[70] flex flex-col bg-black/95 text-[#F4F5F7] backdrop-blur-sm"
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)"
      }}
    >
      {/* Barra superior */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#121416]/80 px-3 py-2.5 sm:px-5">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <span className="shrink-0 rounded-md bg-white/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-[#F4F5F7]">
            {currentIndex + 1} / {items.length}
          </span>
          {currentItem.title ? (
            <span className="truncate text-xs font-semibold text-[#F4F5F7] sm:text-sm">
              {currentItem.title}
            </span>
          ) : null}
          {currentItem.badgeLabel ? (
            <Badge variant={currentItem.badgeVariant ?? "default"}>
              {currentItem.badgeLabel}
            </Badge>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {currentItem.damageMarkers && currentItem.damageMarkers.length > 0 ? (
            <button
              type="button"
              onClick={() => setShowMarkers((prev) => !prev)}
              aria-label={showMarkers ? "Ocultar destaque" : "Mostrar destaque"}
              data-testid="lightbox-markers-toggle"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#1C1F23] px-3 text-xs font-semibold text-[#F4F5F7] transition hover:border-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
            >
              {showMarkers ? (
                <>
                  <EyeOff className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                  <span className="hidden sm:inline">Ocultar destaque</span>
                </>
              ) : (
                <>
                  <Eye className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                  <span className="hidden sm:inline">Mostrar destaque</span>
                </>
              )}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setZoomed((prev) => !prev)}
            aria-label={zoomed ? "Ajustar à tela" : "Tamanho real (100%)"}
            data-testid="lightbox-zoom-toggle"
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#1C1F23] px-3 text-xs font-semibold text-[#F4F5F7] transition hover:border-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
          >
            {zoomed ? (
              <>
                <ZoomOut className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                <span className="hidden sm:inline">Ajustar à tela</span>
              </>
            ) : (
              <>
                <ZoomIn className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                <span className="hidden sm:inline">Tamanho real (100%)</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            data-testid="lightbox-close-btn"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-white/15 bg-[#1C1F23] text-[#F4F5F7] transition hover:border-[#FF9140] hover:text-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Área principal da imagem */}
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            onClose();
          }
        }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {zoomed ? (
          <div
            className="flex h-full w-full touch-pan-x touch-pan-y items-start justify-start overflow-auto p-4 sm:justify-center"
            onClick={(event) => {
              if (event.target === event.currentTarget) {
                onClose();
              }
            }}
          >
            <div className="relative inline-block leading-none">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={currentItem.url}
                alt={currentItem.alt}
                onDoubleClick={() => setZoomed(false)}
                onClick={() => setZoomed(false)}
                className="max-h-none max-w-none min-w-[125%] cursor-zoom-out select-none rounded sm:min-w-0"
                draggable={false}
              />
              {showMarkers && currentItem.damageMarkers && currentItem.damageMarkers.length > 0 ? (
                <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                  {currentItem.damageMarkers.map((pt, idx) => {
                    const sizePct = Math.max(4, Math.min(70, pt.r * 200));
                    return (
                      <div
                        key={idx}
                        style={{
                          left: `${pt.x * 100}%`,
                          top: `${pt.y * 100}%`,
                          width: `${sizePct}%`,
                          aspectRatio: "1 / 1",
                          transform: "translate(-50%, -50%)"
                        }}
                        className="absolute flex items-start justify-end rounded-full border-2 border-[#FF6B00] bg-[#FF6B00]/15 shadow-[0_0_0_1px_rgba(18,20,22,0.85)]"
                      >
                        {currentItem.damageMarkers!.length > 1 ? (
                          <span className="-mr-2 -mt-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#FF6B00] text-[10px] font-bold text-[#121416] shadow">
                            {idx + 1}
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="relative inline-block leading-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={currentItem.url}
              alt={currentItem.alt}
              onDoubleClick={() => setZoomed(true)}
              className="max-h-[80vh] max-w-[94vw] cursor-zoom-in select-none rounded object-contain shadow-2xl"
              draggable={false}
            />
            {showMarkers && currentItem.damageMarkers && currentItem.damageMarkers.length > 0 ? (
              <div className="pointer-events-none absolute inset-0" aria-hidden="true">
                {currentItem.damageMarkers.map((pt, idx) => {
                  const sizePct = Math.max(4, Math.min(70, pt.r * 200));
                  return (
                    <div
                      key={idx}
                      style={{
                        left: `${pt.x * 100}%`,
                        top: `${pt.y * 100}%`,
                        width: `${sizePct}%`,
                        aspectRatio: "1 / 1",
                        transform: "translate(-50%, -50%)"
                      }}
                      className="absolute flex items-start justify-end rounded-full border-2 border-[#FF6B00] bg-[#FF6B00]/15 shadow-[0_0_0_1px_rgba(18,20,22,0.85)]"
                    >
                      {currentItem.damageMarkers!.length > 1 ? (
                        <span className="-mr-2 -mt-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#FF6B00] text-[10px] font-bold text-[#121416] shadow">
                          {idx + 1}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        )}

        {items.length > 1 ? (
          <>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                goToIndex(currentIndex - 1);
              }}
              aria-label="Foto anterior"
              data-testid="lightbox-prev-btn"
              className="absolute left-2 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/65 text-[#F4F5F7] transition hover:border-[#FF9140] hover:bg-black/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] sm:left-4"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                goToIndex(currentIndex + 1);
              }}
              aria-label="Próxima foto"
              data-testid="lightbox-next-btn"
              className="absolute right-2 top-1/2 flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/65 text-[#F4F5F7] transition hover:border-[#FF9140] hover:bg-black/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] sm:right-4"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </>
        ) : null}
      </div>

      {/* Rodapé */}
      <div className="shrink-0 space-y-1 border-t border-white/10 bg-[#121416]/80 px-4 py-2.5 text-center">
        {currentItem.subtitle ? (
          <p className="text-xs font-medium text-amber-200">{currentItem.subtitle}</p>
        ) : null}
        <p className="text-[11px] text-[#969DA6]">
          Toque duplo ou clique na lupa para tamanho real · ESC para fechar
        </p>
      </div>
    </div>,
    document.body
  );
}
