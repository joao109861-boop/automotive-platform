import { notFound, redirect } from "next/navigation";
import {
  DealerStorefrontView,
  type DealerStorefrontPayload
} from "@/components/dealers/dealer-storefront-view";
import { getApiBaseUrl, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export default async function DealerStorefrontPage({
  params
}: {
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  const [res, session] = await Promise.all([
    fetch(`${getApiBaseUrl()}/api/v1/dealers/${encodeURIComponent(orgId)}`, {
      cache: "no-store"
    }),
    getServerAuthenticatedSession()
  ]);
  if (!res.ok) {
    notFound();
  }
  const store = (await res.json()) as DealerStorefrontPayload;
  if (store.slug && store.slug !== orgId) {
    redirect(`/lojas/${encodeURIComponent(store.slug)}`);
  }
  return <DealerStorefrontView store={store} isAuthenticated={Boolean(session)} />;
}
