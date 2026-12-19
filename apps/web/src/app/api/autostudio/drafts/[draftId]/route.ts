import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ draftId: string }> }
): Promise<NextResponse> {
  const { draftId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/autostudio/drafts/${encodeURIComponent(draftId)}`,
    { method: "GET" }
  );
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ draftId: string }> }
): Promise<NextResponse> {
  const { draftId } = await context.params;
  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }
  return proxyFastApiJson(
    request.headers,
    `/api/v1/autostudio/drafts/${encodeURIComponent(draftId)}`,
    { method: "PATCH", body }
  );
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ draftId: string }> }
): Promise<NextResponse> {
  const { draftId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/autostudio/drafts/${encodeURIComponent(draftId)}`,
    { method: "DELETE" }
  );
}
