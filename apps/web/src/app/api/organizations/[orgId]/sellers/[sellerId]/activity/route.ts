import { type NextRequest, type NextResponse } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orgId: string; sellerId: string }> }
): Promise<NextResponse> {
  const { orgId, sellerId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/organizations/${encodeURIComponent(orgId)}/sellers/${encodeURIComponent(sellerId)}/activity`,
    { method: "GET" }
  );
}
