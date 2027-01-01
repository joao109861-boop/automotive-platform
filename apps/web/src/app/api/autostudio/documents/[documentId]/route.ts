import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ documentId: string }> }
): Promise<NextResponse> {
  const { documentId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/autostudio/documents/${encodeURIComponent(documentId)}`,
    { method: "DELETE" }
  );
}
