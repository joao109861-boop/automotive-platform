import { createApiClient } from "@automotive-platform/api-client";
import { createDatabaseBundle } from "@automotive-platform/database";
import { getAuthBundle } from "./auth-server";

export interface FoundationStatusSnapshot {
  timestampUtc: string;
  environment: string;
  web: {
    status: "ok";
    framework: "Next.js 16 + React 19";
  };
  api: {
    status: "ok" | "offline" | "degraded";
    baseUrl: string;
    databaseMode: string | null;
    aiPaidCallsEnabled: boolean;
    error: string | null;
  };
  database: {
    status: "ok" | "degraded" | "offline";
    mode: "local-libsql" | "remote-turso";
    foreignKeysEnabled: boolean;
    drizzleTablesReady: boolean;
  };
  auth: {
    status: "ok" | "degraded";
    jwksKeyCount: number;
    ephemeralDevSecret: boolean;
  };
}

export async function collectFoundationStatus(): Promise<FoundationStatusSnapshot> {
  const timestampUtc = new Date().toISOString();
  const environment = process.env.APP_ENV ?? process.env.NODE_ENV ?? "development";
  const apiBaseUrl =
    process.env.API_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ||
    "http://127.0.0.1:8000";

  // 1. Check FastAPI via generated OpenAPI client
  let apiStatus: FoundationStatusSnapshot["api"] = {
    status: "offline",
    baseUrl: apiBaseUrl,
    databaseMode: null,
    aiPaidCallsEnabled: false,
    error: null
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const client = createApiClient({ baseUrl: apiBaseUrl });
    const { data, error } = await client.GET("/api/v1/health", {
      signal: controller.signal
    });
    clearTimeout(timer);

    if (data) {
      apiStatus = {
        status: data.status === "ok" ? "ok" : "degraded",
        baseUrl: apiBaseUrl,
        databaseMode: data.databaseMode,
        aiPaidCallsEnabled: data.flags.aiPaidCallsEnabled,
        error: null
      };
    } else if (error) {
      apiStatus.status = "degraded";
      apiStatus.error = "FastAPI returned non-200 health payload";
    }
  } catch (err) {
    apiStatus.error = err instanceof Error ? err.message : "FastAPI unreachable";
  }

  // 2. Check local/remote Drizzle + libSQL connection
  let dbStatus: FoundationStatusSnapshot["database"] = {
    status: "offline",
    mode: "local-libsql",
    foreignKeysEnabled: false,
    drizzleTablesReady: false
  };

  try {
    const bundle = await createDatabaseBundle();
    try {
      const fkRes = await bundle.client.execute("PRAGMA foreign_keys");
      const fkRow = fkRes.rows[0] as Record<string, unknown> | undefined;
      const fkEnabled = fkRow ? Number(Object.values(fkRow)[0]) === 1 : false;

      const tablesRes = await bundle.client.execute(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('foundation_probe_batches', 'foundation_probe_records', 'jwks')"
      );
      const ready = tablesRes.rows.length === 3;

      dbStatus = {
        status: fkEnabled && ready ? "ok" : "degraded",
        mode: bundle.mode,
        foreignKeysEnabled: fkEnabled,
        drizzleTablesReady: ready
      };
    } finally {
      bundle.client.close();
    }
  } catch {
    dbStatus.status = "offline";
  }

  // 3. Check Better Auth JWKS endpoint in-process
  let authStatus: FoundationStatusSnapshot["auth"] = {
    status: "degraded",
    jwksKeyCount: 0,
    ephemeralDevSecret: true
  };

  try {
    const authBundle = await getAuthBundle();
    const jwksReq = new Request(`${authBundle.baseURL}/api/auth/jwks`);
    const jwksRes = await authBundle.auth.handler(jwksReq);
    if (jwksRes.ok) {
      const payload = (await jwksRes.json()) as { keys?: unknown[] };
      const count = Array.isArray(payload.keys) ? payload.keys.length : 0;
      authStatus = {
        status: count > 0 ? "ok" : "degraded",
        jwksKeyCount: count,
        ephemeralDevSecret: authBundle.isEphemeralDevFallback
      };
    }
  } catch {
    authStatus.status = "degraded";
  }

  return {
    timestampUtc,
    environment,
    web: {
      status: "ok",
      framework: "Next.js 16 + React 19"
    },
    api: apiStatus,
    database: dbStatus,
    auth: authStatus
  };
}
