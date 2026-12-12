import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ orgId: string; roleId: string }> }
): Promise<NextResponse> {
  const { orgId, roleId } = await context.params;
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  return proxyFastApiJson(
    request.headers,
    `/api/v1/organizations/${encodeURIComponent(orgId)}/roles/${encodeURIComponent(roleId)}`,
    { method: "PATCH", body }
  );
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ orgId: string; roleId: string }> }
): Promise<NextResponse> {
  const { orgId, roleId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/organizations/${encodeURIComponent(orgId)}/roles/${encodeURIComponent(roleId)}`,
    { method: "DELETE" }
  );
}
