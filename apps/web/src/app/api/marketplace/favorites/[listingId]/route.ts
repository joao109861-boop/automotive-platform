import { NextResponse, type NextRequest } from "next/server";
import { getServerAuthenticatedSession, getApiBaseUrl } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ listingId: string }> }
): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(request.headers);
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const { listingId } = await context.params;
  const res = await fetch(
    `${getApiBaseUrl()}/api/v1/marketplace/favorites/${encodeURIComponent(listingId)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${session.token}` },
      cache: "no-store"
    }
  );
  return new NextResponse(null, { status: res.status });
}
