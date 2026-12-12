import { NextResponse, type NextRequest } from "next/server";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orgId: string }> }
): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(request.headers);
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { orgId } = await context.params;
  const res = await callFastApiAuthenticated(
    `/api/v1/organizations/${encodeURIComponent(orgId)}/branches`,
    { method: "GET", token: session.token }
  );
  return NextResponse.json(res.data ?? res.error, { status: res.status });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orgId: string }> }
): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(request.headers);
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const { orgId } = await context.params;
  const res = await callFastApiAuthenticated(
    `/api/v1/organizations/${encodeURIComponent(orgId)}/branches`,
    { method: "POST", body, token: session.token }
  );
  return NextResponse.json(res.data ?? res.error, { status: res.status });
}
