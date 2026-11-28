import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { commentsFor, feedPosts } from "@/lib/posts";
import { teamsOf } from "@/lib/teams";
import { requestNow } from "@/lib/week";
import { PostCard } from "@/components/PostCard";
import { PostComposer } from "@/components/PostComposer";
import { ComposeButton } from "@/components/ComposeButton";

export default async function FeedPage({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const mode = (await searchParams).tab === "following" ? "following" : "all";
  const [posts, myTeams, posted] = await Promise.all([
    feedPosts(user.id, mode),
    teamsOf(user.id, user.id),
    one("SELECT 1 FROM posts WHERE user_id = ? LIMIT 1", user.id),
  ]);
  // New users see the full form up top until their first post; after that it lives behind the + button.
  const isNew = !posted;
  const comments = await commentsFor(posts.map((p) => p.id), user.id);
  const now = requestNow();

  const tabs = [
    { key: "all", label: "For you", href: "/" },
    { key: "following", label: "Following", href: "/?tab=following" },
  ];

  return (
    <div className="mx-auto grid max-w-2xl gap-5">
      {isNew ? (
        <PostComposer teams={myTeams} title="Post your first win 🏆" />
      ) : (
        <ComposeButton>
          <PostComposer teams={myTeams} inDialog />
        </ComposeButton>
      )}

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
