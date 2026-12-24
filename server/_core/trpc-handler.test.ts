import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { setCookie } from "hono/cookie";
import { trpcRequestGuards } from "./trpc-guards";
import { keepStagedHeaders } from "./trpc-handler";

// The two ways an adapter can answer. Apps scaffolded before the bump still
// run 0.3.x, and platform upgrades carry this file to them too, so each cookie
// must be sent exactly once on both.
describe("keepStagedHeaders", () => {
  const replies = {
    // @hono/trpc-server 0.4.2: a Response the handler built itself.
    "a Response of its own (adapter 0.4.2)": () => new Response("{}", { headers: { "content-type": "application/json" } }),
    // @hono/trpc-server 0.3.x: c.body, which already reads the staged headers.
    "c.body (adapter 0.3.x)": (c: { body: (data: string, init: ResponseInit) => Response }) =>
      c.body("{}", { headers: { "content-type": "application/json" } }),
  };

  for (const [name, reply] of Object.entries(replies)) {
    it(`sends each staged cookie once when the handler returns ${name}`, async () => {
      const mounted = new Hono();
      mounted.use("/x", trpcRequestGuards);
      mounted.use(
        "/x",
        keepStagedHeaders(async (c) => {
          setCookie(c, "a", "1");
          setCookie(c, "b", "2");
          return reply(c);
        }),
      );

      const res = await mounted.request("/x", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });

      expect(res.headers.getSetCookie()).toEqual(["a=1; Path=/", "b=2; Path=/"]);
      expect(res.headers.get("content-type")).toBe("application/json");
      expect(res.headers.get("cache-control")).toBe("no-store");
    });
  }
});
