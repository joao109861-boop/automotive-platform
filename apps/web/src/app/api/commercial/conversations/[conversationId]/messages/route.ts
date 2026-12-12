import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ conversationId: string }> }
): Promise<NextResponse> {
  const { conversationId } = await context.params;
  const search = request.nextUrl.searchParams.toString();
  const suffix = search ? `?${search}` : "";
  return proxyFastApiJson(
    request.headers,
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages${suffix}`,
    { method: "GET" }
  );
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ conversationId: string }> }
): Promise<NextResponse> {
  const { conversationId } = await context.params;
  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  return proxyFastApiJson(
    request.headers,
    `/api/v1/conversations/${encodeURIComponent(conversationId)}/messages`,
    { method: "POST", body }
  );
}
