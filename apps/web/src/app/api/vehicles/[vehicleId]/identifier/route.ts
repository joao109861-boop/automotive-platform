import { NextResponse, type NextRequest } from "next/server";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ vehicleId: string }> }
): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(request.headers);
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const { vehicleId } = await context.params;
  const res = await callFastApiAuthenticated(
    `/api/v1/vehicles/${encodeURIComponent(vehicleId)}/identifier`,
    {
      method: "PATCH",
      token: session.token,
      body
    }
  );
  return NextResponse.json(res.data ?? res.error, { status: res.status });
}
