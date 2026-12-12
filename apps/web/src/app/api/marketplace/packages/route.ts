import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiOptionalAuthJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  return proxyFastApiOptionalAuthJson(request.headers, "/api/v1/marketplace/packages");
}
