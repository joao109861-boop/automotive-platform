import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ userId: string }> }
): Promise<NextResponse> {
  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  const { userId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/admin/users/${encodeURIComponent(userId)}/profiles`,
    { method: "PATCH", body }
  );
}
