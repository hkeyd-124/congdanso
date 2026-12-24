/**
 * Supabase-backed AuthProvider with HttpOnly cookie sessions.
 * Tokens are never exposed to the browser JavaScript runtime.
 */
import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { env } from "./env";
import {
  getApplicationUser,
  getAuthUser,
  refreshAuthSession,
  signInWithPassword,
  signOutAuthSession,
  type AuthToken,
} from "../services/supabase-auth";
import { sessionCookieName } from "../../shared/constants";
import type { SessionUser } from "../../shared/types";
import {
  requestIsSecure,
  sessionCookieClearOptions,
  sessionCookieOptions,
} from "./session-cookie";

export class AuthError extends Error {}
export class EmailTakenError extends AuthError {}

type CookieSession = { accessToken: string; refreshToken: string; expiresAt: number };
const COOKIE = `${sessionCookieName(env.appSlug)}_sb`;

function readSession(raw: string | undefined): CookieSession | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<CookieSession>;
    if (
      typeof value.accessToken !== "string" ||
      typeof value.refreshToken !== "string" ||
      typeof value.expiresAt !== "number"
    ) return null;
    return value as CookieSession;
  } catch {
    return null;
  }
}

function writeSession(c: Context, token: AuthToken): void {
  const value: CookieSession = {
    accessToken: token.access_token,
    refreshToken: token.refresh_token,
    expiresAt: Date.now() + token.expires_in * 1000,
  };
  setCookie(c, COOKIE, JSON.stringify(value), {
    ...sessionCookieOptions(env.isProd || requestIsSecure(c)),
    maxAge: Math.max(60, token.expires_in),
  });
}

function clearSession(c: Context): void {
  for (const options of sessionCookieClearOptions()) deleteCookie(c, COOKIE, options);
}

export const authProvider = {
  async getSession(c: Context): Promise<SessionUser | null> {
    const session = readSession(getCookie(c, COOKIE));
    if (!session) return null;

    let accessToken = session.accessToken;
    if (session.expiresAt <= Date.now() + 15_000) {
      try {
        const refreshed = await refreshAuthSession(session.refreshToken);
        writeSession(c, refreshed);
        accessToken = refreshed.access_token;
      } catch {
        clearSession(c);
        return null;
      }
    }

    const authUser = await getAuthUser(accessToken);
    if (!authUser) {
      clearSession(c);
      return null;
    }
    return getApplicationUser(authUser);
  },

  async login(c: Context, username: string, password: string): Promise<SessionUser> {
    try {
      const token = await signInWithPassword(username, password);
      const user = await getApplicationUser(token.user);
      if (!user) throw new AuthError("Invalid credentials");
      writeSession(c, token);
      return user;
    } catch (error) {
      if (error instanceof AuthError) throw error;
      throw new AuthError("Invalid username or password");
    }
  },

  async logout(c: Context): Promise<void> {
    const session = readSession(getCookie(c, COOKIE));
    if (session) await signOutAuthSession(session.accessToken);
    clearSession(c);
  },
};
