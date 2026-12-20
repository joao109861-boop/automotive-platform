import { notFound } from "next/navigation";
import {
  ProSellerStorefrontView,
  type ProSellerPayload
} from "@/components/sellers/pro-seller-storefront-view";
import { getApiBaseUrl, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function LojaVirtualBySlugPage({
  params
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [res, session] = await Promise.all([
    fetch(`${getApiBaseUrl()}/api/v1/sellers/${encodeURIComponent(slug)}`, {
      cache: "no-store"
    }),
    getServerAuthenticatedSession()
  ]);
  if (!res.ok) {
    notFound();
  }
  const pro = (await res.json()) as ProSellerPayload;
  return <ProSellerStorefrontView pro={pro} isAuthenticated={Boolean(session)} />;
}
