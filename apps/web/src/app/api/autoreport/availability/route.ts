import { NextResponse, type NextRequest } from "next/server";
import { getApiBaseUrl, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const session = await getServerAuthenticatedSession(request.headers).catch(() => null);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (session?.token) {
    headers.Authorization = `Bearer ${session.token}`;
  }
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    headers["x-forwarded-for"] = fwd;
  }

  const res = await fetch(`${getApiBaseUrl()}/api/v1/autoreport/availability`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    cache: "no-store"
  });
  const payload = await res.json().catch(() => null);
  return NextResponse.json(payload, { status: res.status });
}
