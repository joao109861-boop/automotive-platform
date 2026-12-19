import { NextResponse } from "next/server";
import { headers } from "next/headers";
import {
  getSessionAndJwtFromHeaders,
  resolveApiBaseUrl,
  type AuthenticatedSessionJwt
} from "@automotive-platform/authentication";
import { getAuthBundle } from "@/lib/auth-server";

export function getApiBaseUrl(): string {
  return resolveApiBaseUrl();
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
    method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
    body?: unknown;
    token: string;
  }
): Promise<{ status: number; data: T | null; error: unknown }> {
  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      method: options.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${options.token}`
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store"
    });
  } catch {
    return {
      status: 503,
      data: null,
      error: {
        code: "api_unreachable",
        message: "API temporariamente indisponível"
      }
    };
  }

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

export async function proxyFastApiJson(
  incomingHeaders: Headers,
  fastApiPath: string,
  options: {
    method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
    body?: unknown;
  }
): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(incomingHeaders);
  if (!session) {
    return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  }
  const res = await callFastApiAuthenticated(fastApiPath, {
    method: options.method,
    body: options.body,
    token: session.token
  });
  return NextResponse.json(res.data ?? res.error, { status: res.status });
}

export async function proxyFastApiOptionalAuthJson(
  incomingHeaders: Headers,
  fastApiPath: string,
  options?: {
    method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
    body?: unknown;
  }
): Promise<NextResponse> {
  const session = await getServerAuthenticatedSession(incomingHeaders).catch(() => null);
  const headersObj: Record<string, string> = { "Content-Type": "application/json" };
  if (session?.token) {
    headersObj.Authorization = `Bearer ${session.token}`;
  }
  const response = await fetch(`${getApiBaseUrl()}${fastApiPath}`, {
    method: options?.method ?? "GET",
    headers: headersObj,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store"
  });
  const payload = await response.json().catch(() => null);
  return NextResponse.json(payload, { status: response.status });
}
