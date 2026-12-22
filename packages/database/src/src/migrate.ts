import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/libsql/migrator";
import { createDatabaseBundle, MONOREPO_ROOT } from "./client";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_FOLDER = path.resolve(currentDir, "../migrations");

export async function runMigrations(databaseUrl?: string, authToken?: string): Promise<void> {
  const { client, db } = await createDatabaseBundle({ url: databaseUrl, authToken });
  try {
    await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    client.close();
  }
}

const isDirectExecution =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  if (!process.env.TURSO_DATABASE_URL?.trim()) {
    const rootEnvPath = path.join(MONOREPO_ROOT, ".env");
    if (fs.existsSync(rootEnvPath)) {
      try {
        (process as NodeJS.Process & { loadEnvFile?: (filePath?: string) => void }).loadEnvFile?.(
          rootEnvPath
        );
      } catch {
        // Ignora falha ao carregar .env opcional; ambiente explícito continua prevalecendo
      }
    }
  }

  runMigrations()
    .then(() => {
      console.log("[database] Drizzle migrations applied successfully.");
    })
    .catch((error: unknown) => {
      console.error("[database] Migration failed:", error);
      process.exit(1);
    });
}
