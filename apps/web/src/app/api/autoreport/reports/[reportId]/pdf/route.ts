import { NextResponse, type NextRequest } from "next/server";
import { getApiBaseUrl, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ reportId: string }> }
): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(request.headers);
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const { reportId } = await context.params;
  const res = await fetch(
    `${getApiBaseUrl()}/api/v1/autoreport/reports/${encodeURIComponent(reportId)}/pdf`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${session.token}` },
      cache: "no-store"
    }
  );
  if (!res.ok) {
    return NextResponse.json({ error: "pdf_unavailable" }, { status: res.status });
  }
  const buffer = await res.arrayBuffer();
  const headers: Record<string, string> = {
    "Content-Type": "application/pdf",
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff"
  };
  const disp = res.headers.get("Content-Disposition");
  if (disp) {
    headers["Content-Disposition"] = disp;
  }
  return new NextResponse(buffer, { status: 200, headers });
}
