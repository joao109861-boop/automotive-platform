import { createAuthClient } from "better-auth/client";
import { jwtClient } from "better-auth/client/plugins";

export function createPlatformAuthClient(baseURL?: string) {
  return createAuthClient({
    baseURL: baseURL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
    plugins: [jwtClient()]
  });
}
