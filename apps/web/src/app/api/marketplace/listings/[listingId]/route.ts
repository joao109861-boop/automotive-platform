import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiOptionalAuthJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ listingId: string }> }
): Promise<NextResponse> {
  const { listingId } = await context.params;
  return proxyFastApiOptionalAuthJson(
    request.headers,
    `/api/v1/marketplace/listings/${encodeURIComponent(listingId)}`
  );
}
