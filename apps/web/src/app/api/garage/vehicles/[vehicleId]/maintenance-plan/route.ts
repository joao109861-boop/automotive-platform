import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ vehicleId: string }> }
): Promise<NextResponse> {
  const { vehicleId } = await context.params;
  const qs = request.nextUrl.searchParams.toString();
  const suffix = qs ? `?${qs}` : "";
  return proxyFastApiJson(
    request.headers,
    `/api/v1/garage/vehicles/${encodeURIComponent(vehicleId)}/maintenance-plan${suffix}`,
    { method: "GET" }
  );
}
