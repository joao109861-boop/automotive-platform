import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiOptionalAuthJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ listingId: string }> }
): Promise<NextResponse> {
  const { listingId } = await context.params;
  return proxyFastApiOptionalAuthJson(
    request.headers,
    `/api/v1/listings/${encodeURIComponent(listingId)}/whatsapp-click`,
    { method: "POST" }
  );
}
