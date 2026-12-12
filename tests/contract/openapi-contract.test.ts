import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MONOREPO_ROOT = path.resolve(__dirname, "../..");
const OPENAPI_PATH = path.join(MONOREPO_ROOT, "packages", "api-client", "openapi.json");

describe("OpenAPI canonical contract", () => {
  it("matches live FastAPI app.openapi() schema without drift", () => {
    expect(fs.existsSync(OPENAPI_PATH)).toBe(true);
    const committedSchema = JSON.parse(fs.readFileSync(OPENAPI_PATH, "utf-8"));

    const liveJson = execFileSync(
      "uv",
      ["run", "--directory", "apps/api", "python", "-c", "import json; from app.main import app; print(json.dumps(app.openapi()))"],
      { cwd: MONOREPO_ROOT, encoding: "utf-8" }
    );
    const liveSchema = JSON.parse(liveJson);

    expect(committedSchema.openapi).toBe(liveSchema.openapi);
    expect(Object.keys(committedSchema.paths ?? {}).sort()).toEqual(
      Object.keys(liveSchema.paths ?? {}).sort()
    );
    expect(committedSchema).toEqual(liveSchema);
  }, 30_000);
});
