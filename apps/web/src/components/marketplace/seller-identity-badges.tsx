"use client";

import { Building2, Globe, ShieldCheck, Store, User, UserCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export function resolvePublicMediaUrl(raw?: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith("/api/v1/public/organizations/")) {
    return raw.replace("/api/v1/public/organizations/", "/api/public/organizations/");
  }
  if (raw.startsWith("/api/v1/public/profiles/")) {
    return raw.replace("/api/v1/public/profiles/", "/api/public/profiles/");
  }
  return raw;
}

export interface SellerIdentityBadgesProps {
  sellerProfileType: "private_seller" | "independent_pro" | "dealer" | string;
  displayName?: string | null;
  logoUrl?: string | null;
  physicalStoreVerified?: boolean;
  identityVerified?: boolean;
  branchName?: string | null;
  stockCode?: string | null;
  responsibleSeller?: { displayName: string; jobTitle: string } | null;
  compact?: boolean;
}

export function SellerIdentityBadges({
  sellerProfileType,
  displayName,
  logoUrl,
  physicalStoreVerified = false,
  identityVerified = false,
  branchName,
  stockCode,
  responsibleSeller,
  compact = false
}: SellerIdentityBadgesProps) {
  const isDealer = sellerProfileType === "dealer";
  const isPro = sellerProfileType === "independent_pro";
  const resolvedLogo = isDealer || isPro ? resolvePublicMediaUrl(logoUrl) : null;

  const fallbackName = isDealer
    ? "Loja Física / Concessionária"
    : isPro
      ? "Loja Virtual · Independente PRO"
      : "Vendedor Particular";
  const labelName = displayName?.trim() || fallbackName;

  // Regra de negócio: apenas lojas físicas (dealer) podem exibir selo de Loja Física Verificada.
  const showPhysicalVerified = isDealer && Boolean(physicalStoreVerified);
  const showIdentityVerified = Boolean(identityVerified);

  return (
    <div
      className={`flex items-start gap-2.5 ${compact ? "" : "rounded-lg border border-[#363B42] bg-[#1C1F23] p-2.5"}`}
      data-testid={compact ? "seller-identity-badges-compact" : "seller-identity-badges"}
    >
      {isDealer || isPro ? (
        <div
          className={`flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#363B42] bg-[#121416] ${
            compact ? "h-9 w-9" : "h-11 w-11"
          }`}
        >
          {resolvedLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={resolvedLogo}
              alt={`Logo de ${labelName}`}
              className="h-full w-full object-cover"
            />
          ) : isDealer ? (
            <Store className={compact ? "h-4 w-4 text-[#FF9140]" : "h-5 w-5 text-[#FF9140]"} aria-hidden="true" />
          ) : (
            <Globe className={compact ? "h-4 w-4 text-[#FF9140]" : "h-5 w-5 text-[#FF9140]"} aria-hidden="true" />
          )}
        </div>
      ) : (
        <div
          className={`flex shrink-0 items-center justify-center rounded-lg border border-[#363B42] bg-[#121416] ${
            compact ? "h-8 w-8" : "h-10 w-10"
          }`}
        >
          <User className={compact ? "h-4 w-4 text-[#969DA6]" : "h-5 w-5 text-[#969DA6]"} aria-hidden="true" />
        </div>
      )}

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {isDealer ? (
            <Badge variant="accent">
              <Store className="h-3 w-3" aria-hidden="true" />
              Loja Física / Concessionária
            </Badge>
          ) : isPro ? (
            <Badge variant="accent">
              <Globe className="h-3 w-3" aria-hidden="true" />
              Loja Virtual · Independente PRO
            </Badge>
          ) : (
            <Badge variant="default">
              <User className="h-3 w-3" aria-hidden="true" />
              Vendedor Particular
            </Badge>
          )}

          {showPhysicalVerified ? (
            <Badge variant="ok" data-testid="badge-physical-store-verified">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Loja Física Verificada
            </Badge>
          ) : null}

          {showIdentityVerified ? (
            <Badge variant="ok" data-testid="badge-identity-verified">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Identidade Verificada
            </Badge>
          ) : null}
        </div>

        <p
          className={`truncate font-semibold text-[#F4F5F7] ${compact ? "text-xs" : "text-sm"}`}
        >
          {labelName}
        </p>

        {!compact && (branchName || stockCode || responsibleSeller) ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#969DA6]">
            {branchName ? (
              <span className="inline-flex items-center gap-1">
                <Building2 className="h-3 w-3 text-[#FF9140]" aria-hidden="true" />
                Filial: <strong className="text-[#F4F5F7]">{branchName}</strong>
              </span>
            ) : null}
            {stockCode ? (
              <span>
                Estoque: <strong className="font-mono text-[#F4F5F7]">{stockCode}</strong>
              </span>
            ) : null}
            {responsibleSeller ? (
              <span className="inline-flex items-center gap-1">
                <UserCheck className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                Resp.: <strong className="text-[#F4F5F7]">{responsibleSeller.displayName}</strong> (
                {responsibleSeller.jobTitle})
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
