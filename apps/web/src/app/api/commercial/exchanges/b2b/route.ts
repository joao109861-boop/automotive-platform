import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  return proxyFastApiJson(request.headers, "/api/v1/exchanges/b2b", { method: "GET" });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const body = (await request.json().catch(() => null)) as {
    listingId?: string;
    enabledForB2b?: boolean;
    wholesaleNotes?: string | null;
  } | null;
  if (!body?.listingId) {
    return NextResponse.json({ error: "listing_id_required" }, { status: 400 });
  }
  return proxyFastApiJson(
    request.headers,
    `/api/v1/exchanges/b2b/${encodeURIComponent(body.listingId)}`,
    {
      method: "PUT",
      body: {
        enabledForB2b: Boolean(body.enabledForB2b),
        wholesaleNotes: body.wholesaleNotes ?? null
      }
    }
  );
}
