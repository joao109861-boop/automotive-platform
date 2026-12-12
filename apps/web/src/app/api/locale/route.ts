import { NextResponse, type NextRequest } from "next/server";
import { supportedLocaleSchema } from "@automotive-platform/validation";
import { LOCALE_COOKIE_NAME } from "@/i18n/request";

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const parsed = supportedLocaleSchema.safeParse(
    typeof body === "object" && body !== null ? (body as Record<string, unknown>).locale : undefined
  );

  if (!parsed.success) {
    return NextResponse.json({ error: "unsupported_locale" }, { status: 400 });
  }

  const response = NextResponse.json({ locale: parsed.data }, { status: 200 });
  response.cookies.set(LOCALE_COOKIE_NAME, parsed.data, {
    path: "/",
    maxAge: 31536000,
    sameSite: "lax"
  });
  return response;
}
