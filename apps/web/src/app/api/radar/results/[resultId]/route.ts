import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ resultId: string }> }
): Promise<NextResponse> {
  const { resultId } = await context.params;
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  return proxyFastApiJson(
    request.headers,
    `/api/v1/radar/results/${encodeURIComponent(resultId)}`,
    {
      method: "PATCH",
      body
    }
  );
}
