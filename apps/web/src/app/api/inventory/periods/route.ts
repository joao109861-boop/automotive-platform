import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const qs = request.nextUrl.searchParams.toString();
  return proxyFastApiJson(request.headers, `/api/v1/inventory/periods${qs ? `?${qs}` : ""}`, {
    method: "GET"
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  return proxyFastApiJson(request.headers, "/api/v1/inventory/periods", {
    method: "POST",
    body
  });
}
