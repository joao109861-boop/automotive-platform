import { headers } from "next/headers";
import { getSessionAndJwtFromHeaders, type AuthenticatedSessionJwt } from "@automotive-platform/authentication";
import { getAuthBundle } from "@/lib/auth-server";

export function getApiBaseUrl(): string {
  return (
    process.env.API_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ||
    "http://127.0.0.1:8000"
  );
}

export async function getServerAuthenticatedSession(
  explicitHeaders?: Headers
): Promise<AuthenticatedSessionJwt | null> {
  const incoming = explicitHeaders ?? (await headers());
  const { auth, baseURL } = await getAuthBundle();
  return getSessionAndJwtFromHeaders(auth, baseURL, incoming);
}

export async function callFastApiAuthenticated<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    token: string;
  }
): Promise<{ status: number; data: T | null; error: unknown }> {
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${options.token}`
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store"
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { raw: text };
    }
  }

  if (!response.ok) {
    return { status: response.status, data: null, error: parsed };
  }
  return { status: response.status, data: parsed as T, error: null };
}
