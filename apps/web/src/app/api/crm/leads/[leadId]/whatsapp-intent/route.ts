import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ leadId: string }> }
): Promise<NextResponse> {
  const { leadId } = await context.params;
  const body = await request.json().catch(() => ({}));
  return proxyFastApiJson(
    request.headers,
    `/api/v1/crm/leads/${encodeURIComponent(leadId)}/whatsapp-intent`,
    { method: "POST", body }
  );
}
