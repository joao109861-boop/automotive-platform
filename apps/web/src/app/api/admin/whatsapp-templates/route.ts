import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  return proxyFastApiJson(request.headers, "/api/v1/admin/whatsapp-templates", {
    method: "GET"
  });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  return proxyFastApiJson(
    request.headers,
    "/api/v1/admin/whatsapp-templates/whatsapp_listing_contact",
    { method: "PUT", body }
  );
}
