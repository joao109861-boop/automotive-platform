import { NextResponse, type NextRequest } from "next/server";
import { getApiBaseUrl } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ configId: string }> }
): Promise<NextResponse> {
  const { configId } = await context.params;
  const res = await fetch(
    `${getApiBaseUrl()}/api/v1/catalog/configurations/${encodeURIComponent(configId)}`,
    { cache: "no-store" }
  );
  const body = await res.json().catch(() => ({ error: "catalog_unavailable" }));
  return NextResponse.json(body, { status: res.status });
}
