import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ listingId: string }> }
): Promise<NextResponse> {
  const { listingId } = await context.params;
  const body = (await request.json().catch(() => ({}))) ?? {};
  return proxyFastApiJson(
    request.headers,
    `/api/v1/listings/${encodeURIComponent(listingId)}/whatsapp-contact`,
    { method: "POST", body }
  );
}
