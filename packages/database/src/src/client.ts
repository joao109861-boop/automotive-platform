import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema/index";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
export const MONOREPO_ROOT = path.resolve(currentDir, "../../..");

export interface DatabaseConfig {
  url: string;
  authToken?: string;
}

export function resolveDatabaseUrl(rawUrl?: string): string {
  const configured = rawUrl?.trim() || process.env.TURSO_DATABASE_URL?.trim() || "file:./.local/dev.db";
  if (!configured.startsWith("file:")) {
    return configured;
  }

  const filePart = configured.slice("file:".length);
  const absPath = path.isAbsolute(filePart) ? filePart : path.resolve(MONOREPO_ROOT, filePart);
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  return `file:${absPath.replace(/\\/g, "/")}`;
}

export function getDatabaseMode(url: string): "local-libsql" | "remote-turso" {
  return url.startsWith("file:") ? "local-libsql" : "remote-turso";
}

export interface DatabaseBundle {
  client: Client;
  db: LibSQLDatabase<typeof schema>;
  url: string;
  mode: "local-libsql" | "remote-turso";
}

export async function createDatabaseBundle(config?: Partial<DatabaseConfig>): Promise<DatabaseBundle> {
  const url = resolveDatabaseUrl(config?.url);
  const authToken = config?.authToken ?? (process.env.TURSO_AUTH_TOKEN?.trim() || undefined);

  const client = createClient({
    url,
    authToken
  });

  // Habilita integridade referencial por conexão no SQLite/libSQL
  await client.execute("PRAGMA foreign_keys = ON");

  const db = drizzle(client, { schema });
  return {
    client,
    db,
    url,
    mode: getDatabaseMode(url)
  };
}
