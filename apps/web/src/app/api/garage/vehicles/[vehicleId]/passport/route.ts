import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ vehicleId: string }> }
): Promise<NextResponse> {
  const { vehicleId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/passport/vehicles/${encodeURIComponent(vehicleId)}`,
    { method: "GET" }
  );
}
