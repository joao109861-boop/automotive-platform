import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const scope = request.nextUrl.searchParams.get("scope") === "sent" ? "sent" : "received";
  return proxyFastApiJson(request.headers, `/api/v1/offers/${scope}`, { method: "GET" });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  return proxyFastApiJson(request.headers, "/api/v1/offers", { method: "POST", body });
}
