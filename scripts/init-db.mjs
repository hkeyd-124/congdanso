// Create the full schema (15 tables) on a fresh Postgres database.
//
//   DATABASE_URL='postgresql://user:pass@host:5432/db?sslmode=require' node scripts/init-db.mjs
//
// Reads db/schema.sql (generated from drizzle/migrations/0000..0003) and runs it
// in one transaction. Safe to re-run: every statement is IF NOT EXISTS, except
// the ALTER TABLE ... ADD CONSTRAINT lines, which are skipped when the
// constraint already exists.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const here = path.dirname(fileURLToPath(import.meta.url));
const sqlPath = path.join(here, "..", "db", "schema.sql");
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Missing DATABASE_URL");
  process.exit(1);
}

const sql = fs.readFileSync(sqlPath, "utf8");
const client = new pg.Client({
  connectionString: url,
  ssl: /sslmode=(require|verify)/.test(url) ? { rejectUnauthorized: false } : undefined,
});

await client.connect();
try {
  await client.query("BEGIN");
  // Split on semicolons at end of line; the file has no procedural blocks.
  const statements = sql
    .split(/;\s*\n/)
    .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
    .filter(Boolean);
  let applied = 0;
  for (const stmt of statements) {
    await client.query("SAVEPOINT s");
    try {
      await client.query(stmt);
      await client.query("RELEASE SAVEPOINT s");
      applied++;
    } catch (e) {
      await client.query("ROLLBACK TO SAVEPOINT s");
      // 42710 = duplicate_object (constraint already exists) — safe on re-run.
      if (e.code === "42710") continue;
      throw e;
    }
  }
  await client.query("COMMIT");
  const { rows } = await client.query(
    "select count(*)::int as n from information_schema.tables where table_schema='public'",
  );
  console.log(`Schema applied (${applied} statements). Tables in public: ${rows[0].n}`);
} catch (e) {
  await client.query("ROLLBACK");
  console.error("Failed:", e.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
