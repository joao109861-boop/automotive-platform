import { notFound, redirect } from "next/navigation";
import {
  ProSellerStorefrontView,
  type ProSellerPayload
} from "@/components/sellers/pro-seller-storefront-view";
import { getApiBaseUrl, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function ProSellerProfilePage({
  params
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  const [res, session] = await Promise.all([
    fetch(`${getApiBaseUrl()}/api/v1/sellers/${encodeURIComponent(userId)}`, {
      cache: "no-store"
    }),
    getServerAuthenticatedSession()
  ]);
  if (!res.ok) {
    notFound();
  }
  const pro = (await res.json()) as ProSellerPayload;
  if (pro.slug && pro.slug !== userId) {
    redirect(`/loja-virtual/${encodeURIComponent(pro.slug)}`);
  }
  return <ProSellerStorefrontView pro={pro} isAuthenticated={Boolean(session)} />;
}
