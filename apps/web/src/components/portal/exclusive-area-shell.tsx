"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Building2, Lock, MapPin, ShieldAlert, ShieldCheck } from "lucide-react";
import type { AreaDefinition } from "@/lib/areas";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export interface AreaSummaryPayload {
  profileType: AreaDefinition["profileType"];
  profile: {
    id: string;
    displayName: string;
    countryCode: "BR" | "PY";
    status: string;
  };
  requiredModule: string;
  entitlementStatus: string;
  allowedPermissions: string[];
  organizations: Array<{
    id: string;
    name: string;
    orgType: string;
    countryCode: string;
    verificationStatus: string;
    commercialAddress: string | null;
  }>;
  branches: Array<{
    id: string;
    organizationId: string;
    name: string;
    city: string;
    countryCode: string;
    isHeadquarters: boolean;
  }>;
}

export function AreaRestrictedView({ areaSlug }: { areaSlug: string }) {
  const tPortal = useTranslations("portal");

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6" data-testid="area-forbidden-403">
      <Card className="border-rose-500/40 bg-rose-950/15">
        <CardHeader>
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-rose-500/15 text-rose-300">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </div>
          <CardTitle className="mt-3 text-xl">{tPortal("restrictedTitle")}</CardTitle>
          <CardDescription>
            {tPortal("restrictedDescription")} ({areaSlug})
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link
            href="/app"
            className="inline-flex h-9 items-center rounded-lg bg-[#FF6B00] px-4 text-xs font-semibold text-[#121416] hover:bg-[#FF9140]"
          >
            {tPortal("backToHub")}
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

export function ExclusiveAreaShell({
  areaDef,
  summary
}: {
  areaDef: AreaDefinition;
  summary: AreaSummaryPayload;
}) {
  const tPortal = useTranslations("portal");

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6" data-testid={`exclusive-area-${areaDef.slug}`}>
      <div className="flex flex-col gap-6 lg:flex-row">
        <aside className="w-full shrink-0 rounded-xl border border-[#363B42] bg-[#1C1F23] p-4 lg:w-64 lg:self-start">
          <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#FF9140]">
            {tPortal(`profiles.${areaDef.profileType}`)}
          </p>
          <nav aria-label="Navegação da área exclusiva" className="space-y-1.5">
            {areaDef.sidebarLinks.map((label, idx) => (
              <div
                key={label}
                className={`rounded-lg px-3 py-2 text-xs font-medium ${
                  idx === 0
                    ? "bg-[#FF6B00] font-semibold text-[#121416]"
                    : "bg-[#282C31] text-[#969DA6]"
                }`}
              >
                {label}
              </div>
            ))}
          </nav>
          <div className="mt-4 space-y-2 border-t border-[#363B42] pt-3">
            {areaDef.requiresOrganization ? (
              <>
                <Link href="/app/organization" className="block text-xs text-[#FF9140] hover:underline">
                  Gerenciar Hierarquia, RBAC & Mapa →
                </Link>
                <Link href="/app/inventory" className="block text-xs text-[#FF9140] hover:underline">
                  Estoque & Aging →
                </Link>
                <Link href="/app/crm" className="block text-xs text-[#FF9140] hover:underline">
                  CRM WhatsApp →
                </Link>
              </>
            ) : null}
            <Link href="/app" className="block text-xs text-[#FF9140] hover:underline">
              ← {tPortal("backToHub")}
            </Link>
          </div>
        </aside>

        <div className="min-w-0 flex-1 space-y-6">
          <section className="rounded-xl border border-[#363B42] bg-[#1C1F23] p-6">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="ok">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                {summary.profile.status}
              </Badge>
              <Badge variant="accent">
                {tPortal("entitlementStatusLabel")}: {summary.requiredModule} ({summary.entitlementStatus})
              </Badge>
            </div>
            <h1 className="mt-2 text-2xl font-bold text-[#F4F5F7]">
              {tPortal(`profiles.${areaDef.profileType}`)} — {summary.profile.displayName}
            </h1>
          </section>

          <Card>
            <CardHeader>
              <CardTitle>{tPortal("permissionsTitle")}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {summary.allowedPermissions.map((perm) => (
                <Badge key={perm} variant="default" className="font-mono">
                  {perm}
                </Badge>
              ))}
            </CardContent>
          </Card>

          {areaDef.requiresOrganization ? (
            <Card>
              <CardHeader>
                <CardTitle>{tPortal("organizationsTitle")}</CardTitle>
                <CardDescription>
                  {tPortal("branchesCountLabel")}: {summary.branches.length}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {summary.organizations.length === 0 ? (
                  <p className="text-xs text-[#969DA6]">
                    Crie sua organização na Central da Conta para gerenciar filiais.
                  </p>
                ) : (
                  summary.organizations.map((org) => {
                    const orgBranches = summary.branches.filter((b) => b.organizationId === org.id);
                    return (
                      <div
                        key={org.id}
                        className="space-y-2 rounded-lg border border-[#363B42] bg-[#1C1F23] p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#F4F5F7]">
                            <Building2 className="h-4 w-4 text-[#FF9140]" aria-hidden="true" />
                            {org.name} ({org.countryCode})
                          </span>
                          {org.verificationStatus === "verified" ? (
                            <Badge variant="ok">{tPortal("verifiedBadge")}</Badge>
                          ) : (
                            <Badge variant="warning">
                              <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                              {tPortal("unverifiedWarning")}
                            </Badge>
                          )}
                        </div>
                        {orgBranches.length > 0 ? (
                          <ul className="space-y-1 pt-2 text-xs text-[#969DA6]">
                            {orgBranches.map((branch) => (
                              <li key={branch.id} className="flex items-center gap-1.5">
                                <MapPin className="h-3.5 w-3.5 text-[#FF9140]" aria-hidden="true" />
                                <span>
                                  {branch.name} — {branch.city} ({branch.countryCode})
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
