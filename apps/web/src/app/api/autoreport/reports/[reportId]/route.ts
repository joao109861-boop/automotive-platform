import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ reportId: string }> }
): Promise<NextResponse> {
  const { reportId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/autoreport/reports/${encodeURIComponent(reportId)}`,
    { method: "GET" }
  );
}
