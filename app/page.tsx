import { requireUser } from "@/lib/auth";
import { all } from "@/lib/db";
import { requestNow } from "@/lib/week";
import { createPost } from "./actions";
import { ActionForm, FilePicker, SubmitButton } from "@/components/ui";
import { PostCard, type FeedPost, type FeedComment } from "@/components/PostCard";

export default async function FeedPage() {
  const user = await requireUser();
  const posts = await all<FeedPost>(
    `SELECT p.*, u.username, u.display_name,
       (SELECT COUNT(*)::int FROM post_likes l WHERE l.post_id = p.id) AS likes,
       EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked
     FROM posts p JOIN users u ON u.id = p.user_id
     ORDER BY p.created_at DESC LIMIT 50`,
    user.id,
  );
  const now = requestNow();
  const ids = posts.map((p) => p.id);
  const comments = ids.length
    ? await all<FeedComment>(
        `SELECT c.*, u.display_name FROM comments c JOIN users u ON u.id = c.user_id
         WHERE c.post_id IN (${ids.map(() => "?").join(",")}) ORDER BY c.created_at`,
        ...ids,
      )
    : [];

  return (
    <div className="mx-auto grid max-w-2xl gap-5">
      <div className="card p-4">
        <h2 className="mb-3 font-bold">Post a win 🏆</h2>
        <ActionForm action={createPost} className="grid gap-3" resetOnOk>
          <textarea name="body" rows={3} placeholder="What hit? Tell the story…" required maxLength={1000} />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <input name="pick" placeholder="Pick (e.g. Lions -3.5)" className="col-span-2" />
            <input name="odds" placeholder="Odds (+250)" />
            <input name="stake" placeholder="Risked" inputMode="decimal" />
            <input name="payout" placeholder="Paid out" inputMode="decimal" className="col-span-2 sm:col-span-4" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <FilePicker name="image" accept="image/png,image/jpeg,image/webp,image/gif" label="📷 Add slip screenshot" />
            <SubmitButton pendingText="Posting…">Post</SubmitButton>
          </div>
        </ActionForm>
      </div>

      {posts.length === 0 && (
        <p className="py-10 text-center text-muted">No wins posted yet. Be the first.</p>
      )}
      {posts.map((p) => (
        <PostCard
          key={p.id}
          post={p}
          comments={comments.filter((c) => c.post_id === p.id)}
          viewerId={user.id}
          now={now}
        />
      ))}
    </div>
  );
}
