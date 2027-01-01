import { NextResponse, type NextRequest } from "next/server";
import { getApiBaseUrl, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ documentId: string }> }
): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(request.headers);
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const { documentId } = await context.params;
  const res = await fetch(
    `${getApiBaseUrl()}/api/v1/autostudio/documents/${encodeURIComponent(documentId)}/content`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${session.token}` },
      cache: "no-store"
    }
  );

  if (!res.ok) {
    return NextResponse.json({ error: "document_unavailable" }, { status: res.status });
  }

  const buffer = await res.arrayBuffer();
  const headers: Record<string, string> = {
    "Content-Type": res.headers.get("Content-Type") ?? "application/octet-stream",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff"
  };
  const disposition = res.headers.get("Content-Disposition");
  if (disposition) {
    headers["Content-Disposition"] = disposition;
  }

  return new NextResponse(buffer, {
    status: 200,
    headers
  });
}
