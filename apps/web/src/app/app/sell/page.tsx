import { redirect } from "next/navigation";
import type {
  AutoStudioCaptureStep,
  AutoStudioCreditAccount,
  AutoStudioDraftDetail,
  AutoStudioDraftSummary,
  AutoStudioListingPackage,
  AutoStudioTemplate
} from "@/components/autostudio/autostudio-workspace";
import type { CatalogConfigurationSummary } from "@/components/catalog/catalog-explorer";
import type {
  CommercialCatalogPayload,
  CommercialSummaryPayload
} from "@/components/commercial/commercial-hub";
import type {
  IdentityMePayload,
  VerificationsSummaryPayload
} from "@/components/portal/account-hub";
import type { DealerStorefrontPayload } from "@/components/dealers/dealer-storefront-view";
import type { PhysicalVehicleItem } from "@/components/portal/vehicles-manager";
import type {
  OrgSellersOverview,
  StoreBranchSettingsItem,
  StoreSellerItem
} from "@/components/qr-sellers/types";
import { ApiUnavailableState } from "@/components/layout/api-unavailable-state";
import {
  SellWizard,
  type MyListingsPayload,
  type SellWizardSellerMeta
} from "@/components/sell/sell-wizard";
import {
  callFastApiAuthenticated,
  getApiBaseUrl,
  getServerAuthenticatedSession
} from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function SellPage() {
  const session = await getServerAuthenticatedSession();
  if (!session) {
    redirect("/auth/login?next=/app/sell");
  }

  const baseApi = getApiBaseUrl();
  const [
    identityRes,
    vehiclesRes,
    configsRes,
    draftsRes,
    creditsRes,
    templatesRes,
    stepsRes,
    packagesRes,
    plansRes,
    commSummaryRes,
    myListingsRes,
    verificationsRes
  ] = await Promise.all([
    callFastApiAuthenticated<IdentityMePayload>("/api/v1/identity/me", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<PhysicalVehicleItem[]>("/api/v1/vehicles", {
      method: "GET",
      token: session.token
    }),
    fetch(`${baseApi}/api/v1/catalog/configurations`, { cache: "no-store" }),
    callFastApiAuthenticated<AutoStudioDraftSummary[]>("/api/v1/autostudio/drafts", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<AutoStudioCreditAccount>("/api/v1/credits/account", {
      method: "GET",
      token: session.token
    }),
    fetch(`${baseApi}/api/v1/showrooms/templates`, { cache: "no-store" }),
    fetch(`${baseApi}/api/v1/media/capture-steps`, { cache: "no-store" }),
    fetch(`${baseApi}/api/v1/marketplace/packages`, { cache: "no-store" }),
    fetch(`${baseApi}/api/v1/plans`, { cache: "no-store" }),
    callFastApiAuthenticated<CommercialSummaryPayload>("/api/v1/commercial/summary", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<MyListingsPayload>("/api/v1/marketplace/my-listings", {
      method: "GET",
      token: session.token
    }),
    callFastApiAuthenticated<VerificationsSummaryPayload>("/api/v1/verifications/me", {
      method: "GET",
      token: session.token
    })
  ]);

  if (
    identityRes.status === 401 ||
    vehiclesRes.status === 401 ||
    draftsRes.status === 401
  ) {
    redirect("/auth/login?next=/app/sell");
  }

  if (!identityRes.data) {
    return <ApiUnavailableState status={identityRes.status} area="Publicar Veículo" />;
  }

  const drafts = draftsRes.data ?? [];
  const activeDraftCandidate = drafts.find((d) => d.status !== "published") ?? drafts[0] ?? null;

  let initialDetail: AutoStudioDraftDetail | null = null;
  if (activeDraftCandidate) {
    const detailRes = await callFastApiAuthenticated<AutoStudioDraftDetail>(
      `/api/v1/autostudio/drafts/${encodeURIComponent(activeDraftCandidate.id)}`,
      { method: "GET", token: session.token }
    );
    initialDetail = detailRes.data;
  }

  const configurations = configsRes.ok
    ? ((await configsRes.json()) as CatalogConfigurationSummary[])
    : [];
  const templates = templatesRes.ok
    ? ((await templatesRes.json()) as AutoStudioTemplate[])
    : [];
  const captureSteps = stepsRes.ok
    ? ((await stepsRes.json()) as AutoStudioCaptureStep[])
    : [];
  const packages = packagesRes.ok
    ? ((await packagesRes.json()) as AutoStudioListingPackage[])
    : [];
  const catalog: CommercialCatalogPayload = plansRes.ok
    ? ((await plansRes.json()) as CommercialCatalogPayload)
    : {
        plans: [],
        packages: [],
        topups: [],
        pricingNotice: "",
        paymentsTestMode: true
      };

  const commercialSummary: CommercialSummaryPayload = commSummaryRes.data ?? {
    subscriptions: [],
    publicationOrders: [],
    availableCredits: creditsRes.data?.availableCredits ?? 0,
    reservedCredits: creditsRes.data?.reservedCredits ?? 0,
    notifications: []
  };

  const primaryDealerOrg =
    identityRes.data.organizations.find((o) => o.orgType === "dealer") ?? null;
  const primaryOrgId = primaryDealerOrg?.id ?? identityRes.data.organizations[0]?.id ?? null;
  let initialStoreSellers: StoreSellerItem[] = [];
  let initialStoreBranches: StoreBranchSettingsItem[] = [];
  const identityVerified = Boolean(
    verificationsRes.data?.badges?.some(
      (b) => b.badgeCode === "identity_verified" && b.status === "active"
    )
  );
  const initialSellerMeta: SellWizardSellerMeta = {
    identityVerified,
    dealerName: primaryDealerOrg?.name ?? null,
    dealerLogoUrl: primaryDealerOrg?.logoUrl ?? null,
    dealerVerificationStatus: primaryDealerOrg?.verificationStatus ?? null,
    dealerAnyBranchVerified: primaryDealerOrg?.verificationStatus === "verified",
    verifiedBranchIds: []
  };

  if (primaryOrgId) {
    const [sellersRes, dealerRes] = await Promise.all([
      callFastApiAuthenticated<OrgSellersOverview>(
        `/api/v1/organizations/${encodeURIComponent(primaryOrgId)}/sellers`,
        { method: "GET", token: session.token }
      ),
      primaryDealerOrg
        ? fetch(`${baseApi}/api/v1/dealers/${encodeURIComponent(primaryDealerOrg.id)}`, {
            cache: "no-store"
          }).catch(() => null)
        : Promise.resolve(null)
    ]);
    if (sellersRes.data) {
      initialStoreSellers = sellersRes.data.sellers;
      initialStoreBranches = sellersRes.data.settings.branches;
      if (!initialSellerMeta.dealerLogoUrl && sellersRes.data.settings.logoUrl) {
        initialSellerMeta.dealerLogoUrl = sellersRes.data.settings.logoUrl;
      }
    }
    if (dealerRes && dealerRes.ok) {
      const store = (await dealerRes.json().catch(() => null)) as DealerStorefrontPayload | null;
      if (store) {
        initialSellerMeta.dealerName = store.name ?? initialSellerMeta.dealerName;
        initialSellerMeta.dealerLogoUrl = store.logoUrl ?? initialSellerMeta.dealerLogoUrl;
        initialSellerMeta.dealerVerificationStatus =
          store.verificationStatus ?? initialSellerMeta.dealerVerificationStatus;
        const verifiedIds = store.branches
          .filter((b) => Boolean(b.physicalStoreVerified))
          .map((b) => b.id);
        initialSellerMeta.verifiedBranchIds = verifiedIds;
        initialSellerMeta.dealerAnyBranchVerified =
          Boolean(store.verifiedBadgeVisible) ||
          store.verificationStatus === "verified" ||
          verifiedIds.length > 0;
      }
    }
  }

  return (
    <SellWizard
      initialIdentity={identityRes.data}
      initialVehicles={vehiclesRes.data ?? []}
      configurations={configurations}
      initialDrafts={drafts}
      initialDetail={initialDetail}
      initialCredits={creditsRes.data}
      templates={templates}
      captureSteps={captureSteps}
      packages={packages}
      catalog={catalog}
      initialCommercialSummary={commercialSummary}
      initialMyListings={
        myListingsRes.data ?? {
          items: [],
          activePrivateCount: 0,
          freePrivateQuotaRemaining: 1
        }
      }
      initialStoreSellers={initialStoreSellers}
      initialStoreBranches={initialStoreBranches}
      initialSellerMeta={initialSellerMeta}
    />
  );
}
