import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ assetId: string }> }
): Promise<NextResponse> {
  const { assetId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/autostudio/media/assets/${encodeURIComponent(assetId)}`,
    { method: "DELETE" }
  );
}
