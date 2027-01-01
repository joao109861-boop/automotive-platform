import { NextResponse, type NextRequest } from "next/server";
import { getApiBaseUrl, getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ draftId: string }> }
): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(request.headers);
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const { draftId } = await context.params;
  const incoming = await request.formData().catch(() => null);
  if (!incoming) {
    return NextResponse.json({ error: "invalid_multipart_form" }, { status: 400 });
  }

  const file = incoming.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "missing_file" }, { status: 400 });
  }

  const documentCategory = String(incoming.get("documentCategory") ?? "maintenance_receipt").trim();
  const notesRaw = incoming.get("notes");
  const notes = typeof notesRaw === "string" ? notesRaw.trim() : "";

  const upstreamForm = new FormData();
  upstreamForm.append("documentCategory", documentCategory);
  if (notes) {
    upstreamForm.append("notes", notes);
  }
  const bytes = await file.arrayBuffer();
  upstreamForm.append(
    "file",
    new Blob([bytes], { type: file.type || "application/octet-stream" }),
    file.name || "documento"
  );

  const res = await fetch(
    `${getApiBaseUrl()}/api/v1/autostudio/drafts/${encodeURIComponent(draftId)}/documents`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.token}`
      },
      body: upstreamForm,
      cache: "no-store"
    }
  );

  const payload = await res.json().catch(() => null);
  return NextResponse.json(payload, { status: res.status });
}
