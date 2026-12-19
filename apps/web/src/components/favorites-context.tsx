"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";
import type { MarketplaceListingSummary } from "@/components/marketplace/marketplace-explorer";

export interface FavoriteRecord {
  id: string;
  listingId: string;
  listing: MarketplaceListingSummary;
  createdAt: string;
}

interface FavoritesContextValue {
  favorites: FavoriteRecord[];
  favoriteIds: string[];
  isAuthenticated: boolean;
  loading: boolean;
  toggleFavorite: (listingId: string) => Promise<boolean>;
  isFavorite: (listingId: string) => boolean;
  refreshFavorites: () => Promise<void>;
}

const FavoritesContext = createContext<FavoritesContextValue | null>(null);

export function FavoritesProvider({
  children,
  initialAuthenticated = false
}: {
  children: ReactNode;
  initialAuthenticated?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [favorites, setFavorites] = useState<FavoriteRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  const refreshFavorites = useCallback(async () => {
    if (!initialAuthenticated) {
      setFavorites([]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/marketplace/favorites", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as FavoriteRecord[];
        setFavorites(Array.isArray(data) ? data : []);
      }
    } finally {
      setLoading(false);
    }
  }, [initialAuthenticated]);

  useEffect(() => {
    if (!initialAuthenticated) {
      return;
    }
    let active = true;
    fetch("/api/marketplace/favorites", { cache: "no-store" })
      .then((res) => (res.ok ? (res.json() as Promise<FavoriteRecord[]>) : []))
      .then((data) => {
        if (active && Array.isArray(data)) {
          setFavorites(data);
        }
      })
      .catch(() => {
        // Keep current list on transient network failure
      });
    return () => {
      active = false;
    };
  }, [initialAuthenticated]);

  const favoriteIds = useMemo(
    () => favorites.map((item) => item.listingId),
    [favorites]
  );

  const isFavorite = useCallback(
    (listingId: string) => favorites.some((item) => item.listingId === listingId),
    [favorites]
  );

  const toggleFavorite = useCallback(
    async (listingId: string): Promise<boolean> => {
      if (!initialAuthenticated) {
        const nextPath = pathname || "/marketplace";
        router.push(`/auth/login?next=${encodeURIComponent(nextPath)}`);
        return false;
      }

      const currentlyFavorite = favorites.some((item) => item.listingId === listingId);
      if (currentlyFavorite) {
        const res = await fetch(`/api/marketplace/favorites/${encodeURIComponent(listingId)}`, {
          method: "DELETE"
        });
        if (res.status === 401) {
          const nextPath = pathname || "/marketplace";
          router.push(`/auth/login?next=${encodeURIComponent(nextPath)}`);
          return false;
        }
        if (res.ok) {
          setFavorites((prev) => prev.filter((item) => item.listingId !== listingId));
          return true;
        }
        return false;
      }

      const res = await fetch("/api/marketplace/favorites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listingId })
      });
      if (res.status === 401) {
        const nextPath = pathname || "/marketplace";
        router.push(`/auth/login?next=${encodeURIComponent(nextPath)}`);
        return false;
      }
      if (res.ok) {
        const created = (await res.json()) as FavoriteRecord;
        setFavorites((prev) => {
          if (prev.some((item) => item.listingId === created.listingId)) {
            return prev;
          }
          return [created, ...prev];
        });
        return true;
      }
      return false;
    },
    [favorites, initialAuthenticated, pathname, router]
  );

  return (
    <FavoritesContext.Provider
      value={{
        favorites,
        favoriteIds,
        isAuthenticated: initialAuthenticated,
        loading,
        toggleFavorite,
        isFavorite,
        refreshFavorites
      }}
    >
      {children}
    </FavoritesContext.Provider>
  );
}

export function useFavorites(): FavoritesContextValue {
  const ctx = useContext(FavoritesContext);
  if (!ctx) {
    throw new Error("useFavorites must be used inside FavoritesProvider");
  }
  return ctx;
}
