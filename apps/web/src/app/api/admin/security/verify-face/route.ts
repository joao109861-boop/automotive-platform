import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { userFaceDescriptor } from "@automotive-platform/database";
import { getAuthBundle } from "@/lib/auth-server";
import { getServerAuthenticatedSession, proxyFastApiJson } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

const ADMIN_FACE_DISTANCE_THRESHOLD = 0.48;

function isValidDescriptor(input: unknown): input is number[] {
  return (
    Array.isArray(input) &&
    input.length === 128 &&
    input.every((v) => typeof v === "number" && Number.isFinite(v))
  );
}

function euclideanDistance(a: readonly number[], b: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < 128; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as { descriptor?: unknown } | null;
  if (!body || !isValidDescriptor(body.descriptor)) {
    return NextResponse.json(
      { detail: { message: "Descritor facial inválido." } },
      { status: 400 }
    );
  }

  const { bundle } = await getAuthBundle();
  const rows = await bundle.db
    .select({ descriptorJson: userFaceDescriptor.descriptorJson })
    .from(userFaceDescriptor)
    .where(eq(userFaceDescriptor.userId, session.user.id))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return NextResponse.json(
      {
        detail: {
          message:
            "Nenhum rosto cadastrado na conta admin. Cadastre em Minha Conta primeiro ou use o PIN."
        }
      },
      { status: 400 }
    );
  }

  let stored: unknown;
  try {
    stored = JSON.parse(row.descriptorJson);
  } catch {
    return NextResponse.json(
      { detail: { message: "Dados faciais corrompidos. Recadastre seu rosto em Minha Conta." } },
      { status: 400 }
    );
  }

  if (!isValidDescriptor(stored)) {
    return NextResponse.json(
      { detail: { message: "Dados faciais inválidos. Recadastre seu rosto em Minha Conta." } },
      { status: 400 }
    );
  }

  const distance = euclideanDistance(body.descriptor, stored);
  if (distance >= ADMIN_FACE_DISTANCE_THRESHOLD) {
    return NextResponse.json(
      { detail: { message: "Rosto não corresponde à conta administradora." } },
      { status: 401 }
    );
  }

  return proxyFastApiJson(request.headers, "/api/v1/admin/security/verify-passkey", {
    method: "POST",
    body: { verified: true, method: "face_camera" }
  });
}
