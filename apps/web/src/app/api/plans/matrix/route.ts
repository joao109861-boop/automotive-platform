import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiOptionalAuthJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const qs = request.nextUrl.searchParams.toString();
  return proxyFastApiOptionalAuthJson(
    request.headers,
    `/api/v1/plans/matrix/public${qs ? `?${qs}` : ""}`,
    { method: "GET" }
  );
}
