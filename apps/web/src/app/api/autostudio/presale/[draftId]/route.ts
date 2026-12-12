import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ draftId: string }> }
): Promise<NextResponse> {
  const { draftId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/presale/drafts/${encodeURIComponent(draftId)}/report`,
    { method: "POST" }
  );
}
