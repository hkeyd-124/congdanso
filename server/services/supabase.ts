/**
 * Server-only Supabase REST client.
 *
 * Business data is accessed through PostgREST using the service-role key.
 * Callers MUST enforce user/ownership filters in every query; service_role
 * bypasses RLS by design. Never import this module from client code.
 */
import { env } from "../_core/env";
import { outboundFetch } from "../_core/fetch";

type QueryValue = string | number | boolean;

export class SupabaseRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "SupabaseRequestError";
  }
}

function credentials(): { baseUrl: string; key: string } {
  const baseUrl = env.config("SUPABASE_URL").replace(/\/+$/, "");
  const key = env.secret("SUPABASE_SERVICE_ROLE_KEY");
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(baseUrl)) {
    throw new Error("SUPABASE_URL is not a valid Supabase project URL.");
  }
  return { baseUrl, key };
}

function queryString(query: Record<string, QueryValue | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  return params.toString();
}

export async function supabaseRequest<T>(
  tableOrRpc: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    query?: Record<string, QueryValue | undefined>;
    body?: unknown;
    prefer?: string;
    isRpc?: boolean;
  } = {},
): Promise<T> {
  const { baseUrl, key } = credentials();
  const method = options.method ?? "GET";
  const path = options.isRpc ? `rpc/${tableOrRpc}` : tableOrRpc;
  const query = options.query ? queryString(options.query) : "";
  const url = `${baseUrl}/rest/v1/${path}${query ? `?${query}` : ""}`;

  let response: Response;
  try {
    response = await outboundFetch(url, {
      method,
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(options.prefer ? { Prefer: options.prefer } : {}),
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      timeoutMs: 15_000,
    });
  } catch {
    throw new SupabaseRequestError("Không thể kết nối tới Supabase.", 503);
  }

  if (!response.ok) {
    // Do not include the request URL, headers, or credentials in the error.
    const detail = (await response.text()).slice(0, 500);
    throw new SupabaseRequestError(
      `Supabase request failed (${response.status}): ${detail || response.statusText}`,
      response.status,
    );
  }

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export function selectRows<T>(
  table: string,
  query: Record<string, QueryValue | undefined>,
): Promise<T[]> {
  return supabaseRequest<T[]>(table, { query });
}

export function insertRows<T>(
  table: string,
  rows: unknown,
): Promise<T[]> {
  return supabaseRequest<T[]>(table, {
    method: "POST",
    query: { select: "*" },
    body: rows,
    prefer: "return=representation",
  });
}

export function upsertRows<T>(
  table: string,
  rows: unknown,
  onConflict: string,
): Promise<T[]> {
  return supabaseRequest<T[]>(table, {
    method: "POST",
    query: { on_conflict: onConflict, select: "*" },
    body: rows,
    prefer: "resolution=merge-duplicates,return=representation",
  });
}

export function updateRows<T>(
  table: string,
  query: Record<string, QueryValue | undefined>,
  patch: Record<string, unknown>,
): Promise<T[]> {
  return supabaseRequest<T[]>(table, {
    method: "PATCH",
    query: { ...query, select: "*" },
    body: patch,
    prefer: "return=representation",
  });
}

export function deleteRows<T>(
  table: string,
  query: Record<string, QueryValue | undefined>,
): Promise<T[]> {
  return supabaseRequest<T[]>(table, {
    method: "DELETE",
    query: { ...query, select: "*" },
    prefer: "return=representation",
  });
}

/** Exact PostgREST count without downloading every matching row. */
export async function countRows(
  table: string,
  query: Record<string, QueryValue | undefined>,
): Promise<number> {
  const { baseUrl, key } = credentials();
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined) params.set(name, String(value));
  }
  if (!params.has("select")) params.set("select", "id");
  const url = `${baseUrl}/rest/v1/${table}?${params.toString()}`;
  let response: Response;
  try {
    response = await outboundFetch(url, {
      method: "HEAD",
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Prefer: "count=exact",
      },
      timeoutMs: 15_000,
    });
  } catch {
    throw new SupabaseRequestError("Không thể kết nối tới Supabase.", 503);
  }
  if (!response.ok) {
    throw new SupabaseRequestError(`Supabase count failed (${response.status}).`, response.status);
  }
  const range = response.headers.get("content-range");
  const total = range?.split("/").at(-1);
  if (!total || total === "*") throw new SupabaseRequestError("Supabase không trả về exact count.", 502);
  return Number(total);
}
