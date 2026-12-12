import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ subscriptionId: string }> }
): Promise<NextResponse> {
  const { subscriptionId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/subscriptions/${encodeURIComponent(subscriptionId)}/simulate-expire`,
    { method: "POST" }
  );
}
