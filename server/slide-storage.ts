// Server-side PUT to this app's object storage.
//
// Guest photos travel through bounded tRPC chunks. The server assembles the
// bytes, uploads to private Cloudflare R2, then commits file metadata to Supabase.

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
