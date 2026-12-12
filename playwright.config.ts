import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "on-first-retry"
  },
  webServer: [
    {
      command: "uv run --directory apps/api uvicorn app.main:app --host 127.0.0.1 --port 8000",
      url: "http://127.0.0.1:8000/api/v1/health",
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        APP_ENV: "test",
        TURSO_DATABASE_URL: "file:./.local/dev.db",
        AUTH_ISSUER: "http://127.0.0.1:3000",
        AUTH_AUDIENCE: "automotive-platform-api",
        AUTH_JWKS_URL: "http://127.0.0.1:3000/api/auth/jwks",
        AUTH_REQUIRE_ACTIVE_SESSION: "true",
        AI_PAID_CALLS_ENABLED: "false",
        NOTIFICATIONS_TEST_MODE: "true",
        PAYMENTS_TEST_MODE: "true"
      }
    },
    {
      command: "pnpm --filter @automotive-platform/web start",
      url: "http://127.0.0.1:3000/api/health",
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        APP_ENV: "test",
        TURSO_DATABASE_URL: "file:./.local/dev.db",
        API_BASE_URL: "http://127.0.0.1:8000",
        NEXT_PUBLIC_API_BASE_URL: "http://127.0.0.1:8000",
        BETTER_AUTH_URL: "http://127.0.0.1:3000",
        AUTH_ISSUER: "http://127.0.0.1:3000",
        AUTH_AUDIENCE: "automotive-platform-api",
        AUTH_JWKS_URL: "http://127.0.0.1:3000/api/auth/jwks",
        BETTER_AUTH_SECRET: "playwright-e2e-test-secret-minimum-32-chars",
        NOTIFICATIONS_TEST_MODE: "true"
      }
    }
  ]
});
