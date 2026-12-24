import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  selected: vi.fn(),
  inserted: vi.fn(),
  updated: vi.fn(),
  deleted: vi.fn(),
  counted: vi.fn(),
}));

vi.mock("./env", () => ({
  env: {
    jwtSecret: "test-jwt-secret",
    config: (name: string) => ({
      R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
      R2_ACCESS_KEY_ID: "test-access-key",
      R2_BUCKET_NAME: "test-bucket",
    })[name] ?? "test-config",
    secret: () => "test-secret-key",
  },
}));

vi.mock("../services/supabase", () => ({
  selectRows: db.selected,
  insertRows: db.inserted,
  updateRows: db.updated,
  deleteRows: db.deleted,
  countRows: db.counted,
}));

import {
  StorageError,
  canonicalKey,
  buildCanonicalRequest,
  storageCommit,
  storageGet,
  storageListByOwner,
  storageListAll,
  storageDeleteOwned,
  storageDeleteAny,
  storageDeleteAnonymous,
  storagePutUrl,
  storageCountByOwner,
  storageCountAll,
  storageUploadToken,
  verifyStorageUploadToken,
  serveAppStorage,
} from "./storage";

const ROW = {
  id: "f1",
  key: "docs/report.pdf",
  owner_id: "u1",
  name: "report.pdf",
  size: 2048,
  content_type: "application/pdf",
  purpose: "user_upload",
  created_at: "2026-12-24T00:00:00.000Z",
};

function headResponse(status = 200, headers: Record<string, string> = {}) {
  return new Response(null, { status, headers: { "content-length": "2048", "content-type": "application/pdf", ...headers } });
}

beforeEach(() => {
  db.rows = [];
  db.selected.mockReset().mockImplementation(async () => db.rows);
  db.inserted.mockReset().mockImplementation(async (_table: string, values: Record<string, unknown>) => [{ ...ROW, ...values }]);
  db.updated.mockReset().mockImplementation(async (_table: string, _query: unknown, patch: Record<string, unknown>) => [{ ...ROW, ...patch }]);
  db.deleted.mockReset().mockImplementation(async () => db.rows);
  db.counted.mockReset().mockResolvedValue(0);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(headResponse()));
});

describe("SigV4 canonical request", () => {
  it("separates canonical headers from signed headers with a blank line", () => {
    expect(buildCanonicalRequest("PUT", "/test-bucket/image.png", "X-Amz-Algorithm=AWS4-HMAC-SHA256", "0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com")).toBe([
      "PUT",
      "/test-bucket/image.png",
      "X-Amz-Algorithm=AWS4-HMAC-SHA256",
      "host:0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com",
      "",
      "host",
      "UNSIGNED-PAYLOAD",
    ].join("\\n"));
  });
});

describe("canonical storage keys", () => {
  it("accepts canonical nested keys and strips leading slashes", () => {
    expect(canonicalKey("///docs/report.pdf")).toBe("docs/report.pdf");
  });

  it.each(["", "///", "./report.pdf", "a//b", "a/../b", "a%2Fb", "a\\b", "a\u0000b"])(
    "rejects unsafe key %s",
    (key) => expect(() => canonicalKey(key)).toThrowError(StorageError),
  );
});

describe("storageCommit", () => {
  it("checks the R2 object before inserting its Supabase metadata", async () => {
    const result = await storageCommit("docs/report.pdf", { ownerId: "u1" });
    expect(fetch).toHaveBeenCalledOnce();
    expect(db.inserted).toHaveBeenCalledWith("files", expect.objectContaining({
      key: "docs/report.pdf", owner_id: "u1", size: 2048, content_type: "application/pdf",
    }));
    expect(result.ownerId).toBe("u1");
  });

  it("rejects missing R2 objects without inserting metadata", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(storageCommit("missing.pdf")).rejects.toMatchObject({ code: "not_found" });
    expect(db.inserted).not.toHaveBeenCalled();
  });

  it("rejects attempts to re-commit another owner's key", async () => {
    db.rows = [ROW];
    await expect(storageCommit("docs/report.pdf", { ownerId: "u2" })).rejects.toMatchObject({ code: "forbidden" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("updates metadata only when the existing owner matches", async () => {
    db.rows = [ROW];
    const result = await storageCommit("docs/report.pdf", { ownerId: "u1", name: "new.pdf", purpose: "avatar" });
    expect(db.updated).toHaveBeenCalledWith("files", expect.objectContaining({ key: "eq.docs/report.pdf", owner_id: "eq.u1" }), expect.objectContaining({ name: "new.pdf", purpose: "avatar" }));
    expect(result.name).toBe("new.pdf");
  });
});

describe("storage metadata access", () => {
  it("maps a Supabase row and returns null when absent", async () => {
    db.rows = [ROW];
    expect(await storageGet("docs/report.pdf")).toMatchObject({ id: "f1", ownerId: "u1", size: 2048 });
    db.rows = [];
    expect(await storageGet("missing.pdf")).toBeNull();
  });

  it("lists files with bounded pagination", async () => {
    db.rows = [ROW];
    expect(await storageListByOwner("u1", { limit: 9999 })).toHaveLength(1);
    expect(db.selected).toHaveBeenCalledWith("files", expect.objectContaining({ owner_id: "eq.u1", limit: 200 }));
    await storageListAll({ limit: -1, offset: -5 });
    expect(db.selected).toHaveBeenLastCalledWith("files", expect.objectContaining({ limit: 1, offset: 0 }));
  });

  it("uses exact count queries", async () => {
    db.counted.mockResolvedValueOnce(3).mockResolvedValueOnce(42);
    expect(await storageCountByOwner("u1")).toBe(3);
    expect(await storageCountAll()).toBe(42);
  });
});

describe("storage deletion ownership", () => {
  it("deletes an owned row then its R2 object", async () => {
    db.rows = [ROW];
    expect(await storageDeleteOwned("u1", "docs/report.pdf")).toBe(true);
    expect(db.deleted).toHaveBeenCalledWith("files", { key: "eq.docs/report.pdf", owner_id: "eq.u1" });
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("does not delete R2 when no matching owner row exists", async () => {
    db.rows = [];
    expect(await storageDeleteOwned("u1", "docs/report.pdf")).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("supports explicit admin and anonymous deletion filters", async () => {
    db.rows = [ROW];
    await storageDeleteAny("docs/report.pdf");
    expect(db.deleted).toHaveBeenCalledWith("files", { key: "eq.docs/report.pdf" });
    db.rows = [ROW];
    await storageDeleteAnonymous("docs/report.pdf");
    expect(db.deleted).toHaveBeenLastCalledWith("files", { key: "eq.docs/report.pdf", owner_id: "is.null" });
  });
});

describe("R2 presigned URLs", () => {
  it("signs a PUT URL for a canonical key", async () => {
    db.rows = [];
    const result = await storagePutUrl("docs/report.pdf", "application/pdf", { ownerId: "u1" });
    expect(result.publicPath).toBe("/app-storage/docs/report.pdf");
    expect(result.uploadUrl).toContain("https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com/test-bucket/docs/report.pdf?");
    expect(result.uploadUrl).toContain("X-Amz-Signature=");
  });

  it("refuses to sign over a key owned by another user", async () => {
    db.rows = [ROW];
    await expect(storagePutUrl("docs/report.pdf", "application/pdf", { ownerId: "u2" })).rejects.toMatchObject({ code: "forbidden" });
  });

  it("redirects downloads to a signed GET URL only for committed metadata", async () => {
    db.rows = [ROW];
    const state: { redirect?: [string, number]; header?: [string, string] } = {};
    const context = {
      req: { path: "/app-storage/docs/report.pdf" },
      header: (name: string, value: string) => { state.header = [name, value]; },
      redirect: (url: string, status: number) => { state.redirect = [url, status]; return new Response(null, { status }); },
      text: (body: string, status: number) => new Response(body, { status }),
    } as never;
    await serveAppStorage(context);
    expect(state.redirect?.[0]).toContain("X-Amz-Signature=");
    expect(state.redirect?.[1]).toBe(307);
    expect(state.header).toEqual(["Cache-Control", "private, no-store"]);
  });
});

describe("upload tokens", () => {
  it("verifies a token only for the same key", () => {
    const token = storageUploadToken("docs/report.pdf");
    expect(verifyStorageUploadToken("docs/report.pdf", token)).toBe(true);
    expect(verifyStorageUploadToken("docs/other.pdf", token)).toBe(false);
    expect(verifyStorageUploadToken("docs/report.pdf", "invalid")).toBe(false);
  });
});
