import { NextResponse, type NextRequest } from "next/server";
import { getApiBaseUrl } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ versionId: string }> }
): Promise<NextResponse> {
  const { versionId } = await context.params;
  const res = await fetch(
    `${getApiBaseUrl()}/api/v1/marketplace/media/${encodeURIComponent(versionId)}`,
    { method: "GET", cache: "no-store" }
  );
  if (!res.ok) {
    return NextResponse.json({ error: "media_unavailable" }, { status: res.status });
  }
  const buffer = await res.arrayBuffer();
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": res.headers.get("Content-Type") ?? "image/webp",
      "Cache-Control": "public, max-age=300"
    }
  });
}
