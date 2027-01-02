import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const sp = request.nextUrl.searchParams;
  const qs = sp.toString();
  const path = qs ? `/api/v1/autoreport/my-reports?${qs}` : "/api/v1/autoreport/my-reports";
  return proxyFastApiJson(request.headers, path, { method: "GET" });
}
