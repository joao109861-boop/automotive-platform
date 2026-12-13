import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await request.json().catch(() => ({}));
  return proxyFastApiJson(request.headers, "/api/v1/radar/run", {
    method: "POST",
    body
  });
}
