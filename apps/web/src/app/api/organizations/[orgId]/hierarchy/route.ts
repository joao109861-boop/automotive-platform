import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ orgId: string }> }
): Promise<NextResponse> {
  const { orgId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/organizations/${encodeURIComponent(orgId)}/hierarchy/overview`,
    { method: "GET" }
  );
}
