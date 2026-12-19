import type { Metadata, Viewport } from "next";
import { Inter, Manrope } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { CompareProvider } from "@/components/compare-context";
import { FavoritesProvider } from "@/components/favorites-context";
import { CompareTray } from "@/components/layout/compare-tray";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { getServerAuthenticatedSession } from "@/lib/server-identity";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter"
});

const manrope = Manrope({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-manrope"
});

export const metadata: Metadata = {
  title: "AutoPlatform (provisório) — Plataforma Automotiva Inteligente",
  description:
    "Plataforma Automotiva Inteligente (Brasil & Paraguai) — Identidade Visual, Autenticação e Perfis Exclusivos.",
  manifest: "/manifest.webmanifest"
};

export const viewport: Viewport = {
  themeColor: "#FF6B00",
  width: "device-width",
  initialScale: 1
};

export default async function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const messages = await getMessages();

  let initialUser: { id: string; name: string; email: string } | null = null;
  try {
    const session = await getServerAuthenticatedSession();
    if (session?.user) {
      initialUser = {
        id: session.user.id,
        name: session.user.name,
        email: session.user.email
      };
    }
  } catch {
    initialUser = null;
  }

  return (
    <html lang={locale} className={`${inter.variable} ${manrope.variable}`}>
      <body className="flex min-h-screen flex-col bg-[#121416] text-[#F4F5F7] antialiased">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <FavoritesProvider initialAuthenticated={Boolean(initialUser)}>
            <CompareProvider initialAuthenticated={Boolean(initialUser)}>
              <SiteHeader initialUser={initialUser} />
              <main id="main-content" className="flex-1">
                {children}
              </main>
              <SiteFooter />
              <CompareTray />
            </CompareProvider>
          </FavoritesProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
