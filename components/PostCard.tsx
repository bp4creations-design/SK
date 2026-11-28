import { addComment, deletePost, toggleLike } from "@/app/actions";
import { formatPrice } from "@/lib/odds-math";
import { LocalTime } from "./ui";

export type FeedPost = {
  id: number;
  user_id: number;
  username: string;
  display_name: string;
  body: string;
  pick: string | null;
  odds: number | null;
  stake: number | null;
  payout: number | null;
  image: string | null;
  verified: number;
  created_at: number;
  likes: number;
  liked: boolean;
};

export type FeedComment = {
  id: number;
  post_id: number;
  display_name: string;
  body: string;
  created_at: number;
};

const fmt = (n: number, verified: boolean) =>
  verified ? `${n.toLocaleString()} 🪙` : `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

export function PostCard({
  post,
  comments,
  viewerId,
  now,
}: {
  post: FeedPost;
  comments: FeedComment[];
  viewerId: number;
  now: number;
}) {
  const verified = !!post.verified;
  const hasSlip = post.pick || post.odds != null || post.stake != null || post.payout != null;
  return (
    <article className="card overflow-hidden">
      <div className="flex items-center gap-3 px-4 pt-4">
        <div className="grid size-9 place-items-center rounded-full bg-card-2 text-sm font-bold uppercase">
          {post.display_name.slice(0, 1)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">
            {post.display_name}{" "}
            <span className="text-sm font-normal text-muted">
              @{post.username} · <LocalTime t={post.created_at} now={now} />
            </span>
          </div>
          {verified && (
            <span className="text-xs text-win">✔ In-app win (tokens)</span>
          )}
        </div>
        {post.user_id === viewerId && (
          <form action={deletePost}>
            <input type="hidden" name="post_id" value={post.id} />
            <button className="text-xs text-muted hover:text-loss" title="Delete post">Delete</button>
          </form>
        )}
      </div>

      <p className="whitespace-pre-wrap px-4 pt-3">{post.body}</p>

      {hasSlip && (
        <div className="mx-4 mt-3 flex flex-wrap gap-px overflow-hidden rounded-xl border border-win/30 bg-win/30 text-sm">
          {post.pick && <Cell label="Pick" value={post.pick} wide />}
          {post.odds != null && <Cell label="Odds" value={formatPrice(post.odds)} />}
          {post.stake != null && <Cell label="Risked" value={fmt(post.stake, verified)} />}
          {post.payout != null && <Cell label="Paid" value={fmt(post.payout, verified)} highlight />}
        </div>
      )}

      {post.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={post.image} alt="Bet slip screenshot" className="mt-3 max-h-[520px] w-full bg-black object-contain" />
      )}

      <div className="flex items-center gap-4 px-4 py-3 text-sm">
        <form action={toggleLike}>
          <input type="hidden" name="post_id" value={post.id} />
          <button
            className={post.liked ? "font-semibold text-gold" : "text-muted grayscale hover:text-foreground hover:grayscale-0"}
            title={post.liked ? "Remove fire" : "Fire"}
          >
            🔥 {post.likes}
          </button>
        </form>
        <span className="text-muted">💬 {comments.length}</span>
      </div>

      {comments.length > 0 && (
        <ul className="grid gap-2 border-t border-line px-4 py-3 text-sm">
          {comments.map((c) => (
            <li key={c.id}>
              <b>{c.display_name}</b> <span className="text-foreground/90">{c.body}</span>
            </li>
          ))}
        </ul>
      )}
      <form action={addComment} className="flex gap-2 border-t border-line px-4 py-3">
        <input type="hidden" name="post_id" value={post.id} />
        <input name="body" placeholder="Add a comment…" className="flex-1" maxLength={500} required />
        <button className="btn-ghost">Reply</button>
      </form>
    </article>
  );
}

function Cell({ label, value, wide, highlight }: { label: string; value: string; wide?: boolean; highlight?: boolean }) {
  return (
    <div className={`min-w-24 flex-1 bg-card-2 px-3 py-2 ${wide ? "basis-full sm:basis-0 sm:grow-[2]" : ""}`}>
      <div className="text-[11px] uppercase tracking-wide text-muted">{label}</div>
      <div className={`tabular font-semibold ${highlight ? "text-win" : ""}`}>{value}</div>
    </div>
  );
}
