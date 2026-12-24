/**
 * Supabase Auth adapter. Server-only: the service-role key never leaves this module.
 * Student-facing login remains username + password; usernames map to the same
 * synthetic email format used by the previous application.
 */
import { env } from "../_core/env";
import { outboundFetch } from "../_core/fetch";
import { deleteRows, selectRows, supabaseRequest, upsertRows } from "./supabase";
import type { UserRole } from "../../shared/constants";
import type { SessionUser } from "../../shared/types";

type AuthUser = {
  id: string;
  email?: string;
  user_metadata?: { name?: string };
};

export type AuthToken = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: AuthUser;
};

type AppUserRow = { id: string; email: string | null; role: UserRole };

function config() {
  const baseUrl = env.config("SUPABASE_URL").replace(/\/+$/, "");
  return {
    baseUrl,
    key: env.secret("SUPABASE_SERVICE_ROLE_KEY"),
  };
}

async function authRequest<T>(
  path: string,
  options: { method?: "GET" | "POST" | "DELETE"; token?: string; body?: unknown } = {},
): Promise<T> {
  const { baseUrl, key } = config();
  const response = await outboundFetch(`${baseUrl}/auth/v1/${path}`, {
    method: options.method ?? "GET",
    headers: {
      apikey: key,
      Authorization: `Bearer ${options.token ?? key}`,
      "Content-Type": "application/json",
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    timeoutMs: 15_000,
  });
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 400);
    const error = new Error(detail || `Supabase Auth failed (${response.status})`);
    Object.assign(error, { status: response.status });
    throw error;
  }
  return (await response.json()) as T;
}

export function usernameToAuthEmail(username: string): string {
  return `${username.trim().toLowerCase()}@hocsinh.local`;
}

export async function createStudentAccount(input: {
  username: string;
  password: string;
  displayName: string;
}): Promise<SessionUser> {
  const email = usernameToAuthEmail(input.username);
  const created = await authRequest<{ id: string; email?: string }>("admin/users", {
    method: "POST",
    body: {
      email,
      password: input.password,
      email_confirm: true,
      user_metadata: { name: input.displayName, username: input.username },
    },
  });

  try {
    await upsertRows<AppUserRow>("app_users", {
      id: created.id,
      email,
      role: "user",
    }, "id");
    // The SQL RPC creates the profile and allocates the public ID in one
    // transaction, avoiding a race between collision checks and insertion.
    await supabaseRequest("create_student_profile", {
      method: "POST",
      isRpc: true,
      body: {
        p_user_id: created.id,
        p_username: input.username,
        p_display_name: input.displayName,
      },
    });
  } catch (error) {
    // app_users is intentionally independent from auth.users, so clean up both
    // records explicitly if profile creation fails.
    try {
      await deleteRows("app_users", { id: `eq.${created.id}` });
    } catch {
      // Preserve the original database error; cleanup is best-effort.
    }
    try {
      await authRequest(`admin/users/${created.id}`, { method: "DELETE" });
    } catch {
      // Preserve the original database error; cleanup is best-effort.
    }
    throw error;
  }

  return {
    id: created.id,
    email,
    name: input.displayName,
    role: "user",
  };
}

export async function signInWithPassword(usernameOrEmail: string, password: string): Promise<AuthToken> {
  const raw = usernameOrEmail.trim().toLowerCase();
  const email = raw.includes("@") ? raw : usernameToAuthEmail(raw);
  return authRequest<AuthToken>("token?grant_type=password", {
    method: "POST",
    body: { email, password },
  });
}

export async function getAuthUser(accessToken: string): Promise<AuthUser | null> {
  try {
    return await authRequest<AuthUser>("user", { token: accessToken });
  } catch {
    return null;
  }
}

export async function refreshAuthSession(refreshToken: string): Promise<AuthToken> {
  return authRequest<AuthToken>("token?grant_type=refresh_token", {
    method: "POST",
    body: { refresh_token: refreshToken },
  });
}

export async function signOutAuthSession(accessToken: string): Promise<void> {
  try {
    await authRequest("logout", { method: "POST", token: accessToken });
  } catch {
    // Local cookie clearing must still succeed when the remote session expired.
  }
}

export async function getApplicationUser(authUser: AuthUser): Promise<SessionUser | null> {
  const rows = await selectRows<AppUserRow>("app_users", {
    select: "id,email,role",
    id: `eq.${authUser.id}`,
    limit: 1,
  });
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    email: row.email ?? authUser.email ?? "",
    name: authUser.user_metadata?.name ?? null,
    role: row.role,
  };
}

async function generatePublicId(): Promise<string> {
  // Public IDs are short, non-secret discovery codes. Retry collisions at DB level.
  for (let attempt = 0; attempt < 8; attempt++) {
    const value = String(Math.floor(10_000 + Math.random() * 90_000));
    const existing = await selectRows<{ id: string }>("profiles", {
      select: "id",
      public_id: `eq.${value}`,
      limit: 1,
    });
    if (existing.length === 0) return value;
  }
  throw new Error("Không thể tạo mã học sinh, vui lòng thử lại.");
}
