import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { commentsFor, likedBy, postsBy, profileStats, repostsBy } from "@/lib/posts";
import { requestNow } from "@/lib/week";
import { Avatar, PostCard } from "@/components/PostCard";
import { logout } from "../../actions";

const TABS = [
  { key: "posts", label: "Posts" },
  { key: "reposts", label: "Reposts" },
  { key: "likes", label: "Likes" },
] as const;
type Tab = (typeof TABS)[number]["key"];

export default async function ProfilePage({ params, searchParams }: PageProps<"/u/[username]">) {
  const viewer = await requireUser();
  const { username } = await params;
  const { tab: rawTab } = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === rawTab) ? (rawTab as Tab) : "posts";

  const profile = await one<{ id: number; username: string; display_name: string; created_at: number }>(
    "SELECT id, username, display_name, created_at FROM users WHERE username = ?",
    decodeURIComponent(username).toLowerCase(),
  );
  if (!profile) notFound();

  const load = { posts: postsBy, reposts: repostsBy, likes: likedBy }[tab];
  const [stats, items] = await Promise.all([profileStats(profile.id), load(profile.id, viewer.id)]);
  const comments = await commentsFor(items.map((p) => p.id));
  const now = requestNow();
  const isMe = profile.id === viewer.id;
  const joined = new Date(profile.created_at).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const record = `${stats.wins}-${stats.losses}${stats.pushes ? `-${stats.pushes}` : ""}`;

  const empty: Record<Tab, string> = {
    posts: isMe ? "You haven’t posted a win yet." : `${profile.display_name} hasn’t posted yet.`,
    reposts: isMe ? "Tap ↻ on a post to repost it here." : "No reposts yet.",
    likes: isMe ? "Posts you give 🔥 show up here." : "No likes yet.",
  };

  return (
    <div className="mx-auto grid max-w-2xl gap-5">
      <section className="card p-5">
        <div className="flex items-center gap-4">
          <Avatar name={profile.display_name} size="size-16 text-2xl" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-black tracking-tight">{profile.display_name}</h1>
            <p className="text-sm text-muted">@{profile.username} · Joined {joined}</p>
          </div>
          {isMe && (
            <form action={logout} className="sm:hidden">
              <button className="btn-ghost whitespace-nowrap">Log out</button>
            </form>
          )}
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line text-center sm:grid-cols-4">
          <Stat label="Posts" value={stats.posts.toLocaleString()} />
          <Stat label="🔥 received" value={stats.fire_received.toLocaleString()} />
          <Stat label="Groups" value={stats.groups.toLocaleString()} />
          <Stat label="Group record" value={record} />
        </dl>
      </section>

      <nav className="flex border-b border-line" aria-label="Profile sections">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === "posts" ? `/u/${profile.username}` : `/u/${profile.username}?tab=${t.key}`}
            className={`flex-1 border-b-2 py-3 text-center text-sm font-semibold transition ${
              tab === t.key ? "border-gold text-foreground" : "border-transparent text-muted hover:text-foreground"
            }`}
            aria-current={tab === t.key ? "page" : undefined}
            scroll={false}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {items.length === 0 ? (
        <p className="py-10 text-center text-muted">{empty[tab]}</p>
      ) : (
        items.map((p) => (
          <PostCard key={p.item_key} post={p} comments={comments.get(p.id) ?? []} viewerId={viewer.id} now={now} />
        ))
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse bg-card-2 px-3 py-3">
      <dt className="text-[11px] uppercase tracking-wide text-muted">{label}</dt>
      <dd className="tabular text-xl font-black">{value}</dd>
    </div>
  );
}
