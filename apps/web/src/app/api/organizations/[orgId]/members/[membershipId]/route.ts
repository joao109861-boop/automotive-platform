import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ orgId: string; membershipId: string }> }
): Promise<NextResponse> {
  const { orgId, membershipId } = await context.params;
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  return proxyFastApiJson(
    request.headers,
    `/api/v1/organizations/${encodeURIComponent(orgId)}/hierarchy/members/${encodeURIComponent(membershipId)}`,
    { method: "PATCH", body }
  );
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ orgId: string; membershipId: string }> }
): Promise<NextResponse> {
  const { orgId, membershipId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/organizations/${encodeURIComponent(orgId)}/hierarchy/members/${encodeURIComponent(membershipId)}`,
    { method: "DELETE" }
  );
}
