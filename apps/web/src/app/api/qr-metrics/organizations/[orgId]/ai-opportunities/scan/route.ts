import { type NextRequest, type NextResponse } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ orgId: string }> }
): Promise<NextResponse> {
  const { orgId } = await context.params;
  const dateKey = request.nextUrl.searchParams.get("localDateKey");
  const suffix = dateKey ? `?localDateKey=${encodeURIComponent(dateKey)}` : "";
  return proxyFastApiJson(
    request.headers,
    `/api/v1/qr-metrics/organizations/${encodeURIComponent(orgId)}/ai-opportunities/scan${suffix}`,
    { method: "POST" }
  );
}
