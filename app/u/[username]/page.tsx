import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { commentsFor, likedBy, postsBy, profileStats, repostsBy } from "@/lib/posts";
import { followInfo, followList, teamsOf } from "@/lib/teams";
import { requestNow } from "@/lib/week";
import { parseFavSports } from "@/lib/sports";
import { Avatar, PostCard } from "@/components/PostCard";
import { TeamCard } from "@/components/TeamCard";
import { SubmitButton } from "@/components/ui";
import { logout, toggleFollow } from "../../actions";

const TABS = [
  { key: "posts", label: "Posts" },
  { key: "reposts", label: "Reposts" },
  { key: "likes", label: "Likes" },
  { key: "teams", label: "Teams" },
] as const;
type Tab = (typeof TABS)[number]["key"] | "followers" | "following";
const POST_LOADERS = { posts: postsBy, reposts: repostsBy, likes: likedBy };

export default async function ProfilePage({ params, searchParams }: PageProps<"/u/[username]">) {
  const viewer = await requireUser();
  const { username } = await params;
  const { tab: rawTab } = await searchParams;
  const valid: Tab[] = ["posts", "reposts", "likes", "teams", "followers", "following"];
  const tab: Tab = valid.includes(rawTab as Tab) ? (rawTab as Tab) : "posts";

  const profile = await one<{
    id: number; username: string; display_name: string; created_at: number;
    avatar: string | null; bio: string | null; fav_sports: string | null; fav_team: string | null;
  }>(
    `SELECT id, username, display_name, created_at, avatar, bio, fav_sports, fav_team
     FROM users WHERE username = ?`,
    decodeURIComponent(username).toLowerCase(),
  );
  if (!profile) notFound();
  const favSports = parseFavSports(profile.fav_sports);

  const isMe = profile.id === viewer.id;
  const base = `/u/${profile.username}`;
  const [stats, follow] = await Promise.all([profileStats(profile.id, viewer.id), followInfo(profile.id, viewer.id)]);
  const joined = new Date(profile.created_at).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const record = `${stats.wins}-${stats.losses}${stats.pushes ? `-${stats.pushes}` : ""}`;

  return (
    <div className="mx-auto grid max-w-2xl gap-5">
      <section className="card p-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <Avatar name={profile.display_name} src={profile.avatar} size="size-16 text-2xl sm:size-20 sm:text-3xl" />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-black tracking-tight">{profile.display_name}</h1>
            <p className="text-sm text-muted">
              @{profile.username}
              {follow.follows_viewer && !isMe && (
                <span className="ml-2 rounded bg-card-2 px-1.5 py-0.5 text-xs">Follows you</span>
              )}
            </p>
            <p className="mt-1 whitespace-nowrap text-sm">
              <Link href={`${base}?tab=following`} className="hover:underline">
                <b>{follow.following.toLocaleString()}</b> <span className="text-muted">Following</span>
              </Link>{" · "}
              <Link href={`${base}?tab=followers`} className="hover:underline">
                <b>{follow.followers.toLocaleString()}</b>{" "}
                <span className="text-muted">Follower{follow.followers === 1 ? "" : "s"}</span>
              </Link>
            </p>
          </div>
          {isMe ? (
            <div className="flex basis-full items-center gap-3 sm:basis-auto">
              <Link href="/settings/profile" className="btn-ghost flex-1 whitespace-nowrap sm:flex-none">✏️ Edit profile</Link>
              <form action={logout} className="sm:hidden">
                <button className="btn-ghost text-muted">Log out</button>
              </form>
            </div>
          ) : (
            <form action={toggleFollow} className="basis-full sm:basis-auto [&>button]:w-full sm:[&>button]:w-auto">
              <input type="hidden" name="user_id" value={profile.id} />
              <SubmitButton className={follow.viewer_follows ? "btn-ghost" : "btn"} pendingText="…">
                {follow.viewer_follows ? "Following ✓" : "Follow"}
              </SubmitButton>
            </form>
          )}
        </div>

        {profile.bio ? (
          <p className="mt-4 whitespace-pre-wrap break-words text-sm">{profile.bio}</p>
        ) : (
          isMe && (
            <p className="mt-4 text-sm text-muted">
              <Link href="/settings/profile" className="text-brand hover:underline">Add a bio</Link> so people know your style.
            </p>
          )
        )}

        {(favSports.length > 0 || profile.fav_team || isMe) && (
          <div className="mt-4 grid gap-px overflow-hidden rounded-xl border border-line bg-line text-sm sm:grid-cols-[2fr_1fr]">
            <div className="bg-card-2 px-3 py-2.5">
              <div className="mb-1.5 text-[11px] uppercase tracking-wide text-muted">Favorite sports to bet</div>
              {favSports.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {favSports.map((s) => (
                    <span key={s.key} className="rounded-full bg-gold/15 px-2.5 py-0.5 font-semibold text-gold">
                      {s.icon} {s.label}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-muted">Not picked yet</span>
              )}
            </div>
            <div className="bg-card-2 px-3 py-2.5">
              <div className="mb-1.5 text-[11px] uppercase tracking-wide text-muted">Favorite team</div>
              <div className={profile.fav_team ? "font-semibold" : "text-muted"}>{profile.fav_team || "Not set"}</div>
            </div>
          </div>
        )}

        <dl className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line text-center sm:grid-cols-4">
          <Stat label="Posts" value={stats.posts.toLocaleString()} />
          <Stat label="🔥 received" value={stats.fire_received.toLocaleString()} />
          <Stat label="Teams" value={stats.teams.toLocaleString()} />
          <Stat label="Rivalry record" value={record} />
        </dl>
        <p className="mt-3 text-xs text-muted">Joined {joined}</p>
      </section>

      <nav className="flex overflow-x-auto border-b border-line" aria-label="Profile sections">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.key === "posts" ? base : `${base}?tab=${t.key}`}
            className={`flex-1 whitespace-nowrap border-b-2 px-2 py-3 text-center text-sm font-semibold transition ${
              tab === t.key ? "border-gold text-foreground" : "border-transparent text-muted hover:text-foreground"
            }`}
            aria-current={tab === t.key ? "page" : undefined}
            scroll={false}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      <TabContent tab={tab} profile={profile} viewerId={viewer.id} isMe={isMe} />
    </div>
  );
}

async function TabContent({
  tab,
  profile,
  viewerId,
  isMe,
}: {
  tab: Tab;
  profile: { id: number; display_name: string };
  viewerId: number;
  isMe: boolean;
}) {
  if (tab === "teams") {
    const teams = await teamsOf(profile.id, viewerId);
    if (!teams.length) {
      return (
        <p className="py-10 text-center text-muted">
          {isMe ? (
            <>
              You haven’t joined any teams. <Link href="/teams" className="text-brand hover:underline">Find some</Link>.
            </>
          ) : (
            `${profile.display_name} hasn’t joined any teams yet.`
          )}
        </p>
      );
    }
    return <ul className="grid gap-2">{teams.map((t) => <TeamCard key={t.id} team={t} />)}</ul>;
  }

  if (tab === "followers" || tab === "following") {
    const people = await followList(profile.id, tab);
    return (
      <section className="card">
        <h2 className="border-b border-line px-4 py-3 font-bold">
          {tab === "followers" ? "Followers" : "Following"}
        </h2>
        {people.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted">Nobody yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {people.map((p) => (
              <li key={p.username}>
                <Link href={`/u/${p.username}`} className="flex items-center gap-3 px-4 py-3 hover:bg-card-2">
                  <Avatar name={p.display_name} src={p.avatar} />
                  <span className="min-w-0 flex-1">
                    <span className="font-semibold">{p.display_name}</span>{" "}
                    <span className="text-sm text-muted">@{p.username}</span>
                    {p.bio && <span className="block truncate text-xs text-muted">{p.bio}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }

  const items = await POST_LOADERS[tab](profile.id, viewerId);
  if (!items.length) {
    const empty = {
      posts: isMe ? "You haven’t posted a win yet." : `${profile.display_name} hasn’t posted yet.`,
      reposts: isMe ? "Tap ↻ on a post to repost it here." : "No reposts yet.",
      likes: isMe ? "Posts you give 🔥 show up here." : "No likes yet.",
    };
    return <p className="py-10 text-center text-muted">{empty[tab]}</p>;
  }
  const comments = await commentsFor(items.map((p) => p.id), viewerId);
  const now = requestNow();
  return (
    <>
      {items.map((p) => (
        <PostCard key={p.item_key} post={p} comments={comments.get(p.id) ?? []} viewerId={viewerId} now={now} />
      ))}
    </>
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
