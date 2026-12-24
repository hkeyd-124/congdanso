// Vercel serverless entry point.
//
// The app's normal entry (server/_core/index.ts) starts a long-lived Node
// listener, which Vercel does not run. This file mounts the same Hono app
// (tRPC + storage proxy + job callbacks) as a Vercel function instead. The
// built SPA (dist/public) is served by Vercel's static CDN and SPA-rewritten
// to /index.html via vercel.json, so mountClient() is intentionally not used.
import "dotenv/config";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { trpcRequestGuards } from "../server/_core/trpc-guards";
import { trpcHandler } from "../server/_core/trpc-handler";
import { appRouter } from "../server/routers";
import { createContext } from "../server/_core/context";
import { serveAppStorage } from "../server/_core/storage";
import { handleJobCallback } from "../server/_core/jobs";
import { env } from "../server/_core/env";
import { TRPC_MAX_BATCH_SIZE } from "../shared/constants";

const app = new Hono();

app.get("/api/health", (c) => c.json({ ok: true }));

const TRPC_MAX_BODY_BYTES = 128 * 1024;
app.use("/trpc/*", trpcRequestGuards);
app.use(
  "/trpc/*",
  bodyLimit({
    maxSize: TRPC_MAX_BODY_BYTES,
    onError: (c) => c.json({ error: { message: "request body too large" } }, 413),
  }),
);
app.use(
  "/trpc/*",
  trpcHandler({
    router: appRouter,
    createContext: (_opts, c) => createContext(c),
    maxBatchSize: TRPC_MAX_BATCH_SIZE,
  }),
);

app.all("/app-storage/*", (c) => serveAppStorage(c));
app.post("/api/_jobs/:name", (c) => handleJobCallback(c, env.jobSigningSecret));

// Vercel Node.js runtime natively accepts a Hono app via its Web fetch handler.
// Do not wrap with hono/vercel: that adapter returns a Response-style handler,
// while this deployment is built as a Node.js Function.
export default app;
