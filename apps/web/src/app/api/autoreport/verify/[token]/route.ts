import { NextResponse, type NextRequest } from "next/server";
import { getApiBaseUrl } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ token: string }> }
): Promise<NextResponse> {
  const { token } = await context.params;
  const res = await fetch(
    `${getApiBaseUrl()}/api/v1/autoreport/verify/${encodeURIComponent(token)}`,
    { method: "GET", cache: "no-store" }
  );
  const payload = await res.json().catch(() => null);
  return NextResponse.json(payload, { status: res.status });
}
