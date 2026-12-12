import { NextResponse, type NextRequest } from "next/server";
import { callFastApiAuthenticated, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(request.headers);
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const res = await callFastApiAuthenticated("/api/v1/vehicles", {
    method: "GET",
    token: session.token
  });
  return NextResponse.json(res.data ?? res.error, { status: res.status });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(request.headers);
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const res = await callFastApiAuthenticated("/api/v1/vehicles", {
    method: "POST",
    body,
    token: session.token
  });
  return NextResponse.json(res.data ?? res.error, { status: res.status });
}
