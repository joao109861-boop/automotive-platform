import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { userFaceDescriptor } from "@automotive-platform/database";
import { getAuthBundle } from "@/lib/auth-server";
import { getServerAuthenticatedSession } from "@/lib/server-identity";

export const dynamic = "force-dynamic";

function isValidDescriptor(input: unknown): input is number[] {
  return (
    Array.isArray(input) &&
    input.length === 128 &&
    input.every((v) => typeof v === "number" && Number.isFinite(v))
  );
}

export async function GET(): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { bundle } = await getAuthBundle();
  const rows = await bundle.db
    .select({
      label: userFaceDescriptor.label,
      updatedAt: userFaceDescriptor.updatedAt
    })
    .from(userFaceDescriptor)
    .where(eq(userFaceDescriptor.userId, session.user.id))
    .limit(1);

  const row = rows[0];
  return NextResponse.json({
    enrolled: Boolean(row),
    label: row?.label ?? null,
    updatedAt: row?.updatedAt ? new Date(row.updatedAt).toISOString() : null
  });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    descriptor?: unknown;
    label?: unknown;
  } | null;

  if (!body || !isValidDescriptor(body.descriptor)) {
    return NextResponse.json(
      {
        error: "invalid_descriptor",
        message: "Descritor facial inválido (esperado vetor de 128 números)."
      },
      { status: 400 }
    );
  }

  const label =
    typeof body.label === "string" && body.label.trim().length > 0
      ? body.label.trim().slice(0, 60)
      : "Rosto principal";

  const now = new Date();
  const descriptorJson = JSON.stringify(body.descriptor);
  const { bundle } = await getAuthBundle();

  await bundle.db
    .insert(userFaceDescriptor)
    .values({
      id: randomUUID(),
      userId: session.user.id,
      descriptorJson,
      label,
      createdAt: now,
      updatedAt: now
    })
    .onConflictDoUpdate({
      target: userFaceDescriptor.userId,
      set: {
        descriptorJson,
        label,
        updatedAt: now
      }
    });

  return NextResponse.json({
    enrolled: true,
    label,
    updatedAt: now.toISOString()
  });
}

export async function DELETE(): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession().catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { bundle } = await getAuthBundle();
  await bundle.db
    .delete(userFaceDescriptor)
    .where(eq(userFaceDescriptor.userId, session.user.id));

  return NextResponse.json({ enrolled: false });
}
