import type { NextRequest } from "next/server";
import { getAuthBundle } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<Response> {
  const { auth } = await getAuthBundle();
  return auth.handler(request);
}

export async function POST(request: NextRequest): Promise<Response> {
  const { auth } = await getAuthBundle();
  return auth.handler(request);
}
