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

let bucketReady: Promise<void> | null = null;

/** Creates the public "slips" bucket the first time it's needed. */
function ensureBucket() {
  bucketReady ??= (async () => {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
      method: "POST",
      headers: { Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY!, "Content-Type": "application/json" },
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
      throw new Error(`Couldn't set up image storage (${res.status}).`);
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
    await ensureBucket();
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${name}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${SERVICE_KEY}`,
        apikey: SERVICE_KEY!,
        "Content-Type": file.type,
        "Cache-Control": "max-age=31536000",
      },
      body: bytes,
    });
    if (!res.ok) throw new Error(`Upload failed (${res.status}). Try again.`);
    return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${name}`;
  }

  if (process.env.VERCEL) {
    throw new Error("Image uploads aren't set up yet (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY).");
  }
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, name), bytes);
  return `/uploads/${name}`;
}
