import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest): Promise<NextResponse> {
  return proxyFastApiJson(request.headers, "/api/v1/admin/security/verify-passkey", {
    method: "POST"
  });
}
