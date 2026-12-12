import createFetchClient from "openapi-fetch";
import type { paths } from "./generated";

export type { components, operations, paths } from "./generated";

export interface ApiClientOptions {
  baseUrl?: string;
  correlationId?: string;
  accessToken?: string;
}

export function createApiClient(options?: ApiClientOptions) {
  const baseUrl =
    options?.baseUrl?.trim() ||
    process.env.NEXT_PUBLIC_API_BASE_URL?.trim() ||
    process.env.API_BASE_URL?.trim() ||
    "http://localhost:8000";

  const headers: Record<string, string> = {};
  if (options?.correlationId) {
    headers["X-Correlation-ID"] = options.correlationId;
  }
  if (options?.accessToken) {
    headers.Authorization = `Bearer ${options.accessToken}`;
  }

  return createFetchClient<paths>({
    baseUrl,
    headers
  });
}
