import { type NextRequest, type NextResponse } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const params = new URLSearchParams();
  const organizationId = request.nextUrl.searchParams.get("organizationId")?.trim();
  const limit = request.nextUrl.searchParams.get("limit")?.trim();
  if (organizationId) params.set("organizationId", organizationId);
  if (limit) params.set("limit", limit);
  const qs = params.toString();
  return proxyFastApiJson(
    request.headers,
    `/api/v1/autotrade/evaluations${qs ? `?${qs}` : ""}`,
    { method: "GET" }
  );
}
