import { NextResponse, type NextRequest } from "next/server";
import { getApiBaseUrl, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ reportId: string; mediaVersionId: string }> }
): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(request.headers);
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const { reportId, mediaVersionId } = await context.params;
  const res = await fetch(
    `${getApiBaseUrl()}/api/v1/autoreport/reports/${encodeURIComponent(reportId)}/photos/${encodeURIComponent(mediaVersionId)}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${session.token}` },
      cache: "no-store"
    }
  );
  if (!res.ok) {
    return NextResponse.json({ error: "photo_unavailable" }, { status: res.status });
  }
  const buffer = await res.arrayBuffer();
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": res.headers.get("Content-Type") ?? "image/webp",
      "Cache-Control": "private, max-age=60",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
