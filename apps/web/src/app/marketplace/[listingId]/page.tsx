import { notFound } from "next/navigation";
import {
  ListingDetailView,
  type MarketplaceListingDetailPayload
} from "@/components/marketplace/listing-detail";
import { getApiBaseUrl } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function MarketplaceListingPage({
  params
}: {
  params: Promise<{ listingId: string }>;
}) {
  const { listingId } = await params;
  const res = await fetch(
    `${getApiBaseUrl()}/api/v1/marketplace/listings/${encodeURIComponent(listingId)}`,
    { cache: "no-store" }
  );
  if (!res.ok) {
    notFound();
  }
  const detail = (await res.json()) as MarketplaceListingDetailPayload;
  return <ListingDetailView detail={detail} />;
}
