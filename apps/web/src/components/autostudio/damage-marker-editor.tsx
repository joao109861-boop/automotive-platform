"use client";

import { Plus, Trash2 } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import {
  DAMAGE_TYPE_OPTIONS,
  MAX_DAMAGE_MARKERS_PER_ASSET,
  MAX_DAMAGE_NOTES_LEN,
  type DamageMarkerPoint,
  type DamageTypeCode
} from "@/lib/damage-types";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";

export interface DamageMarkerEditorProps {
  imageUrl: string;
  damageType: DamageTypeCode;
  damageNotes: string;
  markers: readonly DamageMarkerPoint[];
  isEs?: boolean;
  onChange: (next: {
    damageType: DamageTypeCode;
    damageNotes: string;
    markers: DamageMarkerPoint[];
  }) => void;
}

function clamp01(v: number): number {
  return Math.max(0.02, Math.min(0.98, v));
}

export function DamageMarkerEditor({
  imageUrl,
  damageType,
  damageNotes,
  markers,
  isEs = false,
  onChange
}: DamageMarkerEditorProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number>(markers.length > 0 ? 0 : -1);
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);

  const activeIdx =
    markers.length === 0 ? -1 : selectedIdx >= 0 && selectedIdx < markers.length ? selectedIdx : 0;
  const activeMarker = activeIdx >= 0 ? markers[activeIdx] : null;

  function toNormalizedPoint(clientX: number, clientY: number): { x: number; y: number } | null {
    const el = containerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: clamp01((clientX - rect.left) / rect.width),
      y: clamp01((clientY - rect.top) / rect.height)
    };
  }

  function handleContainerClick(event: PointerEvent<HTMLDivElement>) {
    if (draggingIdx !== null) return;
    const pt = toNormalizedPoint(event.clientX, event.clientY);
    if (!pt) return;
    const next = [...markers];
    if (next.length === 0) {
      next.push({ x: pt.x, y: pt.y, r: 0.08 });
      setSelectedIdx(0);
    } else {
      const target = activeIdx >= 0 ? activeIdx : 0;
      const prev = next[target] ?? { x: 0.5, y: 0.5, r: 0.08 };
      next[target] = { x: pt.x, y: pt.y, r: prev.r };
    }
    onChange({ damageType, damageNotes, markers: next });
  }

  function handleAddMarker() {
    if (markers.length >= MAX_DAMAGE_MARKERS_PER_ASSET) return;
    const offset = (markers.length % 5) * 0.07;
    const newPt: DamageMarkerPoint = {
      x: clamp01(0.5 + (markers.length % 2 === 0 ? offset : -offset)),
      y: clamp01(0.5 + (markers.length >= 2 ? 0.08 : 0)),
      r: 0.08
    };
    const next = [...markers, newPt];
    setSelectedIdx(next.length - 1);
    onChange({ damageType, damageNotes, markers: next });
  }

  function handleRemoveSelected() {
    if (activeIdx < 0) return;
    const next = markers.filter((_, i) => i !== activeIdx);
    setSelectedIdx(next.length > 0 ? Math.max(0, activeIdx - 1) : -1);
    onChange({ damageType, damageNotes, markers: next });
  }

  function handleClearAll() {
    setSelectedIdx(-1);
    onChange({ damageType, damageNotes, markers: [] });
  }

  function handleRadiusChange(nextR: number) {
    if (activeIdx < 0 || !activeMarker) return;
    const next = [...markers];
    next[activeIdx] = { ...activeMarker, r: nextR };
    onChange({ damageType, damageNotes, markers: next });
  }

  function handleMarkerPointerDown(event: PointerEvent<HTMLButtonElement>, idx: number) {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelectedIdx(idx);
    setDraggingIdx(idx);
  }

  function handleMarkerPointerMove(event: PointerEvent<HTMLButtonElement>, idx: number) {
    if (draggingIdx !== idx) return;
    event.stopPropagation();
    const pt = toNormalizedPoint(event.clientX, event.clientY);
    if (!pt) return;
    const next = [...markers];
    const prev = next[idx];
    if (!prev) return;
    next[idx] = { x: pt.x, y: pt.y, r: prev.r };
    onChange({ damageType, damageNotes, markers: next });
  }

  function handleMarkerPointerUp(event: PointerEvent<HTMLButtonElement>, idx: number) {
    if (draggingIdx === idx) {
      event.stopPropagation();
      event.currentTarget.releasePointerCapture(event.pointerId);
      setDraggingIdx(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-[#F4F5F7]">
            Clique ou arraste os círculos para marcar os pontos na foto ({markers.length}/
            {MAX_DAMAGE_MARKERS_PER_ASSET})
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={markers.length >= MAX_DAMAGE_MARKERS_PER_ASSET}
              onClick={handleAddMarker}
              data-testid="damage-add-marker-btn"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Adicionar ponto
            </Button>
            {activeIdx >= 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleRemoveSelected}
                className="text-red-400 hover:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Remover ponto
              </Button>
            ) : null}
            {markers.length > 0 ? (
              <Button type="button" variant="ghost" size="sm" onClick={handleClearAll}>
                Limpar marcações
              </Button>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-center overflow-hidden rounded-lg border border-[#363B42] bg-[#121416] p-2">
          <div
            ref={containerRef}
            onPointerUp={handleContainerClick}
            className="relative inline-block max-w-full cursor-crosshair select-none leading-none touch-none"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt="Foto da avaria para marcação"
              draggable={false}
              className="block max-h-[52vh] h-auto max-w-full w-auto rounded object-contain"
            />
            {markers.map((pt, idx) => {
              const isSelected = idx === activeIdx;
              const sizePct = Math.max(4, Math.min(70, pt.r * 200));
              return (
                <button
                  key={idx}
                  type="button"
                  onPointerDown={(e) => handleMarkerPointerDown(e, idx)}
                  onPointerMove={(e) => handleMarkerPointerMove(e, idx)}
                  onPointerUp={(e) => handleMarkerPointerUp(e, idx)}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedIdx(idx);
                  }}
                  aria-label={`Ponto de avaria ${idx + 1}`}
                  style={{
                    left: `${pt.x * 100}%`,
                    top: `${pt.y * 100}%`,
                    width: `${sizePct}%`,
                    aspectRatio: "1 / 1",
                    transform: "translate(-50%, -50%)"
                  }}
                  className={`absolute flex cursor-grab items-start justify-end rounded-full border-2 active:cursor-grabbing ${
                    isSelected
                      ? "border-[#FF9140] bg-[#FF6B00]/25 ring-2 ring-[#FF9140]/50"
                      : "border-[#FF6B00] bg-[#FF6B00]/15"
                  }`}
                >
                  {markers.length > 1 ? (
                    <span className="-mr-2 -mt-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#FF6B00] text-[10px] font-bold text-[#121416] shadow">
                      {idx + 1}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {activeMarker ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#363B42] bg-[#1C1F23] px-3 py-2 text-xs">
            <label htmlFor="damage-marker-radius" className="text-[#969DA6]">
              Tamanho do círculo {markers.length > 1 ? `(ponto ${activeIdx + 1})` : ""}:
            </label>
            <input
              id="damage-marker-radius"
              type="range"
              min={0.02}
              max={0.3}
              step={0.01}
              value={activeMarker.r}
              onChange={(e) => handleRadiusChange(Number(e.target.value))}
              className="flex-1 accent-[#FF6B00]"
            />
            <span className="w-10 text-right font-semibold text-[#F4F5F7] tabular-nums">
              {Math.round(activeMarker.r * 100)}%
            </span>
          </div>
        ) : null}
      </div>

      <Select
        label={isEs ? "Tipo de daño / detalle" : "Tipo de avaria / detalhe"}
        value={damageType}
        onChange={(e) =>
          onChange({
            damageType: e.target.value as DamageTypeCode,
            damageNotes,
            markers: markers as DamageMarkerPoint[]
          })
        }
        data-testid="damage-editor-type-select"
        options={DAMAGE_TYPE_OPTIONS.map((opt) => ({
          value: opt.value,
          label: isEs ? opt.labelEs : opt.labelPt
        }))}
      />

      <div className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <label htmlFor="damage-editor-notes" className="font-medium text-[#F4F5F7]">
            {isEs
              ? "Nota explicativa (única para esta foto)"
              : "Nota explicativa (única para esta foto)"}
          </label>
          <span className="text-[11px] text-[#969DA6] tabular-nums">
            {damageNotes.length}/{MAX_DAMAGE_NOTES_LEN}
          </span>
        </div>
        <textarea
          id="damage-editor-notes"
          rows={3}
          maxLength={MAX_DAMAGE_NOTES_LEN}
          value={damageNotes}
          onChange={(e) =>
            onChange({
              damageType,
              damageNotes: e.target.value.slice(0, MAX_DAMAGE_NOTES_LEN),
              markers: markers as DamageMarkerPoint[]
            })
          }
          placeholder={
            isEs
              ? "Ej.: Paragolpes repintado, sin choque, solo roce."
              : "Ex.: Para-choque com pintura feita, não houve choque e somente ralado."
          }
          data-testid="damage-editor-notes-input"
          className="w-full rounded-lg border border-[#363B42] bg-[#1C1F23] px-3 py-2 text-xs text-[#F4F5F7] placeholder:text-[#6B7280] focus:border-[#FF6B00] focus:outline-none focus:ring-1 focus:ring-[#FF6B00]"
        />
      </div>
    </div>
  );
}
