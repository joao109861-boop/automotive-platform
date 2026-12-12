import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const qs = request.nextUrl.searchParams.toString();
  return proxyFastApiJson(
    request.headers,
    `/api/v1/admin/physical-verifications${qs ? `?${qs}` : ""}`,
    { method: "GET" }
  );
}
