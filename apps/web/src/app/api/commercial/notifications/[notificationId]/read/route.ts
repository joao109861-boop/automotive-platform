import { NextResponse, type NextRequest } from "next/server";
import { proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ notificationId: string }> }
): Promise<NextResponse> {
  const { notificationId } = await context.params;
  return proxyFastApiJson(
    request.headers,
    `/api/v1/notifications/${encodeURIComponent(notificationId)}/read`,
    { method: "PATCH" }
  );
}
