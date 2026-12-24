// Server-side PUT to this app's object storage.
//
// The browser cannot PUT to the bucket directly: the bucket answers no CORS
// preflight (`CORS not configured for this bucket`), so a browser `fetch` to the
// signed URL fails before it leaves the page. The server has no such problem —
// it calls the same presign endpoint, PUTs the bytes itself, then commits. So a
// photo travels: browser → tRPC parts → here → object storage.
//
// Nothing in `_core` is changed: `storagePutUrl` / `storageCommit` are the
// platform's own primitives, used exactly as their doc comments describe.

import { storageCommit, storagePutUrl, StorageError } from "./_core/storage";

/** Largest single photo accepted, in bytes. No display-size limit is applied. */
export const SLIDE_MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

/** Content types the platform's storage whitelist accepts for an image. */
export const SLIDE_IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/avif",
] as const;

/**
 * PUT one object from the server and commit it.
 *
 * Returns the committed file record (size/contentType read back from storage by
 * `storageCommit`, never trusted from the client).
 */
export async function putSlideObject(relKey: string, contentType: string, bytes: Uint8Array) {
  const { uploadUrl } = await storagePutUrl(relKey, contentType);
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "content-type": contentType },
    body: bytes as unknown as BodyInit,
  });
  if (!res.ok) {
    throw new StorageError(`storage put failed: ${res.status}`, "failed");
  }
  return storageCommit(relKey, { name: relKey.split("/").pop() ?? relKey, purpose: "slide_image" });
}
