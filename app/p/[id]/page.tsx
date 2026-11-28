import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { allComments, onePost } from "@/lib/posts";
import { isMod, roleIn } from "@/lib/teams";
import { one } from "@/lib/db";
import { requestNow } from "@/lib/week";
import { BackLink } from "@/components/BackLink";
import { CommentItem, PostCard } from "@/components/PostCard";

/** A post on its own page with every comment, so you can scroll through them and 🔥 them. */
export default async function PostPage({ params }: PageProps<"/p/[id]">) {
  const user = await requireUser();
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const post = await onePost(id, user.id);
  if (!post) notFound();
  const [comments, team] = await Promise.all([
    allComments(post.id, user.id),
    one<{ team_id: number | null }>("SELECT team_id FROM posts WHERE id = ?", post.id),
  ]);
  const canModerate = team?.team_id ? isMod(await roleIn(team.team_id, user.id)) : false;
  const now = requestNow();

  return (
    <div className="mx-auto grid max-w-2xl gap-4">
      <BackLink />
      <PostCard post={post} comments={[]} viewerId={user.id} now={now} canModerate={canModerate} detail />
      <section className="card px-4">
        <h2 className="border-b border-line py-3 font-bold">
          Comments <span className="font-normal text-muted">· {post.comment_count}</span>
        </h2>
        {comments.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">No comments yet. Start it off above.</p>
        ) : (
          <ul className="divide-y divide-line">
            {comments.map((c) => (
              <CommentItem key={c.id} c={c} now={now} />
            ))}
          </ul>
        )}
        {comments.length > 1 && (
          <p className="border-t border-line py-2 text-xs text-muted">Most 🔥 first.</p>
        )}
      </section>
    </div>
  );
}
