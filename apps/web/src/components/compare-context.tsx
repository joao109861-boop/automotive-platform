"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode
} from "react";

export type CompareItemType = "listing" | "catalog_configuration";

export interface CompareTrayItem {
  itemType: CompareItemType;
  itemId: string;
  title: string;
  subtitle?: string;
}

interface CompareContextValue {
  items: CompareTrayItem[];
  maxItems: number;
  isAuthenticated: boolean;
  hydrated: boolean;
  limitReachedNotice: boolean;
  clearLimitNotice: () => void;
  isInCompare: (itemType: CompareItemType, itemId: string) => boolean;
  addCompareItem: (item: CompareTrayItem) => boolean;
  removeCompareItem: (itemType: CompareItemType, itemId: string) => void;
  toggleCompareItem: (item: CompareTrayItem) => boolean;
  clearCompare: () => void;
  buildCompareHref: () => string;
}

const STORAGE_KEY = "autoplatform:compare-items:v1";

const CompareContext = createContext<CompareContextValue | null>(null);

function isSameItem(a: CompareTrayItem, itemType: CompareItemType, itemId: string): boolean {
  return a.itemType === itemType && a.itemId === itemId;
}

function readStoredItems(): CompareTrayItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is CompareTrayItem =>
        Boolean(
          entry &&
            typeof entry === "object" &&
            ((entry as CompareTrayItem).itemType === "listing" ||
              (entry as CompareTrayItem).itemType === "catalog_configuration") &&
            typeof (entry as CompareTrayItem).itemId === "string" &&
            typeof (entry as CompareTrayItem).title === "string"
        )
    );
  } catch {
    return [];
  }
}

export function CompareProvider({
  children,
  initialAuthenticated = false
}: {
  children: ReactNode;
  initialAuthenticated?: boolean;
}) {
  const maxItems = initialAuthenticated ? 6 : 2;
  const [items, setItems] = useState<CompareTrayItem[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [limitReachedNotice, setLimitReachedNotice] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const stored = readStoredItems();
      setItems(stored.slice(0, maxItems));
      setHydrated(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [maxItems]);

  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // Storage quota may be unavailable
    }
  }, [items, hydrated]);

  const clearLimitNotice = useCallback(() => setLimitReachedNotice(false), []);

  const isInCompare = useCallback(
    (itemType: CompareItemType, itemId: string) =>
      items.some((entry) => isSameItem(entry, itemType, itemId)),
    [items]
  );

  const addCompareItem = useCallback(
    (item: CompareTrayItem): boolean => {
      let added = false;
      setItems((prev) => {
        if (prev.some((entry) => isSameItem(entry, item.itemType, item.itemId))) {
          added = true;
          return prev;
        }
        if (prev.length >= maxItems) {
          setLimitReachedNotice(true);
          return prev;
        }
        setLimitReachedNotice(false);
        added = true;
        return [...prev, item];
      });
      return added;
    },
    [maxItems]
  );

  const removeCompareItem = useCallback((itemType: CompareItemType, itemId: string) => {
    setItems((prev) => prev.filter((entry) => !isSameItem(entry, itemType, itemId)));
    setLimitReachedNotice(false);
  }, []);

  const toggleCompareItem = useCallback(
    (item: CompareTrayItem): boolean => {
      const exists = items.some((entry) => isSameItem(entry, item.itemType, item.itemId));
      if (exists) {
        removeCompareItem(item.itemType, item.itemId);
        return false;
      }
      if (items.length >= maxItems) {
        setLimitReachedNotice(true);
        return false;
      }
      setLimitReachedNotice(false);
      setItems((prev) => [...prev, item]);
      return true;
    },
    [items, maxItems, removeCompareItem]
  );

  const clearCompare = useCallback(() => {
    setItems([]);
    setLimitReachedNotice(false);
  }, []);

  const buildCompareHref = useCallback(() => {
    const params = new URLSearchParams();
    for (const entry of items) {
      if (entry.itemType === "listing") {
        params.append("listing", entry.itemId);
      } else {
        params.append("config", entry.itemId);
      }
    }
    const qs = params.toString();
    return qs ? `/compare?${qs}` : "/compare";
  }, [items]);

  return (
    <CompareContext.Provider
      value={{
        items,
        maxItems,
        isAuthenticated: initialAuthenticated,
        hydrated,
        limitReachedNotice,
        clearLimitNotice,
        isInCompare,
        addCompareItem,
        removeCompareItem,
        toggleCompareItem,
        clearCompare,
        buildCompareHref
      }}
    >
      {children}
    </CompareContext.Provider>
  );
}

export function useCompare(): CompareContextValue {
  const ctx = useContext(CompareContext);
  if (!ctx) {
    throw new Error("useCompare must be used inside CompareProvider");
  }
  return ctx;
}
