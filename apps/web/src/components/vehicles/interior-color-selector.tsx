"use client";

import { useId } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import { cn } from "@/lib/cn";

export interface InteriorColorOption {
  value: string;
  labelPt: string;
  labelEs: string;
  hex: string;
}

export const STANDARD_INTERIOR_COLORS: readonly InteriorColorOption[] = [
  { value: "Preto", labelPt: "Preto", labelEs: "Negro", hex: "#17191E" },
  { value: "Cinza", labelPt: "Cinza", labelEs: "Gris", hex: "#6B7280" },
  { value: "Bege", labelPt: "Bege", labelEs: "Beige", hex: "#D8C8AE" },
  {
    value: "Caramelo",
    labelPt: "Caramelo / Terracota",
    labelEs: "Caramelo / Terracota",
    hex: "#9A5B2C"
  },
  { value: "Marrom", labelPt: "Marrom", labelEs: "Marrón", hex: "#5C3A21" },
  { value: "Branco", labelPt: "Branco / Gelo", labelEs: "Blanco / Hielo", hex: "#E5E7EB" },
  { value: "Vermelho", labelPt: "Vermelho", labelEs: "Rojo", hex: "#991B1B" },
  { value: "Bicolor", labelPt: "Bicolor / Outro", labelEs: "Bicolor / Otro", hex: "#9CA3AF" }
];

export interface InteriorColorSelectorProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  locale: SupportedLocale;
  testId?: string;
}

export function InteriorColorSelector({
  label,
  value,
  onChange,
  locale,
  testId
}: InteriorColorSelectorProps) {
  const selectId = useId();
  const isEs = locale === "es-PY";
  const selectedColor = STANDARD_INTERIOR_COLORS.find((c) => c.value === value) ?? null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={selectId} className="block text-xs font-medium text-[#F4F5F7]">
          {label}
        </label>
        {selectedColor ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] text-[#969DA6]">
            <span
              className="h-3 w-3 rounded-full border border-[#454C55]"
              style={{ backgroundColor: selectedColor.hex }}
              aria-hidden="true"
            />
            {isEs ? selectedColor.labelEs : selectedColor.labelPt}
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-2">
        <span
          className="h-8 w-8 shrink-0 rounded-full border border-[#454C55]"
          style={{ backgroundColor: selectedColor?.hex ?? "transparent" }}
          aria-hidden="true"
        />
        <select
          id={selectId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          data-testid={testId}
          className={cn(
            "h-10 w-full rounded-lg border border-[#363B42] bg-[#1C1F23] px-3 text-sm text-[#F4F5F7]",
            "hover:border-[#454C55] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
          )}
        >
          <option value="" className="bg-[#1C1F23] text-[#969DA6]">
            {isEs ? "Selecciona el interior" : "Selecione o interior"}
          </option>
          {STANDARD_INTERIOR_COLORS.map((color) => (
            <option key={color.value} value={color.value} className="bg-[#1C1F23] text-[#F4F5F7]">
              {isEs ? color.labelEs : color.labelPt}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label={label}>
        {STANDARD_INTERIOR_COLORS.map((color) => {
          const isSelected = value === color.value;
          const colorLabel = isEs ? color.labelEs : color.labelPt;
          return (
            <button
              key={color.value}
              type="button"
              onClick={() => onChange(isSelected ? "" : color.value)}
              aria-label={colorLabel}
              aria-pressed={isSelected}
              title={colorLabel}
              className={cn(
                "h-5 w-5 rounded-full border transition",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] focus-visible:ring-offset-1 focus-visible:ring-offset-[#121416]",
                isSelected
                  ? "scale-110 border-[#FF6B00] ring-2 ring-[#FF6B00]/60"
                  : "border-[#454C55] hover:scale-105 hover:border-[#969DA6]"
              )}
              style={{ backgroundColor: color.hex }}
            />
          );
        })}
      </div>
    </div>
  );
}
