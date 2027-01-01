import { NextResponse, type NextRequest } from "next/server";
import {
  callFastApiAuthenticated,
  getApiBaseUrl,
  getServerAuthenticatedSession
} from "@/lib/server-identity";

export const dynamic = "force-dynamic";

interface UploadSessionResponse {
  assetId: string;
  draftId: string;
  uploadUrl: string;
  uploadToken: string;
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(request.headers);
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }

  const incoming = await request.formData().catch(() => null);
  if (!incoming) {
    return NextResponse.json({ error: "invalid_multipart_form" }, { status: 400 });
  }

  const file = incoming.get("file");
  const draftId = String(incoming.get("draftId") ?? "").trim();
  const captureStepCode = String(incoming.get("captureStepCode") ?? "front_left_34").trim();
  const plateDetected = String(incoming.get("plateDetected") ?? "false");
  const vehiclesOfferedForSale = String(incoming.get("vehiclesOfferedForSale") ?? "1");
  const plateBboxJson = incoming.get("plateBboxJson");
  const replaceExisting = String(incoming.get("replaceExisting") ?? "false") === "true";
  const autoApprove = String(incoming.get("autoApprove") ?? "false") === "true";
  const damageTypeRaw = incoming.get("damageType");
  const damageNotesRaw = incoming.get("damageNotes");
  const damageRepairedRaw = incoming.get("damageRepaired");
  const damagePhotoStageRaw = incoming.get("damagePhotoStage");
  const damageGroupIdRaw = incoming.get("damageGroupId");
  const damageType = typeof damageTypeRaw === "string" ? damageTypeRaw.trim() : "";
  const damageNotes = typeof damageNotesRaw === "string" ? damageNotesRaw.trim() : "";
  const damageRepaired = String(damageRepairedRaw ?? "false") === "true";
  const damagePhotoStage =
    typeof damagePhotoStageRaw === "string" ? damagePhotoStageRaw.trim() : "";
  const damageGroupId = typeof damageGroupIdRaw === "string" ? damageGroupIdRaw.trim() : "";

  if (!(file instanceof File) || !draftId) {
    return NextResponse.json({ error: "missing_file_or_draft" }, { status: 400 });
  }

  const sessionBody: Record<string, unknown> = {
    draftId,
    captureStepCode,
    originalFilename: file.name || "vehicle-photo.png",
    mimeType: file.type || "image/png",
    expectedByteSize: file.size,
    replaceExisting
  };
  if (damageType) {
    sessionBody.damageType = damageType;
  }
  if (damageNotes) {
    sessionBody.damageNotes = damageNotes;
  }
  if (captureStepCode === "damages") {
    sessionBody.damageRepaired = damageRepaired;
    if (damagePhotoStage) {
      sessionBody.damagePhotoStage = damagePhotoStage;
    }
    if (damageGroupId) {
      sessionBody.damageGroupId = damageGroupId;
    }
  }

  const sessionRes = await callFastApiAuthenticated<UploadSessionResponse>(
    "/api/v1/media/upload-sessions",
    {
      method: "POST",
      token: session.token,
      body: sessionBody
    }
  );

  if (!sessionRes.data) {
    return NextResponse.json(sessionRes.error, { status: sessionRes.status });
  }

  const upstreamForm = new FormData();
  upstreamForm.append("uploadToken", sessionRes.data.uploadToken);
  upstreamForm.append("plateDetected", plateDetected);
  upstreamForm.append("vehiclesOfferedForSale", vehiclesOfferedForSale);
  if (autoApprove) {
    upstreamForm.append("autoApprove", "true");
  }
  if (typeof plateBboxJson === "string" && plateBboxJson.trim()) {
    upstreamForm.append("plateBboxJson", plateBboxJson.trim());
  }
  const bytes = await file.arrayBuffer();
  upstreamForm.append(
    "file",
    new Blob([bytes], { type: file.type || "image/png" }),
    file.name || "vehicle-photo.png"
  );

  const uploadRes = await fetch(`${getApiBaseUrl()}${sessionRes.data.uploadUrl}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${session.token}`
    },
    body: upstreamForm,
    cache: "no-store"
  });

  const payload = await uploadRes.json().catch(() => null);
  return NextResponse.json(payload, { status: uploadRes.status });
}
