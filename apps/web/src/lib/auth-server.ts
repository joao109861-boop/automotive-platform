import { createAuthInstance } from "@automotive-platform/authentication";

type AuthResult = Awaited<ReturnType<typeof createAuthInstance>>;

let cachedAuthPromise: Promise<AuthResult> | null = null;

export function getAuthBundle(): Promise<AuthResult> {
  if (!cachedAuthPromise) {
    cachedAuthPromise = createAuthInstance().catch((error) => {
      cachedAuthPromise = null;
      throw error;
    });
  }
  return cachedAuthPromise;
}
