/**
 * Script seguro de bootstrap da conta Admin inicial.
 * Lê ADMIN_EMAIL e ADMIN_PASSWORD do ambiente / .env local (NUNCA versionar senhas).
 * O PIN de 4 dígitos é definido pelo próprio administrador na plataforma no 1º acesso.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq, and } from "drizzle-orm";
import { createAuthInstance } from "@automotive-platform/authentication";
import { profiles, user } from "@automotive-platform/database";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");

function loadDotEnvIfPresent() {
  const envPath = path.join(ROOT_DIR, ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

async function main() {
  loadDotEnvIfPresent();
  const email = process.env.ADMIN_EMAIL?.trim();
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password) {
    console.error("[admin:seed] Defina ADMIN_EMAIL e ADMIN_PASSWORD no arquivo .env antes de rodar.");
    process.exit(1);
  }
  if (password.length < 8) {
    console.error("[admin:seed] ADMIN_PASSWORD deve ter pelo menos 8 caracteres.");
    process.exit(1);
  }

  const { auth, bundle, baseURL } = await createAuthInstance();
  try {
    const existingUsers = await bundle.db.select().from(user).where(eq(user.email, email));
    let adminUserId: string;

    if (existingUsers.length === 0) {
      const signUpRes = await auth.handler(
        new Request(`${baseURL}/api/auth/sign-up/email`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "Administrador AutoPlatform",
            email,
            password
          })
        })
      );
      if (!signUpRes.ok) {
        const text = await signUpRes.text();
        throw new Error(`Falha ao criar conta admin via Better Auth: ${signUpRes.status} ${text}`);
      }
      const created = await bundle.db.select().from(user).where(eq(user.email, email));
      if (!created[0]) {
        throw new Error("Usuário admin criado, mas não encontrado no banco.");
      }
      adminUserId = created[0].id;
      console.log(`[admin:seed] Conta criada: ${email} (id=${adminUserId})`);
    } else {
      adminUserId = existingUsers[0]!.id;
      console.log(`[admin:seed] Conta já existente: ${email} (id=${adminUserId})`);
    }

    const nowIso = new Date().toISOString();
    for (const profileType of ["buyer", "admin"] as const) {
      const existingProf = await bundle.db
        .select()
        .from(profiles)
        .where(and(eq(profiles.userId, adminUserId), eq(profiles.profileType, profileType)));
      if (existingProf.length === 0) {
        await bundle.db.insert(profiles).values({
          id: crypto.randomUUID(),
          userId: adminUserId,
          profileType,
          status: "active",
          displayName: "Administrador AutoPlatform",
          countryCode: "BR",
          preferredLocale: "pt-BR",
          createdAt: nowIso,
          updatedAt: nowIso
        });
        console.log(`[admin:seed] Perfil '${profileType}' ativado.`);
      } else if (existingProf[0]!.status !== "active") {
        await bundle.db
          .update(profiles)
          .set({ status: "active", updatedAt: nowIso })
          .where(eq(profiles.id, existingProf[0]!.id));
        console.log(`[admin:seed] Perfil '${profileType}' reativado.`);
      }
    }

    console.log(
      "[admin:seed] Concluído. No primeiro acesso a /app/admin-console, defina seu PIN de 4 dígitos."
    );
  } finally {
    bundle.client.close();
  }
}

main().catch((err) => {
  console.error("[admin:seed] Erro:", err);
  process.exit(1);
});
