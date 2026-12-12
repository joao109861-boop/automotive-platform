import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ verificationId: string }> }
): Promise<NextResponse> {
  const { verificationId } = await context.params;
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  return proxyFastApiJson(
    request.headers,
    `/api/v1/admin/physical-verifications/${encodeURIComponent(verificationId)}/review`,
    { method: "POST", body }
  );
}
