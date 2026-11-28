"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { updateProfile } from "@/app/actions";
import { BIO_MAX, FAV_TEAM_MAX, FAVORITE_SPORTS, MAX_FAVORITE_SPORTS } from "@/lib/sports";
import { FormMessage } from "./ui";

type Profile = {
  display_name: string;
  avatar: string | null;
  bio: string;
  fav_team: string;
  fav_sports: string[];
};

export function ProfileEditor({ profile }: { profile: Profile }) {
  const [state, action, pending] = useActionState(updateProfile, undefined);
  const [bio, setBio] = useState(profile.bio);
  const [sports, setSports] = useState<string[]>(profile.fav_sports);
  const [preview, setPreview] = useState<string | null>(profile.avatar);
  const [removed, setRemoved] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Free the temporary preview URL when it's replaced.
  useEffect(() => {
    return () => {
      if (preview?.startsWith("blob:")) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const toggleSport = (key: string) =>
    setSports((s) => (s.includes(key) ? s.filter((k) => k !== key) : s.length < MAX_FAVORITE_SPORTS ? [...s, key] : s));

  return (
    <form
      action={action}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="grid gap-5"
    >
      {/* Photo */}
      <section className="flex items-center gap-4">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Your profile photo" className="size-20 rounded-full bg-card-2 object-cover" />
        ) : (
          <div className="grid size-20 place-items-center rounded-full bg-card-2 text-3xl font-black uppercase">
            {profile.display_name.slice(0, 1)}
          </div>
        )}
        <div className="grid gap-2">
          <label className="btn-ghost cursor-pointer">
            📷 {preview ? "Change photo" : "Add photo"}
            <input
              ref={fileRef}
              type="file"
              name="avatar"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setPreview(URL.createObjectURL(f));
                setRemoved(false);
              }}
            />
          </label>
          {preview && (
            <button
              type="button"
              className="text-left text-xs text-muted hover:text-loss"
              onClick={() => {
                setPreview(null);
                setRemoved(true);
                if (fileRef.current) fileRef.current.value = "";
              }}
            >
              Remove photo
            </button>
          )}
          <input type="hidden" name="remove_avatar" value={removed ? "1" : ""} />
          <p className="text-xs text-muted">PNG, JPG, WEBP or GIF, under 5 MB.</p>
        </div>
      </section>

      <label className="grid gap-1 text-sm">
        <span className="text-muted">Display name</span>
        <input name="display_name" defaultValue={profile.display_name} maxLength={40} required />
      </label>

      <label className="grid gap-1 text-sm">
        <span className="flex justify-between text-muted">
          Bio <span className={`tabular ${bio.length > BIO_MAX - 20 ? "text-gold" : ""}`}>{bio.length}/{BIO_MAX}</span>
        </span>
        <textarea
          name="bio"
          rows={3}
          maxLength={BIO_MAX}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="Parlay degenerate. Unders forever. Fade me at your own risk."
        />
      </label>

      <fieldset className="grid gap-2 text-sm">
        <legend className="mb-1 flex w-full justify-between text-muted">
          Favorite sports to bet
          <span className="tabular">{sports.length}/{MAX_FAVORITE_SPORTS}</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {FAVORITE_SPORTS.map((s) => {
            const on = sports.includes(s.key);
            const full = !on && sports.length >= MAX_FAVORITE_SPORTS;
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={on}
                disabled={full}
                onClick={() => toggleSport(s.key)}
                className={`rounded-full border px-3 py-1.5 transition ${
                  on ? "border-gold bg-gold/15 font-semibold text-gold" : "border-line bg-card-2 text-muted hover:text-foreground"
                } disabled:opacity-40`}
              >
                {s.icon} {s.label}
              </button>
            );
          })}
        </div>
        {sports.map((k) => (
          <input key={k} type="hidden" name="fav_sports" value={k} />
        ))}
      </fieldset>

      <label className="grid gap-1 text-sm">
        <span className="text-muted">Favorite team</span>
        <input name="fav_team" defaultValue={profile.fav_team} maxLength={FAV_TEAM_MAX} placeholder="e.g. Detroit Lions" />
      </label>

      <div className="flex items-center gap-3">
        <button className="btn" disabled={pending}>{pending ? "Saving…" : "Save profile"}</button>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
