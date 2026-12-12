import { NextResponse } from "next/server";
import { collectFoundationStatus } from "@/lib/foundation-status";

export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const snapshot = await collectFoundationStatus();
  return NextResponse.json(snapshot, { status: 200 });
}
