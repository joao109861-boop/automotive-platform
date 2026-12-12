"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

export function SiteFooter() {
  const tCommon = useTranslations("common");
  const tNav = useTranslations("nav");

  return (
    <footer className="border-t border-[#363B42] bg-[#1C1F23] py-6">
      <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 px-4 text-xs text-[#969DA6] sm:flex-row sm:items-center sm:px-6">
        <p>{tCommon("footerNote")}</p>
        <div className="flex flex-wrap gap-4">
          <Link href="/" className="hover:text-[#FF9140]">
            {tNav("home")}
          </Link>
          <Link href="/marketplace" className="hover:text-[#FF9140]">
            {tNav("marketplace")}
          </Link>
          <Link href="/app/sell" className="hover:text-[#FF9140]">
            {tNav("sell")}
          </Link>
          <Link href="/compare" className="hover:text-[#FF9140]">
            {tNav("compare")}
          </Link>
          <Link href="/catalog" className="hover:text-[#FF9140]">
            {tNav("catalog")}
          </Link>
          <Link href="/design-system" className="hover:text-[#FF9140]">
            {tNav("designSystem")}
          </Link>
          <Link href="/layouts/dealer" className="hover:text-[#FF9140]">
            {tNav("dealerLayout")}
          </Link>
          <Link href="/layouts/pro" className="hover:text-[#FF9140]">
            {tNav("proLayout")}
          </Link>
          <Link href="/layouts/dashboard" className="hover:text-[#FF9140]">
            {tNav("dashboardLayout")}
          </Link>
          <Link href="/status" className="hover:text-[#FF9140]">
            {tNav("status")}
          </Link>
        </div>
      </div>
    </footer>
  );
}
