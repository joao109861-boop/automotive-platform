import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orgId: string; sellerId: string }> }
): Promise<NextResponse> {
  const { orgId, sellerId } = await context.params;
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  return proxyFastApiJson(
    request.headers,
    `/api/v1/organizations/${encodeURIComponent(orgId)}/sellers/${encodeURIComponent(sellerId)}/transfer-vehicles`,
    { method: "POST", body }
  );
}
