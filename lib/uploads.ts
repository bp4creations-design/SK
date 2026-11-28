import "server-only";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { DATA_DIR } from "./db";

export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

const TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

export const EXT_TYPES = Object.fromEntries(Object.entries(TYPES).map(([t, e]) => [e, t]));

const BUCKET = "slips";
const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabaseStorageOn = () => !!(SUPABASE_URL && SERVICE_KEY);

/** Error shown to users; details only go to the server log, never config values. */
class StorageError extends Error {}

function checkConfig() {
  let ok = false;
  try {
    ok = new URL(SUPABASE_URL!).protocol === "https:";
  } catch {}
  if (!ok) {
    console.error("[uploads] SUPABASE_URL is not a URL; expected https://<project-ref>.supabase.co");
    throw new StorageError("Image uploads are misconfigured (SUPABASE_URL). Posting without a screenshot still works.");
  }
  if (SERVICE_KEY!.startsWith("sb_publishable_")) {
    console.error("[uploads] SUPABASE_SERVICE_ROLE_KEY is a publishable key; use the secret / service_role key");
    throw new StorageError("Image uploads are misconfigured (service key). Posting without a screenshot still works.");
  }
}

/**
 * New-style keys (sb_secret_…) go only in the apikey header; Supabase turns them
 * into a token itself. Legacy service_role keys are JWTs and also go in Authorization.
 */
function authHeaders(): Record<string, string> {
  const key = SERVICE_KEY!;
  return key.startsWith("sb_") ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` };
}

async function storageFetch(url: string, init: RequestInit) {
  try {
    return await fetch(url, init);
  } catch (e) {
    console.error("[uploads] storage request failed", e);
    throw new StorageError("Couldn't reach image storage. Try again.");
  }
}

let bucketReady: Promise<void> | null = null;

/** Creates the public "slips" bucket the first time it's needed. */
function ensureBucket() {
  bucketReady ??= (async () => {
    const res = await storageFetch(`${SUPABASE_URL}/storage/v1/bucket`, {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({
        id: BUCKET,
        name: BUCKET,
        public: true,
        file_size_limit: 5 * 1024 * 1024,
        allowed_mime_types: Object.keys(TYPES),
      }),
    });
    // 200 = created; 400/409 = it already exists.
    if (!res.ok && res.status !== 400 && res.status !== 409) {
      bucketReady = null;
      console.error("[uploads] bucket setup failed", res.status, await res.text());
      throw new StorageError(
        res.status === 401 || res.status === 403
          ? "Image storage rejected the service key. Check SUPABASE_SERVICE_ROLE_KEY."
          : `Couldn't set up image storage (${res.status}).`,
      );
    }
  })();
  return bucketReady;
}

/** Saves an uploaded image and returns the URL to show it at, or null if none was sent. */
export async function saveImage(file: FormDataEntryValue | null): Promise<string | null> {
  if (!(file instanceof File) || file.size === 0) return null;
  const ext = TYPES[file.type];
  if (!ext) throw new Error("Screenshot must be a PNG, JPG, WEBP or GIF.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Screenshot must be under 5 MB.");
  const name = `${crypto.randomBytes(12).toString("hex")}.${ext}`;
  const bytes = Buffer.from(await file.arrayBuffer());

  if (supabaseStorageOn()) {
    checkConfig();
    await ensureBucket();
    const res = await storageFetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${name}`, {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": file.type, "Cache-Control": "max-age=31536000" },
      body: bytes,
    });
    if (!res.ok) {
      console.error("[uploads] upload failed", res.status, await res.text());
      throw new StorageError(`Upload failed (${res.status}). Try again.`);
    }
    return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${name}`;
  }

  if (process.env.VERCEL) {
    throw new Error("Image uploads aren't set up yet (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY).");
  }
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, name), bytes);
  return `/uploads/${name}`;
}
