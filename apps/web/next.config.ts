import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");
const monorepoRoot = path.resolve(process.cwd(), "../..");

const nextConfig: NextConfig = {
  outputFileTracingRoot: monorepoRoot,
  turbopack: {
    root: monorepoRoot
  },
  serverExternalPackages: ["@libsql/client"],
  transpilePackages: [
    "@automotive-platform/api-client",
    "@automotive-platform/design-tokens",
    "@automotive-platform/translations",
    "@automotive-platform/types",
    "@automotive-platform/validation"
  ]
};

export default withNextIntl(nextConfig);
