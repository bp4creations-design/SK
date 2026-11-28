"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Pick several photos for a post. Each one is shrunk in the browser first (longest side
 * 1600px), so a handful of phone photos still fits in one upload; the hosting limit is
 * about 4.5 MB per request. Thumbnails show what's attached, and any can be removed.
 */

const MAX_SIDE = 1600;
const BUDGET = 4 * 1024 * 1024; // leave room under the ~4.5 MB request cap for the rest of the form
const ACCEPT = "image/png,image/jpeg,image/webp,image/gif";

type Photo = { file: File; url: string };

async function shrink(file: File): Promise<File> {
  // GIFs would lose their animation; small files aren't worth touching.
  if (file.type === "image/gif" || file.size < 300 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file; // the server still checks type and size
  }
}

export function PhotoPicker({ name = "images", max }: { name?: string; max: number }) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null); // opens the file chooser
  const carrier = useRef<HTMLInputElement>(null); // holds the chosen files for the form

  // Keep the hidden input's files in step with the thumbnails, so the form sends exactly these.
  useEffect(() => {
    if (!carrier.current) return;
    const dt = new DataTransfer();
    photos.forEach((p) => dt.items.add(p.file));
    carrier.current.files = dt.files;
  }, [photos]);

  // Clear after a successful post (the form resets itself).
  useEffect(() => {
    const form = carrier.current?.form;
    const clear = () => setPhotos((ps) => (ps.forEach((p) => URL.revokeObjectURL(p.url)), []));
    form?.addEventListener("reset", clear);
    return () => form?.removeEventListener("reset", clear);
  }, []);

  async function add(list: FileList | null) {
    if (!list?.length) return;
    setNote(null);
    const room = max - photos.length;
    const chosen = [...list].filter((f) => ACCEPT.includes(f.type)).slice(0, room);
    if (list.length > room) setNote(`Up to ${max} photos per post.`);
    if (!chosen.length) return;
    setBusy(true);
    const shrunk = await Promise.all(chosen.map(shrink));
    setBusy(false);
    const next = [...photos];
    let total = next.reduce((n, p) => n + p.file.size, 0);
    for (const file of shrunk) {
      if (file.size > 5 * 1024 * 1024 || total + file.size > BUDGET) {
        setNote("That’s too much to upload at once. Try fewer or smaller photos.");
        continue;
      }
      total += file.size;
      next.push({ file, url: URL.createObjectURL(file) });
    }
    setPhotos(next);
  }

  function remove(i: number) {
    URL.revokeObjectURL(photos[i].url);
    setPhotos(photos.filter((_, j) => j !== i));
  }

  return (
    <div className="grid gap-2">
      <input ref={carrier} type="file" name={name} multiple hidden tabIndex={-1} aria-hidden />
      {photos.length > 0 && (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {photos.map((p, i) => (
            <li key={p.url} className="relative shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={`Photo ${i + 1}`} className="size-20 rounded-lg border border-line object-cover" />
              <button
                type="button"
                onClick={() => remove(i)}
                aria-label={`Remove photo ${i + 1}`}
                className="absolute -right-1.5 -top-1.5 grid size-6 place-items-center rounded-full border border-line bg-background text-xs text-foreground hover:bg-loss"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn-ghost"
          disabled={busy || photos.length >= max}
          onClick={() => picker.current?.click()}
        >
          {busy ? "Adding…" : photos.length ? `📷 Add more (${photos.length}/${max})` : "📷 Add photos"}
        </button>
        <input
          ref={picker}
          type="file"
          accept={ACCEPT}
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            add(e.target.files);
            e.target.value = "";
          }}
        />
        {note && <span className="text-xs text-loss">{note}</span>}
      </div>
    </div>
  );
}
