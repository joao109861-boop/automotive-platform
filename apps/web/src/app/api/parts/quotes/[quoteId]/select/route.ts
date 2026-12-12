import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ quoteId: string }> }
): Promise<NextResponse> {
  const { quoteId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/parts/quotes/${encodeURIComponent(quoteId)}/select`,
    { method: "POST" }
  );
}
