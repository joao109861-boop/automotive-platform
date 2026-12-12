import { NextResponse, type NextRequest } from "next/server";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ tradeInId: string }> }
): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(request.headers);
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const { tradeInId } = await context.params;
  const res = await callFastApiAuthenticated(
    `/api/v1/trade-ins/${encodeURIComponent(tradeInId)}`,
    { method: "DELETE", token: session.token }
  );
  if (res.status === 204) {
    return new NextResponse(null, { status: 204 });
  }
  return NextResponse.json(res.data ?? res.error, { status: res.status });
}
