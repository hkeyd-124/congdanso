import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Context } from "hono";
import { env } from "./env";
import { countRows, deleteRows, insertRows, selectRows, updateRows } from "../services/supabase";

type Op = "put" | "get" | "head" | "delete";
export type StorageErrorCode = "not_found" | "forbidden" | "not_configured" | "failed";
export class StorageError extends Error {
  constructor(message: string, readonly code: StorageErrorCode) {
    super(message);
    this.name = "StorageError";
  }
}
export type FileRecord = {
  id: string;
  ownerId: string | null;
  key: string;
  name: string;
  size: number;
  contentType: string | null;
  purpose: string;
  createdAt: Date;
};
type DbFile = {
  id: string; owner_id: string | null; key: string; name: string;
  size: number | string; content_type: string | null; purpose: string; created_at: string;
};
function mapFile(row: DbFile): FileRecord {
  return { id: row.id, ownerId: row.owner_id, key: row.key, name: row.name,
    size: Number(row.size), contentType: row.content_type, purpose: row.purpose,
    createdAt: new Date(row.created_at) };
}
export function canonicalKey(relKey: string): string {
  const key = relKey.replace(/^\/+/, "");
  // eslint-disable-next-line no-control-regex
  if (!key || /[%\\\u0000-\u001f\u007f]/.test(key) ||
      key.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new StorageError("Unsafe storage key.", "forbidden");
  }
  return key;
}
function r2Config() {
  try {
    const accountId = env.config("R2_ACCOUNT_ID");
    const accessKeyId = env.config("R2_ACCESS_KEY_ID");
    const secretAccessKey = env.secret("R2_SECRET_ACCESS_KEY");
    const bucket = env.config("R2_BUCKET_NAME");
    if (!/^[a-f0-9]{32}$/i.test(accountId)) throw new Error("Invalid R2 account ID.");
    if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/i.test(bucket)) throw new Error("Invalid R2 bucket name.");
    return { accountId, accessKeyId, secretAccessKey, bucket };
  } catch {
    throw new StorageError("Cloudflare R2 is not configured on the server.", "not_configured");
  }
}
function hmac(key: Buffer | string, value: string) {
  return createHmac("sha256", key).update(value).digest();
}
function awsEncode(value: string) {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}
export function buildCanonicalRequest(method: string, uri: string, canonicalQuery: string, host: string): string {
  return [method, uri, canonicalQuery, `host:${host}\\n`, "host", "UNSIGNED-PAYLOAD"].join("\\n");
}

function signedUrl(op: Op, key: string, _contentType?: string, expiresSeconds = 600): string {
  const cfg = r2Config();
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const uri = `/${awsEncode(cfg.bucket)}/${key.split("/").map(awsEncode).join("/")}`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "") ;
  const date = amzDate.slice(0, 8);
  const scope = `${date}/auto/s3/aws4_request`;
  const method = op === "put" ? "PUT" : op === "get" ? "GET" : op === "head" ? "HEAD" : "DELETE";
  const headers = "host";
  const params: Record<string,string> = {
    "X-Amz-Algorithm":"AWS4-HMAC-SHA256",
    "X-Amz-Credential":`${cfg.accessKeyId}/${scope}`,
    "X-Amz-Date":amzDate,
    "X-Amz-Expires":String(expiresSeconds),
    "X-Amz-SignedHeaders":headers,
  };
  const canonicalQuery = Object.entries(params).sort(([a],[b])=>a < b ? -1 : a > b ? 1 : 0)
    .map(([k,v])=>`${awsEncode(k)}=${awsEncode(v)}`).join("&");
  const canonicalRequest = [method,uri,canonicalQuery,`host:${host}`,headers,"UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = ["AWS4-HMAC-SHA256",amzDate,scope,createHash("sha256").update(canonicalRequest).digest("hex")].join("\n");
  const kDate = hmac("AWS4"+cfg.secretAccessKey,date);
  const kRegion = hmac(kDate,"auto");
  const kService = hmac(kRegion,"s3");
  const kSigning = hmac(kService,"aws4_request");
  const signature = hmac(kSigning,stringToSign).toString("hex");
  return `https://${host}${uri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}
async function objectRequest(op: Op, key: string, contentType?: string) {
  const url = signedUrl(op,key,contentType);
  let response: Response;
  try {
    response = await fetch(url, {
      method: op === "head" ? "HEAD" : op === "delete" ? "DELETE" : op === "put" ? "PUT" : "GET",
      ...(op === "put" && contentType ? { headers: { "Content-Type": contentType } } : {}),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new StorageError("Cloudflare R2 request failed.", "failed");
  }
  if (response.status === 404 || response.status ===  NoSuchKeyStatus) {
    throw new StorageError("Object not found.", "not_found");
  }
  if (!response.ok) throw new StorageError(`R2 request failed (${response.status}).`, "failed");
  return { response, url };
}
const NoSuchKeyStatus = 404;
export async function storageGet(relKey: string): Promise<FileRecord | null> {
  const [row] = await selectRows<DbFile>("files", { key: `eq.${canonicalKey(relKey)}`, select: "*" });
  return row ? mapFile(row) : null;
}
async function assertNotOwnedByOther(key: string, ownerId?: string | null) {
  if (!ownerId) return;
  const row = await storageGet(key);
  if (row && row.ownerId !== ownerId) throw new StorageError("File key belongs to another owner.", "forbidden");
}
export async function storageCommit(relKey: string, opts: {ownerId?: string|null; name?: string; purpose?: "avatar" | "message_image" | "post_image" | "slide_image" | "user_upload"} = {}): Promise<FileRecord> {
  const key = canonicalKey(relKey);
  const existing = await storageGet(key);
  const ownerId = opts.ownerId ?? null;
  if (existing && existing.ownerId !== ownerId) throw new StorageError("File key belongs to another owner.", "forbidden");
  const { response } = await objectRequest("head",key);
  const size = Number(response.headers.get("content-length") ?? 0);
  const contentType = response.headers.get("content-type");
  const values = { owner_id: ownerId, key, name: opts.name ?? key.split("/").pop() ?? key,
    size, content_type: contentType, purpose: opts.purpose ?? "user_upload" };
  if (existing) {
    const [updated] = await updateRows<DbFile>("files",{key:`eq.${key}`,owner_id:ownerId===null?"is.null":`eq.${ownerId}`}, {
      name: values.name,size,content_type:contentType,purpose: values.purpose,
    });
    if (!updated) throw new StorageError("File ownership changed during commit.", "forbidden");
    return mapFile(updated);
  }
  try {
    const [inserted] = await insertRows<DbFile>("files",values);
    if (!inserted) throw new Error("No file row returned.");
    return mapFile(inserted);
  } catch (error) {
    const raced = await storageGet(key);
    if (raced && raced.ownerId === ownerId) return raced;
    throw error;
  }
}
const MAX_LIMIT=200;
function page(opts:{limit?:number;offset?:number}) {
  return {limit:Math.max(1,Math.min(opts.limit??50,MAX_LIMIT)),offset:Math.max(0,opts.offset??0)};
}
export async function storageListByOwner(ownerId:string,opts:{limit?:number;offset?:number}={}):Promise<FileRecord[]> {
  const p=page(opts);
  const rows=await selectRows<DbFile>("files",{owner_id:`eq.${ownerId}`,select:"*",order:"created_at.desc",limit:p.limit,offset:p.offset});
  return rows.map(mapFile);
}
export async function storageListAll(opts:{limit?:number;offset?:number}={}):Promise<FileRecord[]> {
  const p=page(opts);
  return (await selectRows<DbFile>("files",{select:"*",order:"created_at.desc",limit:p.limit,offset:p.offset})).map(mapFile);
}
export async function storageCountByOwner(ownerId:string):Promise<number> {
  return countRows("files",{owner_id:`eq.${ownerId}`});
}
export async function storageCountAll():Promise<number> {
  return countRows("files",{});
}
async function deleteRowThenObject(key:string,ownerFilter?:string|null,any=false):Promise<boolean> {
  const query:Record<string,string>={key:`eq.${key}`};
  if (!any) query.owner_id=ownerFilter===null?"is.null":`eq.${ownerFilter}`;
  const [record] = await selectRows<DbFile>("files", { ...query, select: "id", limit: 1 });
  if (!record) return false;

  // Keep the metadata row if R2 is temporarily unavailable. If the object is
  // already missing, removing the stale metadata is still safe.
  try {
    await objectRequest("delete",key);
  } catch (error) {
    if (!(error instanceof StorageError && error.code === "not_found")) throw error;
  }
  const removed=await deleteRows<DbFile>("files",query);
  return removed.length > 0;
}
export async function storageDeleteOwned(ownerId:string,relKey:string) { return deleteRowThenObject(canonicalKey(relKey),ownerId); }
export async function storageDeleteAny(relKey:string) { return deleteRowThenObject(canonicalKey(relKey),null,true); }
export async function storageDeleteAnonymous(relKey:string) { return deleteRowThenObject(canonicalKey(relKey),null); }
export function storageUploadToken(relKey:string):string {
  return createHmac("sha256",env.jwtSecret).update("app-storage-upload-token-key/v1:").update(relKey).digest("base64url");
}
export function verifyStorageUploadToken(relKey:string,token:string):boolean {
  const expected=Buffer.from(storageUploadToken(relKey)); const actual=Buffer.from(token);
  return expected.length===actual.length && timingSafeEqual(expected,actual);
}
export async function storagePutUrl(relKey:string,contentType?:string,opts:{ownerId?:string|null}={}):Promise<{uploadUrl:string;publicPath:string}> {
  const key=canonicalKey(relKey); await assertNotOwnedByOther(key,opts.ownerId);
  return {uploadUrl:signedUrl("put",key,contentType),publicPath:`/app-storage/${key}`};
}
export async function serveAppStorage(c:Context):Promise<Response> {
  try {
    const key=canonicalKey(c.req.path.replace(/^\/app-storage\//,""));
    // Only serve objects with committed metadata; do not expose arbitrary bucket keys.
    const record = await storageGet(key);
    if (!record) return c.text("Not found",404);
    const url=signedUrl("get",key);
    c.header("Cache-Control","private, no-store");
    return c.redirect(url,307);
  } catch (error) {
    return c.text(error instanceof StorageError && error.code==="not_configured" ? "Storage unavailable" : "Not found",
      error instanceof StorageError && error.code==="not_configured" ? 503 : 404);
  }
}
