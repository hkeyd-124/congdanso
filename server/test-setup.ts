// Unit tests must not depend on deployment secrets being present in CI.
// This deterministic value is used only by the Vitest process; production
// startup continues to require a real JWT_SECRET through server/_core/env.ts.
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = "vitest-only-jwt-secret-0123456789abcdef";
}
