import { notFound } from "next/navigation";
import {
  DealerStorefrontView,
  type DealerStorefrontPayload
} from "@/components/dealers/dealer-storefront-view";
import { getApiBaseUrl, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function LojaBySlugPage({
  params
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [res, session] = await Promise.all([
    fetch(`${getApiBaseUrl()}/api/v1/dealers/${encodeURIComponent(slug)}`, {
      cache: "no-store"
    }),
    getServerAuthenticatedSession()
  ]);
  if (!res.ok) {
    notFound();
  }
  const store = (await res.json()) as DealerStorefrontPayload;
  return <DealerStorefrontView store={store} isAuthenticated={Boolean(session)} />;
}
