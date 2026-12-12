import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiOptionalAuthJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const qs = request.nextUrl.searchParams.toString();
  const path = qs ? `/api/v1/marketplace/listings?${qs}` : "/api/v1/marketplace/listings";
  return proxyFastApiOptionalAuthJson(request.headers, path);
}
