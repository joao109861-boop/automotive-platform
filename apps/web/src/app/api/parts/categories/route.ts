import { NextResponse } from "next/server";
import { getApiBaseUrl } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/v1/parts/categories`, { cache: "no-store" });
  const data = await res.json().catch(() => null);
  return NextResponse.json(data, { status: res.status });
}
