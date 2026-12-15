import { afterEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { DrizzleQueryError } from "drizzle-orm/errors";

import superjson, { type SuperJSONResult } from "superjson";

import { router, publicProcedure } from "./trpc";

// The exact error a duplicate signup produced before this was handled: Drizzle's
// wrapper, whose message is the INSERT plus every bound value — email, bcrypt
// hash, name.
function drizzleFailure() {
  return new DrizzleQueryError(
    'insert into "users" ("id", "email", "password_hash", "name") values (default, $1, $2, $3) returning "id"',
    ["taken@example.test", "$2b$10$lz3khdQ4ZWLRwguG/EufKu", "Test User"],
    Object.assign(new Error('duplicate key value violates unique constraint "users_email_unique"'), {
      code: "23505",
    }),
  );
}

const testRouter = router({
  unhandled: publicProcedure.query(() => {
    throw drizzleFailure();
  }),
  invalid: publicProcedure.input((v) => {
    if (typeof v !== "number") throw new Error("expected a number");
    return v;
  }).query(({ input }) => input),
  handled: publicProcedure.query(() => {
    throw new TRPCError({ code: "CONFLICT", message: "That email is already registered." });
  }),
});

async function call(path: string): Promise<{ status: number; body: string }> {
  const res = await fetchRequestHandler({
    endpoint: "/trpc",
    req: new Request(`http://app.test/trpc/${path}`),
    router: testRouter,
    createContext: () => ({ c: {}, db: {}, user: null }) as never,
  });
  return { status: res.status, body: await res.text() };
}

afterEach(() => {
  vi.restoreAllMocks();
});

// A router that forgets to translate a DB failure is a WHEN, not an IF — each
// app's routers.ts is written per-app. tRPC's default formatter puts
// `error.message` on the wire verbatim, so that oversight used to hand the
// browser the SQL statement and its params (2026-08-26, auth.signup on a
// published app). The floor is set here, once, for every procedure.
describe("errorFormatter", () => {
  it("never puts the failed query or its bound params on the wire", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    const { status, body } = await call("unhandled");

    expect(status).toBe(500);
    expect(body).not.toMatch(/Failed query|insert into|params:|password_hash|\$2b\$|taken@example\.test/);
    expect(logged).toHaveBeenCalled(); // the detail survives — server-side only
  });

  // 2026-12 audit: the server-side log used to get the whole DrizzleQueryError,
  // params (email, bcrypt hash) included.
  it("logs the SQL and SQLSTATE but none of the bound values", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});

    await call("unhandled");

    // Spreading the Error is the point: it copies own fields (query, params, cause).
    // oxlint-disable-next-line typescript/no-misused-spread
    const text = JSON.stringify(logged.mock.calls, (_k, v) => (v instanceof Error ? { ...v, message: v.message, stack: v.stack } : v));
    expect(text).toMatch(/insert into/); // still useful to whoever reads the log
    expect(text).toMatch(/23505/);
    expect(text).not.toMatch(/\$2b\$|taken@example\.test/);
  });

  it("answers a 500 with something a person can read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    const { body } = await call("unhandled");

    expect(JSON.parse(body).error.json.message).toBe("Something went wrong. Please try again.");
  });

  it("leaves a deliberate TRPCError's message alone — that one is written for the user", async () => {
    const { status, body } = await call("handled");

    expect(status).toBe(409);
    expect(JSON.parse(body).error.json.message).toBe("That email is already registered.");
  });
});

// superjson input meta is a list of instructions superjson executes on the JSON
// (see trpc.ts). Each test below fails if the one rule it names is removed.
describe("superjson input guard", () => {
  const echoRouter = router({
    echo: publicProcedure.input((v) => v).mutation(({ input }) => input),
  });

  async function post(body: unknown) {
    const res = await fetchRequestHandler({
      endpoint: "/trpc",
      req: new Request("http://app.test/trpc/echo", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      router: echoRouter,
      createContext: () => ({ c: {}, db: {}, user: null }) as never,
    });
    return { status: res.status, body: await res.text() };
  }
  /** The echoed input, decoded the way the client decodes it. */
  const echoed = (body: string): unknown =>
    superjson.deserialize((JSON.parse(body) as { result: { data: SuperJSONResult } }).result.data);

  // 2026-12 audit: paths into a Set/Map resolve by walking its iterator, O(n²).
  it("refuses a Set or Map annotation, even a small one", async () => {
    const set = await post({ json: { s: [1, 2] }, meta: { v: 1, values: { s: ["set"] } } });
    expect(set.status).toBe(400);
    expect(set.body).toContain("Set and Map inputs are not accepted");
    const map = await post({ json: { m: [["k", 1]] }, meta: { v: 1, values: { m: ["map"] } } });
    expect(map.status).toBe(400);
    expect(map.body).toContain("Set and Map inputs are not accepted");
  });

  it("caps an annotation tree at 2000 nodes", async () => {
    const dates = (n: number) => ({
      json: { d: Array.from({ length: n }, () => "2026-12-01T00:00:00.000Z") },
      meta: { v: 1, values: Object.fromEntries(Array.from({ length: n }, (_, i) => [`d.${i}`, ["Date"]])) },
    });
    expect((await post(dates(900))).status).toBe(200);
    const over = await post(dates(1500));
    expect(over.status).toBe(400);
    expect(over.body).toContain("too many annotations");
  });

  // 2026-12 review: superjson WRITES the path it is given, so `tags.10000000` on
  // `tags: []` made a 10,000,001-slot array (2 GB for a 69-byte request).
  it("refuses an annotation path that is not in the input instead of creating it", async () => {
    for (const [json, path] of [
      [{ tags: [] }, "tags.10000000"],
      [{ tags: ["a"] }, "tags.1"],
      [{ tags: ["a"] }, "tags.1e7"],
      [{ tags: ["a"] }, "tags.00"],
      [{ a: {} }, "a.b"],
      [{ a: "x" }, "a.length"],
      [{}, "constructor"],
    ] as const) {
      const started = performance.now();
      const res = await post({ json, meta: { v: 1, values: { [path]: ["undefined"] } } });
      expect(res.status, path).toBe(400);
      expect(res.body, path).toContain("annotation path is not in the input");
      expect(performance.now() - started, path).toBeLessThan(100);
    }
  });

  // 2026-12 review: referentialEqualities writes paths too (same sparse array),
  // and chains of it build a graph with 2^N leaves (1.3 KB → 50 MB echoed).
  it("ignores referentialEqualities: no sparse arrays, no exponential graphs", async () => {
    const sparse = await post({ json: { tags: [], t: {} }, meta: { v: 1, referentialEqualities: { t: ["tags.10000000"] } } });
    expect(sparse.status).toBe(200);
    expect(echoed(sparse.body)).toEqual({ tags: [], t: {} });

    const data: Record<string, unknown> = { d0: "x" };
    const refs: Record<string, string[]> = {};
    for (let i = 1; i <= 30; i++) {
      data[`d${i}`] = [null, null];
      refs[`data.d${i - 1}`] = [`data.d${i}.0`, `data.d${i}.1`];
    }
    const started = performance.now();
    const dag = await post({ json: { data }, meta: { v: 1, referentialEqualities: refs } });
    expect(dag.status).toBe(200);
    expect(dag.body.length).toBeLessThan(2000);
    expect(performance.now() - started).toBeLessThan(100);
  });

  it("round-trips everything the real superjson client sends", async () => {
    const shared = { at: new Date("2026-12-01T00:00:00.000Z"), gone: undefined };
    const input = {
      at: new Date("2026-12-01T00:00:00.000Z"),
      n: 1n,
      list: [undefined, new Date(0), "x"],
      "dotted.key": { "back\\slash": 2n },
      a: shared,
      b: shared, // a shared object: the client also sends referentialEqualities
    };
    const sent = superjson.serialize(input);
    expect(sent.meta?.referentialEqualities).toBeDefined();
    const res = await post(sent);
    expect(res.status).toBe(200);
    expect(echoed(res.body)).toEqual(input);
  });

  it("reads paths the way superjson does when meta has no version (legacy)", async () => {
    const res = await post({
      json: { at: "2026-12-01T00:00:00.000Z", n: "1" },
      meta: { values: { at: ["Date"], n: ["bigint"] } },
    });
    expect(res.status).toBe(200);
    expect(res.body).toContain("2026-12-01T00:00:00.000Z");
    // Legacy keeps a lone backslash as a character; v1 calls it a bad escape.
    const key = { json: { "a\\b": "2026-12-01T00:00:00.000Z" } };
    expect((await post({ ...key, meta: { values: { "a\\b": ["Date"] } } })).status).toBe(200);
    expect((await post({ ...key, meta: { v: 1, values: { "a\\b": ["Date"] } } })).status).toBe(400);
  });

  it("does not mistake a key named 'set' for a Set annotation", async () => {
    const res = await post({ json: { set: "2026-12-01T00:00:00.000Z" }, meta: { v: 1, values: { set: ["Date"] } } });
    expect(res.status).toBe(200);
  });
});

// 2026-12 re-audit: outside production tRPC adds data.stack (absolute server
// paths) to every error, and dev previews are public through share links.
describe("error responses never carry a stack", () => {
  it("strips data.stack from a BAD_REQUEST too, not only from a 500", async () => {
    const { status, body } = await call(`invalid?input=${encodeURIComponent(JSON.stringify({ json: "x" }))}`);
    expect(status).toBe(400);
    expect(JSON.parse(body).error.json.data).not.toHaveProperty("stack");
    expect(body).not.toMatch(/node_modules|\/work\/|at .*\.ts:/);
  });
});
