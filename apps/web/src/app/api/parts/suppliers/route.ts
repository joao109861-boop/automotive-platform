import { NextResponse, type NextRequest } from "next/server";
import { getApiBaseUrl, proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const qs = request.nextUrl.searchParams.toString();
  const res = await fetch(`${getApiBaseUrl()}/api/v1/parts/suppliers${qs ? `?${qs}` : ""}`, {
    cache: "no-store"
  });
  const data = await res.json().catch(() => null);
  return NextResponse.json(data, { status: res.status });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  return proxyFastApiJson(request.headers, "/api/v1/parts/suppliers", { method: "POST", body });
}
