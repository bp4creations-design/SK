import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { commentsFor, feedPosts } from "@/lib/posts";
import { teamsOf } from "@/lib/teams";
import { requestNow } from "@/lib/week";
import { PostCard } from "@/components/PostCard";
import { PostComposer } from "@/components/PostComposer";

export default async function FeedPage({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const mode = (await searchParams).tab === "following" ? "following" : "all";
  const [posts, myTeams] = await Promise.all([feedPosts(user.id, mode), teamsOf(user.id, user.id)]);
  const comments = await commentsFor(posts.map((p) => p.id));
  const now = requestNow();

  const tabs = [
    { key: "all", label: "For you", href: "/" },
    { key: "following", label: "Following", href: "/?tab=following" },
  ];

  return (
    <div className="mx-auto grid max-w-2xl gap-5">
      <PostComposer teams={myTeams} />

      <nav className="flex border-b border-line" aria-label="Feed">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={t.href}
            scroll={false}
            aria-current={mode === t.key ? "page" : undefined}
            className={`flex-1 border-b-2 py-3 text-center text-sm font-semibold transition ${
              mode === t.key ? "border-gold text-foreground" : "border-transparent text-muted hover:text-foreground"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {posts.length === 0 && (
        <p className="py-10 text-center text-muted">
          {mode === "following" ? (
            <>
              Nothing here yet. Follow people from their profiles, or{" "}
              <Link href="/teams" className="text-brand hover:underline">join some teams</Link>.
            </>
          ) : (
            "No wins posted yet. Be the first."
          )}
        </p>
      )}
      {posts.map((p) => (
        <PostCard key={p.item_key} post={p} comments={comments.get(p.id) ?? []} viewerId={user.id} now={now} />
      ))}
    </div>
  );
}
