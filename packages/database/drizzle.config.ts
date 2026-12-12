import path from "node:path";
import { defineConfig } from "drizzle-kit";

const dbUrl = process.env.TURSO_DATABASE_URL ?? "file:../../.local/dev.db";

export default defineConfig({
  schema: "./src/schema/index.ts",
  out: "./migrations",
  dialect: "turso",
  dbCredentials: {
    url: dbUrl.startsWith("file:")
      ? `file:${path.resolve(process.cwd(), dbUrl.slice(5)).replace(/\\/g, "/")}`
      : dbUrl,
    authToken: process.env.TURSO_AUTH_TOKEN || undefined
  }
});
