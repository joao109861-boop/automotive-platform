import { NextResponse, type NextRequest } from "next/server";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ vehicleId: string }> }
): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(request.headers);
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { vehicleId } = await context.params;
  const res = await callFastApiAuthenticated(`/api/v1/vehicles/${encodeURIComponent(vehicleId)}`, {
    method: "GET",
    token: session.token
  });
  return NextResponse.json(res.data ?? res.error, { status: res.status });
}
