// Bundle the Vercel API entry and all first-party TypeScript modules into one
// Node ESM file. Vercel's raw TypeScript function transpilation preserved
// extensionless relative imports, which Node ESM cannot resolve at runtime.
import * as esbuild from "esbuild";

await esbuild.build({
  entryPoints: ["server/vercel-entry.ts"],
  bundle: true,
  platform: "node",
  packages: "external",
  format: "esm",
  target: "node22",
  outfile: "api/index.mjs",
  logLevel: "info",
});
