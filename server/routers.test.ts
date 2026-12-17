import { describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import { makeCaller } from "./_core/test-caller";

// Mock every _core module routers.ts touches (rationale lives on
// server/_core/test-caller.ts next to makeCaller). ./db is mocked too because
// its real shape is app-specific; the router's OWN logic (zod + error mapping)
// is what these tests exercise, with ./_core/trpc left real.
vi.mock("./_core/auth", () => {
  class AuthError extends Error {}
  return {
    authProvider: () => ({ login: vi.fn(), logout: vi.fn(), getSession: vi.fn() }),
    registerLocalUser: vi.fn(),
    AuthError,
    EmailTakenError: class EmailTakenError extends AuthError {},
  };
});

vi.mock("./_core/storage", () => ({
  storageCommit: vi.fn(),
  storageDeleteAnonymous: vi.fn(),
  storageDeleteOwned: vi.fn(),
  storageListByOwner: vi.fn(),
  storagePutUrl: vi.fn(),
  storageUploadToken: vi.fn(() => "token-1"),
  verifyStorageUploadToken: vi.fn(() => true),
  StorageError: class StorageError extends Error {
    code: string;
    constructor(message: string, code: string) {
      super(message);
      this.code = code;
    }
  },
}));

vi.mock("./db", () => ({
  getProfile: vi.fn(),
  createProfile: vi.fn(),
  getProfileByUsername: vi.fn(),
  getProfileByPublicId: vi.fn(),
  updateProfile: vi.fn(),
  listContacts: vi.fn(),
  addContact: vi.fn(),
  removeContact: vi.fn(),
  openDirectConversation: vi.fn(),
  createGroupConversation: vi.fn(),
  isMember: vi.fn(),
  addMembers: vi.fn(),
  setConversationTheme: vi.fn(),
  renameGroup: vi.fn(),
  listConversations: vi.fn(),
  getConversation: vi.fn(),
  listMessages: vi.fn(),
  sendMessage: vi.fn(),
  deleteMessage: vi.fn(),
  markRead: vi.fn(),
  countUnread: vi.fn(),
  searchProfiles: vi.fn(),
  listAllProfiles: vi.fn(),
  needsOnboarding: vi.fn(),
  createSlideSession: vi.fn(),
  getSlideSession: vi.fn(),
  getSlideSessionByCode: vi.fn(),
  listSlideImages: vi.fn(),
  addSlideImage: vi.fn(),
  getSlideImage: vi.fn(),
  deleteSlideImage: vi.fn(),
  touchSlideSession: vi.fn(),
  deleteSlideSession: vi.fn(),
  listStaleSlideSessions: vi.fn(),
  SessionCodeExhaustedError: class SessionCodeExhaustedError extends Error {},
  UsernameTakenError: class UsernameTakenError extends Error {},
  PublicIdExhaustedError: class PublicIdExhaustedError extends Error {},
}));

const { sanitizeBasename } = await import("./routers");
const { storageDeleteOwned, StorageError } = await import("./_core/storage");
const { registerLocalUser, EmailTakenError } = await import("./_core/auth");
const db = await import("./db");

const anon = { c: {} as never, db: {} as never, user: null };
const user = (id = "user-1") => ({ c: {} as never, db: {} as never, user: { id } as never });

// ── sanitizeBasename (regression suite kept from the template) ───────────────
describe("sanitizeBasename", () => {
  it("passes a normal filename through unchanged", () => {
    expect(sanitizeBasename("report.pdf")).toBe("report.pdf");
  });

  it("takes only the last path segment, dropping any directory traversal", () => {
    expect(sanitizeBasename("/../report.pdf")).toBe("report.pdf");
    expect(sanitizeBasename("a/b/../evil.png")).toBe("evil.png");
    expect(sanitizeBasename("../../etc/passwd")).toBe("passwd");
  });

  it("strips characters outside [A-Za-z0-9._-]", () => {
    expect(sanitizeBasename("my file (final)!.png")).toBe("myfilefinal.png");
  });

  it("collapses leading dots so a bare '.' or '..' basename can't survive", () => {
    expect(sanitizeBasename("..")).toBe("upload");
    expect(sanitizeBasename("...hidden")).toBe("upload.hidden");
  });

  it("keeps the extension when the stem is entirely non-ASCII", () => {
    expect(sanitizeBasename("风景.png")).toBe("upload.png");
  });

  it("falls back to a constant when nothing survives sanitization", () => {
    expect(sanitizeBasename("???")).toBe("upload");
    expect(sanitizeBasename("")).toBe("upload");
  });
});

// ── files.remove ─────────────────────────────────────────────────────────────
describe("files.remove", () => {
  it("maps a malformed key (StorageError forbidden) to TRPCError BAD_REQUEST", async () => {
    vi.mocked(storageDeleteOwned).mockRejectedValueOnce(
      new StorageError("unsafe storage key: ../evil.pdf", "forbidden"),
    );
    const caller = makeCaller(user());
    const err = await caller.files.remove({ key: "../evil.pdf" }).catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("BAD_REQUEST");
  });
});

// ── auth.signup ──────────────────────────────────────────────────────────────
describe("auth.signup", () => {
  it("rejects a login name that is already taken with CONFLICT, before touching auth", async () => {
    vi.mocked(db.getProfileByUsername).mockResolvedValueOnce({ userId: "x" } as never);
    const caller = makeCaller(anon);
    const err = await caller.auth
      .signup({ email: "banteo", password: "hunter2hunter2", name: "Bạn Tèo" })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("CONFLICT");
    expect(registerLocalUser).not.toHaveBeenCalled();
  });

  it("rejects an invalid login name with BAD_REQUEST", async () => {
    const caller = makeCaller(anon);
    const err = await caller.auth
      .signup({ email: "x!", password: "hunter2hunter2" })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("BAD_REQUEST");
  });

  it("maps an EmailTakenError from registerLocalUser to CONFLICT", async () => {
    vi.mocked(db.getProfileByUsername).mockResolvedValueOnce(null);
    vi.mocked(registerLocalUser).mockRejectedValueOnce(
      new EmailTakenError("That email is already registered."),
    );
    const caller = makeCaller(anon);
    const err = await caller.auth
      .signup({ email: "banteo", password: "hunter2hunter2", name: "Bạn Tèo" })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("CONFLICT");
  });

  it("returns the user on a successful signup", async () => {
    vi.mocked(db.getProfileByUsername).mockResolvedValueOnce(null);
    vi.mocked(registerLocalUser).mockResolvedValueOnce({ id: "u1" } as never);
    vi.mocked(db.createProfile).mockResolvedValueOnce({ userId: "u1" } as never);
    const caller = makeCaller(anon);
    const result = await caller.auth.signup({ email: "banteo", password: "hunter2hunter2", name: "Bạn Tèo" });
    expect(result.id).toBe("u1");
  });
});

// ── profile.byPublicId ───────────────────────────────────────────────────────
describe("profile.byPublicId", () => {
  it("maps a missing 5-digit code to NOT_FOUND", async () => {
    vi.mocked(db.getProfileByPublicId).mockResolvedValueOnce(null);
    const caller = makeCaller(user());
    const err = await caller.profile.byPublicId({ publicId: "00001" }).catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("NOT_FOUND");
  });

  it("rejects your own code with BAD_REQUEST", async () => {
    vi.mocked(db.getProfileByPublicId).mockResolvedValueOnce({ userId: "user-1" } as never);
    const caller = makeCaller(user());
    const err = await caller.profile.byPublicId({ publicId: "00001" }).catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("BAD_REQUEST");
  });

  it("rejects a malformed code with BAD_REQUEST", async () => {
    const caller = makeCaller(user());
    const err = await caller.profile.byPublicId({ publicId: "abc" }).catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("BAD_REQUEST");
  });
});

// ── chat.deleteMessage ───────────────────────────────────────────────────────
describe("chat.deleteMessage", () => {
  it("deletes a message the student sent", async () => {
    vi.mocked(db.deleteMessage).mockResolvedValueOnce(true);
    const caller = makeCaller(user());
    const res = await caller.chat.deleteMessage({ id: "11111111-1111-4111-8111-111111111111" });
    expect(res.ok).toBe(true);
    expect(db.deleteMessage).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111", "user-1");
  });

  it("refuses to delete someone else's message with FORBIDDEN", async () => {
    vi.mocked(db.deleteMessage).mockResolvedValueOnce(false);
    const caller = makeCaller(user());
    const err = await caller.chat
      .deleteMessage({ id: "11111111-1111-4111-8111-111111111111" })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("FORBIDDEN");
  });
});

// ── chat.addMembers ──────────────────────────────────────────────────────────
describe("chat.addMembers", () => {
  const gid = "11111111-1111-4111-8111-111111111111";
  it("adds a student by 5-digit ID even when they are not a friend", async () => {
    vi.mocked(db.getConversation).mockResolvedValueOnce({ id: gid, kind: "group" } as never);
    vi.mocked(db.getProfileByPublicId).mockResolvedValueOnce({ userId: "u-9" } as never);
    const caller = makeCaller(user());
    const res = await caller.chat.addMembers({ id: gid, userIds: [], publicIds: ["12345"] });
    expect(res.ok).toBe(true);
    expect(db.addMembers).toHaveBeenCalledWith(gid, ["u-9"]);
  });

  it("maps an unknown ID to NOT_FOUND", async () => {
    vi.mocked(db.getConversation).mockResolvedValueOnce({ id: gid, kind: "group" } as never);
    vi.mocked(db.getProfileByPublicId).mockResolvedValueOnce(null);
    const caller = makeCaller(user());
    const err = await caller.chat.addMembers({ id: gid, userIds: [], publicIds: ["12345"] }).catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("NOT_FOUND");
  });
});

// ── chat.openDm ──────────────────────────────────────────────────────────────
describe("chat.openDm", () => {
  it("refuses to message yourself", async () => {
    const caller = makeCaller(user());
    const err = await caller.chat.openDm({ userId: "user-1" }).catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("BAD_REQUEST");
  });

  it("maps a missing peer to NOT_FOUND", async () => {
    vi.mocked(db.getProfile).mockResolvedValueOnce(null);
    const caller = makeCaller(user());
    const err = await caller.chat
      .openDm({ userId: "11111111-1111-4111-8111-111111111111" })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("NOT_FOUND");
  });
});
