import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ requestId: string }> }
): Promise<NextResponse> {
  const { requestId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/service-requests/${encodeURIComponent(requestId)}`,
    { method: "GET" }
  );
}
