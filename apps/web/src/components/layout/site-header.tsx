"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ArrowLeftRight, Heart, LogIn, LogOut, Menu, Shield, Tag, Trash2, UserPlus } from "lucide-react";
import { useState, useTransition } from "react";
import type { SupportedLocale } from "@automotive-platform/types";
import { formatMinorCurrency } from "@/lib/format";
import { useCompare } from "@/components/compare-context";
import { useFavorites } from "@/components/favorites-context";
import {
  ShareListingButton,
  WhatsAppContactButton
} from "@/components/marketplace/listing-quick-actions";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Drawer } from "@/components/ui/drawer";

export interface HeaderUserSummary {
  id: string;
  name: string;
  email: string;
}

export function SiteHeader({ initialUser }: { initialUser: HeaderUserSummary | null }) {
  const tCommon = useTranslations("common");
  const tNav = useTranslations("nav");
  const locale = useLocale() as SupportedLocale;
  const pathname = usePathname();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const { favorites, toggleFavorite, loading: favoritesLoading } = useFavorites();
  const { isInCompare, toggleCompareItem, maxItems } = useCompare();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const primaryNavItems = [
    { href: "/", label: tNav("home") },
    { href: "/marketplace", label: tNav("marketplace") },
    { href: "/compare", label: tNav("compare") },
    { href: "/catalog", label: tNav("catalog") },
    { href: "/plans", label: tNav("plans") }
  ] as const;

  const secondaryNavItems = [
    { href: "/design-system", label: tNav("designSystem") },
    { href: "/layouts/dealer", label: tNav("dealerLayout") },
    { href: "/layouts/pro", label: tNav("proLayout") },
    { href: "/layouts/dashboard", label: tNav("dashboardLayout") },
    { href: "/status", label: tNav("status") }
  ] as const;

  async function switchLocale(nextLocale: "pt-BR" | "es-PY") {
    await fetch("/api/locale", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locale: nextLocale })
    });
    startTransition(() => {
      router.refresh();
    });
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}"
      });
      router.push("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const favoriteCount = initialUser ? favorites.length : 0;

  function handleCompareAllFavorites() {
    if (favorites.length < 2) return;
    const params = new URLSearchParams();
    for (const fav of favorites.slice(0, maxItems)) {
      params.append("listing", fav.listingId);
    }
    setFavoritesOpen(false);
    router.push(`/compare?${params.toString()}`);
  }

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#FF6B00] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#121416]"
      >
        {tCommon("skipToContent")}
      </a>

      <header className="z-40 border-b border-[#363B42] bg-[#1C1F23]">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2 px-3 py-3 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2 lg:flex-none lg:shrink-0 sm:gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={tCommon("menu")}
              data-testid="mobile-menu-button"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#363B42] bg-[#282C31] text-[#F4F5F7] hover:border-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>

            <Link
              href="/"
              className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
            >
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FF6B00] text-sm font-extrabold text-[#121416]"
                aria-hidden="true"
              >
                AP
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate whitespace-nowrap text-sm font-bold tracking-tight text-[#F4F5F7] sm:text-base">
                  {tCommon("brandProvisional")}
                </span>
                <span className="hidden whitespace-nowrap text-[10px] text-[#969DA6] xl:block">
                  {tCommon("brandTagline")}
                </span>
              </span>
            </Link>
          </div>

          <nav aria-label="Navegação principal" className="hidden min-w-0 items-center gap-1 lg:flex xl:gap-1.5">
            {primaryNavItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] ${
                    active
                      ? "bg-[#282C31] text-[#FF9140]"
                      : "text-[#969DA6] hover:bg-[#282C31]/60 hover:text-[#F4F5F7]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/app/sell"
              data-testid="header-sell-link"
              aria-current={pathname === "/app/sell" ? "page" : undefined}
              className="ml-1 inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#FF6B00] px-3 py-1.5 text-xs font-semibold text-[#121416] transition-colors hover:bg-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
            >
              <Tag className="h-3.5 w-3.5" aria-hidden="true" />
              {tNav("sell")}
            </Link>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <div
              className="hidden items-center gap-1 sm:flex"
              role="group"
              aria-label={tCommon("languageLabel")}
            >
              {(["pt-BR", "es-PY"] as const).map((code) => {
                const active = locale === code;
                return (
                  <button
                    key={code}
                    type="button"
                    disabled={isPending}
                    onClick={() => switchLocale(code)}
                    aria-pressed={active}
                    data-testid={`locale-${code}`}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] ${
                      active
                        ? "bg-[#FF6B00] text-[#121416]"
                        : "border border-[#363B42] bg-[#282C31] text-[#F4F5F7] hover:border-[#FF9140]"
                    }`}
                  >
                    {code}
                  </button>
                );
              })}
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setFavoritesOpen(true)}
              aria-label={`${tCommon("favorites")} (${favoriteCount})`}
              data-testid="header-favorites-btn"
              iconLeft={<Heart className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />}
            >
              <span className="hidden xl:inline">{tCommon("favorites")}</span>
              <span className="rounded bg-[#121416] px-1.5 py-0.5 text-[11px] font-bold text-[#F4F5F7] tabular-nums">
                {favoriteCount}
              </span>
            </Button>

            {initialUser ? (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/app"
                  data-testid="header-my-account-link"
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#FF6B00]/40 bg-[#282C31] px-2 text-xs font-semibold text-[#FF9140] hover:border-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140] sm:px-2.5"
                >
                  <Shield className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="max-w-[64px] truncate sm:max-w-[110px]">
                    {initialUser.name}
                  </span>
                </Link>
                <Button
                  variant="outline"
                  size="sm"
                  loading={signingOut}
                  onClick={handleSignOut}
                  data-testid="header-signout-btn"
                  iconLeft={<LogOut className="h-3.5 w-3.5" aria-hidden="true" />}
                >
                  <span className="hidden sm:inline">{tCommon("signOut")}</span>
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/auth/login"
                  data-testid="header-login-link"
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#454C55] px-2.5 text-xs font-medium text-[#F4F5F7] hover:border-[#FF9140] hover:text-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{tCommon("signIn")}</span>
                </Link>
                <Link
                  href="/auth/register"
                  data-testid="header-register-link"
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#FF6B00] px-2.5 text-xs font-semibold text-[#121416] hover:bg-[#FF9140] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9140]"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{tCommon("register")}</span>
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      <Drawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        title={tCommon("menu")}
        closeLabel={tCommon("close")}
      >
        <div className="space-y-4">
          <nav aria-label="Menu mobile" className="flex flex-col gap-1.5">
            {primaryNavItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`rounded-lg px-3 py-2 text-sm font-medium ${
                    active
                      ? "bg-[#FF6B00] font-semibold text-[#121416]"
                      : "bg-[#282C31] text-[#F4F5F7]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            <Link
              href="/app/sell"
              data-testid="mobile-sell-link"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-2 rounded-lg bg-[#FF6B00] px-3 py-2 text-sm font-semibold text-[#121416]"
            >
              <Tag className="h-4 w-4" aria-hidden="true" />
              {tNav("sell")}
            </Link>
            <div className="my-1 border-t border-[#363B42] pt-2">
              {secondaryNavItems.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`mb-1 block rounded-lg px-3 py-1.5 text-xs font-medium ${
                      active
                        ? "bg-[#282C31] text-[#FF9140]"
                        : "text-[#969DA6] hover:bg-[#282C31] hover:text-[#F4F5F7]"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
            {initialUser ? (
              <Link
                href="/app"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg bg-[#282C31] px-3 py-2 text-sm font-semibold text-[#FF9140]"
              >
                {tCommon("myArea")}
              </Link>
            ) : (
              <>
                <Link
                  href="/auth/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg bg-[#282C31] px-3 py-2 text-sm font-medium text-[#F4F5F7]"
                >
                  {tCommon("signIn")}
                </Link>
                <Link
                  href="/auth/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg bg-[#FF6B00] px-3 py-2 text-sm font-semibold text-[#121416]"
                >
                  {tCommon("register")}
                </Link>
              </>
            )}
          </nav>

          <div className="border-t border-[#363B42] pt-4">
            <p className="mb-2 text-xs text-[#969DA6]">{tCommon("languageLabel")}</p>
            <div className="flex gap-2">
              {(["pt-BR", "es-PY"] as const).map((code) => (
                <Button
                  key={code}
                  size="sm"
                  variant={locale === code ? "primary" : "secondary"}
                  onClick={() => {
                    switchLocale(code);
                    setMobileMenuOpen(false);
                  }}
                >
                  {code}
                </Button>
              ))}
            </div>
          </div>
        </div>
      </Drawer>

      <Dialog
        open={favoritesOpen}
        onClose={() => setFavoritesOpen(false)}
        title={`${tCommon("favorites")} (${favoriteCount})`}
        description={
          initialUser
            ? "Seus anúncios favoritados sincronizados com sua conta."
            : "Entre na sua conta para salvar e acompanhar seus veículos favoritos."
        }
        closeLabel={tCommon("close")}
      >
        {!initialUser ? (
          <div className="space-y-4 py-2 text-sm text-[#969DA6]">
            <p>
              Os favoritos agora são salvos diretamente na sua conta real — sem itens de
              demonstração. Faça login para favoritar anúncios, comparar até 6 veículos e falar
              via WhatsApp.
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/auth/login?next=${encodeURIComponent(pathname || "/marketplace")}`}
                onClick={() => setFavoritesOpen(false)}
                className="inline-flex h-9 items-center justify-center rounded-lg bg-[#FF6B00] px-4 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
              >
                {tCommon("signIn")}
              </Link>
              <Link
                href="/marketplace"
                onClick={() => setFavoritesOpen(false)}
                className="inline-flex h-9 items-center justify-center rounded-lg border border-[#363B42] px-4 text-xs font-medium text-[#F4F5F7] hover:border-[#FF9140]"
              >
                Explorar anúncios
              </Link>
            </div>
          </div>
        ) : favoritesLoading ? (
          <p className="py-4 text-sm text-[#969DA6]">Carregando seus favoritos...</p>
        ) : favorites.length === 0 ? (
          <div className="space-y-3 py-2 text-sm text-[#969DA6]">
            <p>Você ainda não favoritou nenhum anúncio.</p>
            <Link
              href="/marketplace"
              onClick={() => setFavoritesOpen(false)}
              className="inline-flex h-9 items-center justify-center rounded-lg bg-[#FF6B00] px-4 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
            >
              Explorar Marketplace
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            <ul className="max-h-[55vh] space-y-2.5 overflow-y-auto pr-1">
              {favorites.map((fav) => {
                const listing = fav.listing;
                const inCompare = isInCompare("listing", fav.listingId);
                return (
                  <li
                    key={fav.id}
                    data-testid={`favorite-modal-item-${fav.listingId}`}
                    className="space-y-2.5 rounded-lg border border-[#363B42] bg-[#282C31] p-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#F4F5F7]">
                          {listing.title}
                        </p>
                        <p className="text-xs text-[#FF9140] tabular-nums">
                          {formatMinorCurrency(listing.amountMinor, listing.currencyCode, locale)}
                        </p>
                        <p className="text-[11px] text-[#969DA6]">
                          {listing.city} · {listing.modelYear}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void toggleFavorite(fav.listingId)}
                        aria-label={`Remover ${listing.title} dos favoritos`}
                        title="Remover favorito"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 border-t border-[#363B42] pt-2">
                      <Link
                        href={`/marketplace/${encodeURIComponent(fav.listingId)}`}
                        onClick={() => setFavoritesOpen(false)}
                        className="inline-flex h-8 flex-1 items-center justify-center rounded-lg bg-[#FF6B00] px-3 text-[11px] font-semibold text-[#121416] hover:bg-[#FF9140]"
                      >
                        Ver anúncio
                      </Link>
                      <WhatsAppContactButton
                        listingId={fav.listingId}
                        listingTitle={listing.title}
                        isAuthenticated={Boolean(initialUser)}
                        compact
                        source="favorites_modal"
                      />
                      <ShareListingButton
                        listingId={fav.listingId}
                        listingTitle={listing.title}
                        compact
                      />
                      <button
                        type="button"
                        onClick={() =>
                          toggleCompareItem({
                            itemType: "listing",
                            itemId: fav.listingId,
                            title: listing.title,
                            subtitle: String(listing.modelYear)
                          })
                        }
                        title={inCompare ? "Remover da comparação" : "Adicionar à comparação"}
                        aria-label={
                          inCompare
                            ? `Remover ${listing.title} da comparação`
                            : `Adicionar ${listing.title} à comparação`
                        }
                        className={`inline-flex h-8 items-center justify-center rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                          inCompare
                            ? "border-[#FF6B00] bg-[#FF6B00]/15 text-[#FF9140]"
                            : "border-[#363B42] bg-transparent text-[#D1D5DB] hover:border-[#FF9140] hover:text-[#F4F5F7]"
                        }`}
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            {favorites.length >= 2 ? (
              <div className="border-t border-[#363B42] pt-3">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  className="w-full"
                  onClick={handleCompareAllFavorites}
                  data-testid="favorites-compare-all-btn"
                  iconLeft={<ArrowLeftRight className="h-4 w-4" aria-hidden="true" />}
                >
                  Comparar favoritos ({Math.min(favorites.length, maxItems)})
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </Dialog>
    </>
  );
}
