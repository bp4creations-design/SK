import { requireUser } from "@/lib/auth";
import { commentsFor, feedPosts } from "@/lib/posts";
import { requestNow } from "@/lib/week";
import { createPost } from "./actions";
import { ActionForm, FilePicker, SubmitButton } from "@/components/ui";
import { PostCard } from "@/components/PostCard";

export default async function FeedPage() {
  const user = await requireUser();
  const posts = await feedPosts(user.id);
  const comments = await commentsFor(posts.map((p) => p.id));
  const now = requestNow();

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
        <PostCard key={p.item_key} post={p} comments={comments.get(p.id) ?? []} viewerId={user.id} now={now} />
      ))}
    </div>
  );
}
