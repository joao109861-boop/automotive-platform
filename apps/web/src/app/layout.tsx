import type { Metadata, Viewport } from "next";
import { Inter, Manrope } from "next/font/google";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import { FavoritesProvider } from "@/components/favorites-context";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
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
    "Plataforma Automotiva Inteligente (Brasil & Paraguai) — Etapa 02 Design System em cinza grafite e laranja.",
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

  return (
    <html lang={locale} className={`${inter.variable} ${manrope.variable}`}>
      <body className="flex min-h-screen flex-col bg-[#121416] text-[#F4F5F7] antialiased">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <FavoritesProvider>
            <SiteHeader />
            <main id="main-content" className="flex-1">
              {children}
            </main>
            <SiteFooter />
          </FavoritesProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
