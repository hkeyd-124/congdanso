import type { Context as HonoContext } from "hono";
import { authProvider } from "./supabase-auth-provider";

// tRPC context deliberately no longer initializes or exposes the legacy Drizzle
// database. Business data modules are being migrated independently to Supabase.
export async function createContext(c: HonoContext) {
  const user = await authProvider.getSession(c);
  return { c, user };
}

export type AppContext = Awaited<ReturnType<typeof createContext>>;
