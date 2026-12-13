import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiOptionalAuthJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ subjectType: string; subjectId: string }> }
): Promise<NextResponse> {
  const { subjectType, subjectId } = await context.params;
  return proxyFastApiOptionalAuthJson(
    request.headers,
    `/api/v1/reputation/${encodeURIComponent(subjectType)}/${encodeURIComponent(subjectId)}`,
    { method: "GET" }
  );
}
