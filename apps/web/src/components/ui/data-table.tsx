"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowUpDown, Search } from "lucide-react";
import { Input } from "./input";
import { EmptyState } from "./states";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  sortValue?: (row: T) => string | number;
  render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  rows: readonly T[];
  columns: readonly DataTableColumn<T>[];
  searchPlaceholder?: string;
  searchFilter?: (row: T, query: string) => boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  getRowKey: (row: T) => string;
}

export function DataTable<T>({
  rows,
  columns,
  searchPlaceholder = "Filtrar tabela...",
  searchFilter,
  emptyTitle = "Sem registros",
  emptyDescription = "Ajuste a busca para visualizar itens.",
  getRowKey
}: DataTableProps<T>) {
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const filteredAndSorted = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    const base =
      trimmed && searchFilter ? rows.filter((row) => searchFilter(row, trimmed)) : [...rows];

    if (!sortKey) return base;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return base;

    const getVal = col.sortValue;
    return [...base].sort((a, b) => {
      const av = getVal(a);
      const bv = getVal(b);
      if (av === bv) return 0;
      const cmp = av < bv ? -1 : 1;
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [rows, query, searchFilter, sortKey, sortDir, columns]);

  function toggleSort(key: string) {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  return (
    <div className="space-y-3">
      {searchFilter ? (
        <div className="max-w-xs">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            iconLeft={<Search className="h-4 w-4" />}
          />
        </div>
      ) : null}

      {filteredAndSorted.length === 0 ? (
        <EmptyState
          title={emptyTitle}
          description={emptyDescription}
          actionLabel={query ? "Limpar" : undefined}
          onAction={query ? () => setQuery("") : undefined}
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#363B42] bg-[#1C1F23]">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#363B42] bg-[#282C31] text-xs uppercase tracking-wider text-[#969DA6]">
                {columns.map((col) => (
                  <th
                    key={col.key}
                    scope="col"
                    className={`px-4 py-3 font-medium ${col.align === "right" ? "text-right" : ""}`}
                  >
                    {col.sortValue ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col.key)}
                        className="inline-flex items-center gap-1 hover:text-[#F4F5F7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
                      >
                        {col.header}
                        <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#363B42] tabular-nums">
              {filteredAndSorted.map((row) => (
                <tr key={getRowKey(row)} className="hover:bg-[#282C31]/70">
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 py-3 text-[#F4F5F7] ${col.align === "right" ? "text-right" : ""}`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
