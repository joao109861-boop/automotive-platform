"use client";

import { ArrowLeftRight, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCompare } from "@/components/compare-context";

export function CompareTray() {
  const pathname = usePathname();
  const {
    items,
    maxItems,
    isAuthenticated,
    hydrated,
    limitReachedNotice,
    clearLimitNotice,
    removeCompareItem,
    clearCompare,
    buildCompareHref
  } = useCompare();

  if (!hydrated || items.length === 0 || pathname === "/compare") {
    return null;
  }

  return (
    <aside
      aria-label="Bandeja de comparação"
      data-testid="global-compare-tray"
      className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-4xl -translate-x-1/2 rounded-xl border border-[#FF6B00]/60 bg-[#1C1F23]/95 p-3 shadow-2xl backdrop-blur"
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-[#FF9140] tabular-nums">
            Comparar ({items.length}/{maxItems})
          </span>
          {items.map((item) => (
            <span
              key={`${item.itemType}:${item.itemId}`}
              className="inline-flex max-w-[200px] items-center gap-1 rounded-full border border-[#363B42] bg-[#282C31] px-2.5 py-1 text-[11px] text-[#F4F5F7]"
            >
              <span className="truncate">{item.title}</span>
              <button
                type="button"
                onClick={() => removeCompareItem(item.itemType, item.itemId)}
                aria-label={`Remover ${item.title} da comparação`}
                className="rounded-full p-0.5 text-[#969DA6] hover:bg-[#363B42] hover:text-[#F4F5F7]"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={clearCompare}
            className="rounded-lg border border-[#363B42] px-2.5 py-1.5 text-[11px] font-medium text-[#969DA6] hover:border-[#FF9140] hover:text-[#F4F5F7]"
          >
            Limpar
          </button>
          <Link
            href={buildCompareHref()}
            data-testid="global-compare-tray-submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B00] px-3.5 py-1.5 text-xs font-semibold text-[#121416] transition-colors hover:bg-[#FF9140]"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            {items.length >= 2 ? "Comparar agora" : "Escolher 2º"}
          </Link>
        </div>
      </div>

      {limitReachedNotice ? (
        <div
          className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#363B42] pt-2 text-[11px]"
          role="status"
        >
          <span className="text-[#FF9140]">
            {isAuthenticated
              ? "Limite máximo de 6 veículos atingido."
              : "Visitantes podem comparar até 2 veículos. Faça login para comparar até 6."}
          </span>
          <div className="flex items-center gap-2">
            {!isAuthenticated ? (
              <Link
                href="/auth/login?next=/compare"
                className="font-semibold text-[#FF9140] underline"
              >
                Entrar →
              </Link>
            ) : null}
            <button
              type="button"
              onClick={clearLimitNotice}
              className="text-[#969DA6] hover:text-[#F4F5F7]"
            >
              Fechar
            </button>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
