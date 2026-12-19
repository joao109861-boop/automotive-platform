import { createAuthClient } from "better-auth/client";
import { jwtClient } from "better-auth/client/plugins";
import { passkeyClient } from "@better-auth/passkey/client";

export interface PlatformAuthClientError {
  message?: string;
}

export interface PlatformAuthPasskeyRecord {
  id: string;
  name?: string | null;
  deviceType?: string | null;
  createdAt?: string | Date | null;
}

export interface PlatformAuthClient {
  signIn: {
    passkey: () => Promise<{ error?: PlatformAuthClientError | null } | null | undefined>;
  };
  passkey: {
    addPasskey: (options?: {
      name?: string;
      authenticatorAttachment?: "platform" | "cross-platform";
    }) => Promise<{ error?: PlatformAuthClientError | null } | null | undefined>;
    listUserPasskeys: () => Promise<{
      data?: PlatformAuthPasskeyRecord[] | null;
      error?: PlatformAuthClientError | null;
    } | null | undefined>;
    deletePasskey: (options: {
      id: string;
    }) => Promise<{ error?: PlatformAuthClientError | null } | null | undefined>;
  };
}

export function createPlatformAuthClient(baseURL?: string): PlatformAuthClient {
  const resolvedBaseUrl =
    baseURL ??
    (typeof window !== "undefined"
      ? window.location.origin
      : (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"));
  return createAuthClient({
    baseURL: resolvedBaseUrl,
    plugins: [jwtClient(), passkeyClient()]
  }) as unknown as PlatformAuthClient;
}
