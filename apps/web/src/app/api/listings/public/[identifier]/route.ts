import { type NextRequest, type NextResponse } from "next/server";
import { proxyFastApiOptionalAuthJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ identifier: string }> }
): Promise<NextResponse> {
  const { identifier } = await context.params;
  const locale = request.nextUrl.searchParams.get("locale") ?? "pt-BR";
  return proxyFastApiOptionalAuthJson(
    request.headers,
    `/api/v1/listings/public/${encodeURIComponent(identifier)}?locale=${encodeURIComponent(locale)}`,
    { method: "GET" }
  );
}
