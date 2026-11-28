import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { commentsFor, teamPosts } from "@/lib/posts";
import { teamBySlug, teamMembers } from "@/lib/teams";
import { requestNow } from "@/lib/week";
import { PostCard } from "@/components/PostCard";
import { PostComposer } from "@/components/PostComposer";
import { JoinButton, RivalryBadge, TeamIcon } from "@/components/TeamCard";

export default async function TeamPage({ params }: PageProps<"/teams/[slug]">) {
  const user = await requireUser();
  const team = await teamBySlug(decodeURIComponent((await params).slug), user.id);
  if (!team) notFound();

  const [posts, members] = await Promise.all([teamPosts(team.id, user.id), teamMembers(team.id)]);
  const comments = await commentsFor(posts.map((p) => p.id));
  const now = requestNow();

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
      <div className="grid content-start gap-5">
        <section className="card flex flex-wrap items-center gap-4 p-5">
          <TeamIcon name={team.name} size="size-16 text-2xl" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-2xl font-black tracking-tight">{team.name}</h1>
              {team.league_id && <RivalryBadge />}
            </div>
            <p className="text-sm text-muted">
              t/{team.slug} · {team.member_count.toLocaleString()} member{team.member_count === 1 ? "" : "s"} ·{" "}
              {team.post_count.toLocaleString()} post{team.post_count === 1 ? "" : "s"}
            </p>
            {team.description && <p className="mt-2 text-sm">{team.description}</p>}
            {team.league_id && (
              <Link href={`/rivalry/${team.league_id}`} className="mt-2 inline-block text-sm font-semibold text-brand hover:underline">
                ⚔️ Standings, bets and challenges →
              </Link>
            )}
          </div>
          <JoinButton team={team} />
        </section>

        {team.joined ? (
          <PostComposer teamId={team.id} title={`Post in t/${team.slug}`} />
        ) : (
          <p className="card p-4 text-sm text-muted">Join t/{team.slug} to post here.</p>
        )}

        {posts.length === 0 ? (
          <p className="py-10 text-center text-muted">No posts in this team yet.</p>
        ) : (
          posts.map((p) => (
            <PostCard key={p.item_key} post={p} comments={comments.get(p.id) ?? []} viewerId={user.id} now={now} />
          ))
        )}
      </div>

      <aside className="card h-fit p-4">
        <h2 className="mb-3 font-bold">Members</h2>
        <ul className="flex flex-wrap gap-2 text-sm">
          {members.map((m) => (
            <li key={m.username}>
              <Link href={`/u/${m.username}`} className="inline-block rounded-full bg-card-2 px-3 py-1 hover:text-brand">
                {m.display_name}
              </Link>
            </li>
          ))}
        </ul>
        {team.member_count > members.length && (
          <p className="mt-2 text-xs text-muted">+{team.member_count - members.length} more</p>
        )}
      </aside>
    </div>
  );
}
