import { NextResponse, type NextRequest } from "next/server";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(request.headers);
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const res = await callFastApiAuthenticated("/api/v1/identity/me", {
    method: "GET",
    token: session.token
  });
  return NextResponse.json(res.data ?? res.error, { status: res.status });
}
