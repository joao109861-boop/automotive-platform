import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ jobId: string }> }
): Promise<NextResponse> {
  const { jobId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/jobs/${encodeURIComponent(jobId)}/run`,
    { method: "POST" }
  );
}
