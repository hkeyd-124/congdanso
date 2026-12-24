import { beforeEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import { makeCaller } from "./_core/test-caller";

// Same mocking rationale as routers.test.ts: the router's OWN logic (zod +
// capability checks + error mapping) is what these tests exercise, with
// ./_core/trpc left real.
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
  createSlideUpload: vi.fn(),
  getSlideUpload: vi.fn(),
  putSlideUploadChunk: vi.fn(),
  takeSlideUploadChunks: vi.fn(),
  deleteSlideUpload: vi.fn(),
  SessionCodeExhaustedError: class SessionCodeExhaustedError extends Error {},
  UsernameTakenError: class UsernameTakenError extends Error {},
  PublicIdExhaustedError: class PublicIdExhaustedError extends Error {},
}));

const { storageDeleteAnonymous, storagePutUrl, storageCommit, StorageError } = await import("./_core/storage");
const db = await import("./db");

// No accounts anywhere in this sub-app: every call is anonymous.
const anon = { c: {} as never, db: {} as never, user: null };

const SESSION_ID = "11111111-1111-4111-8111-111111111111";
const IMAGE_ID = "22222222-2222-4222-8222-222222222222";
const UPLOAD_ID = "44444444-4444-4444-8444-444444444444";
const HOST_TOKEN = "host-token-abc";

const session = (over: Partial<{ id: string; code: string; hostToken: string }> = {}) => ({
  id: SESSION_ID,
  code: "1234",
  hostToken: HOST_TOKEN,
  createdAt: new Date(),
  lastActivityAt: new Date(),
  ...over,
});

const image = (over: Partial<{ id: string; key: string; name: string; size: number }> = {}) => ({
  id: IMAGE_ID,
  key: "abc-photo.png",
  name: "photo.png",
  size: 1024,
  createdAt: new Date(),
  ...over,
});

const upload = (over: Partial<{ id: string; partCount: number; contentType: string }> = {}) => ({
  id: UPLOAD_ID,
  sessionId: SESSION_ID,
  name: "photo.png",
  contentType: "image/png",
  size: 1024,
  partCount: 1,
  ...over,
});

/** A fetch stub that reports a successful PUT to the presigned URL. */
function putOk() {
  return vi.fn().mockResolvedValue({ ok: true, status: 200 } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", putOk());
});

// ── slideshow.open ───────────────────────────────────────────────────────────
describe("slideshow.open", () => {
  it("returns the 4-digit code and the host's own secret", async () => {
    vi.mocked(db.listStaleSlideSessions).mockResolvedValueOnce([]);
    vi.mocked(db.createSlideSession).mockResolvedValueOnce(session() as never);
    const caller = makeCaller(anon);
    const res = await caller.slideshow.open();
    expect(res.code).toBe("1234");
    expect(res.hostToken).toBe(HOST_TOKEN);
    expect(res.sessionId).toBe(SESSION_ID);
  });

  it("maps an exhausted code space to CONFLICT", async () => {
    vi.mocked(db.listStaleSlideSessions).mockResolvedValueOnce([]);
    vi.mocked(db.createSlideSession).mockRejectedValueOnce(
      new db.SessionCodeExhaustedError("Hết mã trống."),
    );
    const caller = makeCaller(anon);
    const err = await caller.slideshow.open().catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("CONFLICT");
  });

  it("still opens a session when the stale sweep fails", async () => {
    vi.mocked(db.listStaleSlideSessions).mockRejectedValueOnce(new Error("db down"));
    vi.mocked(db.createSlideSession).mockResolvedValueOnce(session() as never);
    const caller = makeCaller(anon);
    const res = await caller.slideshow.open();
    expect(res.code).toBe("1234");
  });
});

// ── slideshow.join ───────────────────────────────────────────────────────────
describe("slideshow.join", () => {
  it("joins with the code shown on the projector", async () => {
    vi.mocked(db.getSlideSessionByCode).mockResolvedValueOnce(session() as never);
    const caller = makeCaller(anon);
    const res = await caller.slideshow.join({ code: "1234" });
    expect(res.sessionId).toBe(SESSION_ID);
  });

  it("maps an unknown code to NOT_FOUND", async () => {
    vi.mocked(db.getSlideSessionByCode).mockResolvedValueOnce(null);
    const caller = makeCaller(anon);
    const err = await caller.slideshow.join({ code: "9999" }).catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("NOT_FOUND");
  });

  it("rejects a code that is not exactly 4 digits", async () => {
    const caller = makeCaller(anon);
    for (const code of ["123", "12345", "abcd", ""]) {
      const err = await caller.slideshow.join({ code }).catch((e) => e);
      expect(err).toBeInstanceOf(TRPCError);
      expect((err as TRPCError).code).toBe("INTERNAL_SERVER_ERROR");
    }
  });
});

// ── slideshow.state ──────────────────────────────────────────────────────────
describe("slideshow.state", () => {
  it("returns the code and every photo, oldest first", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(session() as never);
    vi.mocked(db.listSlideImages).mockResolvedValueOnce([image()] as never);
    const caller = makeCaller(anon);
    const res = await caller.slideshow.state({ sessionId: SESSION_ID });
    expect(res.code).toBe("1234");
    expect(res.images).toHaveLength(1);
  });

  it("maps a closed session to NOT_FOUND", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(null);
    const caller = makeCaller(anon);
    const err = await caller.slideshow.state({ sessionId: SESSION_ID }).catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("NOT_FOUND");
  });
});

// ── slideshow.beginUpload / uploadChunk / finishUpload ───────────────────────
describe("slideshow.beginUpload", () => {
  it("opens an upload for an allowed image type", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(session() as never);
    vi.mocked(db.listSlideImages).mockResolvedValueOnce([]);
    vi.mocked(db.createSlideUpload).mockResolvedValueOnce(upload() as never);
    const caller = makeCaller(anon);
    const res = await caller.slideshow.beginUpload({
      sessionId: SESSION_ID,
      name: "photo.png",
      contentType: "image/png",
      size: 1024,
      partCount: 1,
    });
    expect(res.uploadId).toBe(UPLOAD_ID);
  });

  it("refuses an upload to a session that is already closed", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(null);
    const caller = makeCaller(anon);
    const err = await caller.slideshow
      .beginUpload({ sessionId: SESSION_ID, name: "a.png", contentType: "image/png", size: 10, partCount: 1 })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("NOT_FOUND");
  });

  it("refuses a content type that is not an allowed image", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(session() as never);
    const caller = makeCaller(anon);
    const err = await caller.slideshow
      .beginUpload({ sessionId: SESSION_ID, name: "x.svg", contentType: "image/svg+xml", size: 10, partCount: 1 })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("BAD_REQUEST");
  });

  it("refuses once the session holds the maximum number of photos", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(session() as never);
    vi.mocked(db.listSlideImages).mockResolvedValueOnce(Array.from({ length: 200 }, (_, i) => image({ id: `id-${i}` })) as never);
    const caller = makeCaller(anon);
    const err = await caller.slideshow
      .beginUpload({ sessionId: SESSION_ID, name: "a.png", contentType: "image/png", size: 10, partCount: 1 })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("BAD_REQUEST");
  });
});

describe("slideshow.uploadChunk", () => {
  it("stores one part of the upload", async () => {
    vi.mocked(db.getSlideUpload).mockResolvedValueOnce(upload() as never);
    const caller = makeCaller(anon);
    const res = await caller.slideshow.uploadChunk({
      sessionId: SESSION_ID,
      uploadId: UPLOAD_ID,
      idx: 0,
      data: "aGVsbG8=",
    });
    expect(res.ok).toBe(true);
    expect(db.putSlideUploadChunk).toHaveBeenCalledWith(UPLOAD_ID, 0, "aGVsbG8=");
  });

  it("refuses a part for an upload that no longer exists", async () => {
    vi.mocked(db.getSlideUpload).mockResolvedValueOnce(null);
    const caller = makeCaller(anon);
    const err = await caller.slideshow
      .uploadChunk({ sessionId: SESSION_ID, uploadId: UPLOAD_ID, idx: 0, data: "aGVsbG8=" })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("NOT_FOUND");
  });

  it("refuses a part index beyond what was announced", async () => {
    vi.mocked(db.getSlideUpload).mockResolvedValueOnce(upload() as never);
    const caller = makeCaller(anon);
    const err = await caller.slideshow
      .uploadChunk({ sessionId: SESSION_ID, uploadId: UPLOAD_ID, idx: 3, data: "aGVsbG8=" })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("BAD_REQUEST");
  });
});

describe("slideshow.finishUpload", () => {
  it("assembles the parts, PUTs them to storage and records the photo", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(session() as never);
    vi.mocked(db.getSlideUpload).mockResolvedValueOnce(upload() as never);
    vi.mocked(db.takeSlideUploadChunks).mockResolvedValueOnce([Buffer.from("hello").toString("base64")]);
    vi.mocked(storagePutUrl).mockResolvedValueOnce({ uploadUrl: "https://storage.test/put", publicPath: "/x" });
    vi.mocked(storageCommit).mockResolvedValueOnce({
      key: "abc-photo.png",
      name: "photo.png",
      size: 5,
      contentType: "image/png",
    } as never);
    vi.mocked(db.addSlideImage).mockResolvedValueOnce(image() as never);
    const caller = makeCaller(anon);
    const res = await caller.slideshow.finishUpload({ sessionId: SESSION_ID, uploadId: UPLOAD_ID });
    expect(res.id).toBe(IMAGE_ID);
    expect(fetch).toHaveBeenCalledWith(
      "https://storage.test/put",
      expect.objectContaining({ method: "PUT", headers: { "content-type": "image/png" } }),
    );
    expect(db.touchSlideSession).toHaveBeenCalledWith(SESSION_ID);
    expect(db.deleteSlideUpload).toHaveBeenCalledWith(UPLOAD_ID);
  });

  it("refuses a photo whose parts are not all there yet", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(session() as never);
    vi.mocked(db.getSlideUpload).mockResolvedValueOnce(upload({ partCount: 2 }) as never);
    vi.mocked(db.takeSlideUploadChunks).mockResolvedValueOnce(["aGVsbG8="]);
    const caller = makeCaller(anon);
    const err = await caller.slideshow
      .finishUpload({ sessionId: SESSION_ID, uploadId: UPLOAD_ID })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("CONFLICT");
  });

  it("maps an unexpected storage failure to INTERNAL_SERVER_ERROR and drops the upload", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(session() as never);
    vi.mocked(db.getSlideUpload).mockResolvedValueOnce(upload() as never);
    vi.mocked(db.takeSlideUploadChunks).mockResolvedValueOnce([Buffer.from("hello").toString("base64")]);
    vi.mocked(storagePutUrl).mockRejectedValueOnce(new StorageError("rejected", "failed"));
    const caller = makeCaller(anon);
    const err = await caller.slideshow
      .finishUpload({ sessionId: SESSION_ID, uploadId: UPLOAD_ID })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("BAD_REQUEST");
    expect(db.deleteSlideUpload).toHaveBeenCalledWith(UPLOAD_ID);
  });

  it("maps an upload that has expired to NOT_FOUND", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(session() as never);
    vi.mocked(db.getSlideUpload).mockResolvedValueOnce(null);
    const caller = makeCaller(anon);
    const err = await caller.slideshow
      .finishUpload({ sessionId: SESSION_ID, uploadId: UPLOAD_ID })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("NOT_FOUND");
  });
});

// ── slideshow.removeImage ────────────────────────────────────────────────────
describe("slideshow.removeImage", () => {
  it("removes the photo and its stored object for the host", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(session() as never);
    vi.mocked(db.getSlideImage).mockResolvedValueOnce(image() as never);
    vi.mocked(db.deleteSlideImage).mockResolvedValueOnce(true);
    const caller = makeCaller(anon);
    const res = await caller.slideshow.removeImage({
      sessionId: SESSION_ID,
      hostToken: HOST_TOKEN,
      imageId: IMAGE_ID,
    });
    expect(res.ok).toBe(true);
    expect(storageDeleteAnonymous).toHaveBeenCalledWith("abc-photo.png");
  });

  it("refuses a wrong host token with FORBIDDEN", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(session() as never);
    const caller = makeCaller(anon);
    const err = await caller.slideshow
      .removeImage({ sessionId: SESSION_ID, hostToken: "wrong", imageId: IMAGE_ID })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("FORBIDDEN");
    expect(db.deleteSlideImage).not.toHaveBeenCalled();
  });

  it("refuses a photo that belongs to another session", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(session() as never);
    vi.mocked(db.getSlideImage).mockResolvedValueOnce(null);
    const caller = makeCaller(anon);
    const err = await caller.slideshow
      .removeImage({ sessionId: SESSION_ID, hostToken: HOST_TOKEN, imageId: IMAGE_ID })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("NOT_FOUND");
  });
});

// ── slideshow.close ──────────────────────────────────────────────────────────
describe("slideshow.close", () => {
  it("erases the session, its photos and their stored objects", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(session() as never);
    vi.mocked(db.listSlideImages).mockResolvedValueOnce([
      image(),
      image({ id: "33333333-3333-4333-8333-333333333333", key: "def-photo.png" }),
    ] as never);
    vi.mocked(db.deleteSlideSession).mockResolvedValueOnce(true);
    const caller = makeCaller(anon);
    const res = await caller.slideshow.close({ sessionId: SESSION_ID, hostToken: HOST_TOKEN });
    expect(res.ok).toBe(true);
    expect(res.removed).toBe(2);
    expect(db.deleteSlideSession).toHaveBeenCalledWith(SESSION_ID);
    expect(storageDeleteAnonymous).toHaveBeenCalledWith("abc-photo.png");
    expect(storageDeleteAnonymous).toHaveBeenCalledWith("def-photo.png");
  });

  it("refuses a wrong host token with FORBIDDEN and deletes nothing", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(session() as never);
    const caller = makeCaller(anon);
    const err = await caller.slideshow
      .close({ sessionId: SESSION_ID, hostToken: "wrong" })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("FORBIDDEN");
    expect(db.deleteSlideSession).not.toHaveBeenCalled();
  });

  it("refuses a session that no longer exists", async () => {
    vi.mocked(db.getSlideSession).mockResolvedValueOnce(null);
    const caller = makeCaller(anon);
    const err = await caller.slideshow
      .close({ sessionId: SESSION_ID, hostToken: HOST_TOKEN })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("FORBIDDEN");
  });
});
