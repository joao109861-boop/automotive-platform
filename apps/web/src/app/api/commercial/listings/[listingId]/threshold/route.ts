import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ listingId: string }> }
): Promise<NextResponse> {
  const { listingId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/listings/${encodeURIComponent(listingId)}/offer-threshold`,
    { method: "GET" }
  );
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ listingId: string }> }
): Promise<NextResponse> {
  const { listingId } = await context.params;
  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  return proxyFastApiJson(
    request.headers,
    `/api/v1/listings/${encodeURIComponent(listingId)}/offer-threshold`,
    { method: "PUT", body }
  );
}
