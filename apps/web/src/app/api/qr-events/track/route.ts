import { NextResponse, type NextRequest } from "next/server";
import { getApiBaseUrl, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  const session = await getServerAuthenticatedSession(request.headers).catch(() => null);
  const headersObj: Record<string, string> = { "Content-Type": "application/json" };
  const ua = request.headers.get("user-agent");
  if (ua) headersObj["User-Agent"] = ua;
  if (session?.token) headersObj.Authorization = `Bearer ${session.token}`;
  const response = await fetch(`${getApiBaseUrl()}/api/v1/qr-events/track`, {
    method: "POST",
    headers: headersObj,
    body: JSON.stringify(body),
    cache: "no-store"
  });
  const payload = await response.json().catch(() => null);
  return NextResponse.json(payload, { status: response.status });
}
