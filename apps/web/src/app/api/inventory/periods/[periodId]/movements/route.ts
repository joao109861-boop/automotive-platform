import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ periodId: string }> }
): Promise<NextResponse> {
  const { periodId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/inventory/periods/${encodeURIComponent(periodId)}/movements`,
    { method: "GET" }
  );
}
