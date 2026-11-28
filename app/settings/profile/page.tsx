import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { parseFavSports } from "@/lib/sports";
import { ProfileEditor } from "@/components/ProfileEditor";
import { EmailSettings } from "@/components/EmailSettings";

export default async function EditProfilePage() {
  const user = await requireUser();
  const p = (await one<{ display_name: string; avatar: string | null; bio: string | null; fav_team: string | null; fav_sports: string | null; email: string | null; email_verified_at: number | null }>(
    "SELECT display_name, avatar, bio, fav_team, fav_sports, email, email_verified_at FROM users WHERE id = ?",
    user.id,
  ))!;
  return (
    <div className="mx-auto grid max-w-xl gap-4">
      <div>
        <Link href={`/u/${user.username}`} className="text-sm text-muted hover:text-foreground">← Your profile</Link>
        <h1 className="text-2xl font-bold">Edit profile</h1>
      </div>
      <div className="card p-5">
        <ProfileEditor
          profile={{
            display_name: p.display_name,
            avatar: p.avatar,
            bio: p.bio ?? "",
            fav_team: p.fav_team ?? "",
            fav_sports: parseFavSports(p.fav_sports).map((s) => s.key),
          }}
        />
      </div>
      <EmailSettings email={p.email} verified={!!p.email_verified_at} />
    </div>
  );
}
