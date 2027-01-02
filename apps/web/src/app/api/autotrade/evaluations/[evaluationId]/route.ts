import { type NextRequest, type NextResponse } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ evaluationId: string }> }
): Promise<NextResponse> {
  const { evaluationId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/autotrade/evaluations/${encodeURIComponent(evaluationId)}`,
    { method: "DELETE" }
  );
}
