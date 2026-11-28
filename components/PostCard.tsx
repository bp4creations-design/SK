import Link from "next/link";
import { addComment, deletePost, toggleLike, toggleRepost } from "@/app/actions";
import { formatPrice } from "@/lib/odds-math";
import type { FeedComment, FeedPost } from "@/lib/posts";
import { LocalTime } from "./ui";

const fmt = (n: number, verified: boolean) =>
  verified ? `${n.toLocaleString()} 🪙` : `$${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

/** Profile photo, or the first letter of the name when there isn't one. */
export function Avatar({ name, src, size = "size-9" }: { name: string; src?: string | null; size?: string }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" className={`${size} shrink-0 rounded-full bg-card-2 object-cover`} />;
  }
  return (
    <div className={`grid ${size} shrink-0 place-items-center rounded-full bg-card-2 text-sm font-bold uppercase`}>
      {name.slice(0, 1)}
    </div>
  );
}

export function PostCard({
  post,
  comments,
  viewerId,
  now,
  canModerate = false,
}: {
  post: FeedPost;
  comments: FeedComment[];
  viewerId: number;
  now: number;
  /** The viewer moderates the team this post is in, so they may remove it. */
  canModerate?: boolean;
}) {
  const verified = !!post.verified;
  const hasSlip = post.pick || post.odds != null || post.stake != null || post.payout != null;
  const profile = `/u/${post.username}`;
  return (
    <article className="card overflow-hidden">
      {post.reposter_username && (
        <div className="px-4 pt-3 text-xs text-muted">
          ↻{" "}
          <Link href={`/u/${post.reposter_username}`} className="hover:text-foreground hover:underline">
            {post.reposter_name}
          </Link>{" "}
          reposted
        </div>
      )}
      <div className="flex items-center gap-3 px-4 pt-4">
        <Link href={profile}>
          <Avatar name={post.display_name} src={post.avatar} />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="font-semibold">
            <Link href={profile} className="hover:underline">{post.display_name}</Link>{" "}
            <span className="text-sm font-normal text-muted">
              @{post.username} · <LocalTime t={post.created_at} now={now} />
            </span>
          </div>
          <div className="flex flex-wrap gap-x-2 text-xs">
            {post.team_slug && (
              <Link href={`/teams/${post.team_slug}`} className="font-semibold text-brand hover:underline">
                t/{post.team_slug}
              </Link>
            )}
            {verified && <span className="text-win">✔ In-app win (tokens)</span>}
          </div>
        </div>
        {(post.user_id === viewerId || canModerate) && (
          <form action={deletePost}>
            <input type="hidden" name="post_id" value={post.id} />
            <button
              className="text-xs text-muted hover:text-loss"
              title={post.user_id === viewerId ? "Delete post" : "Remove post (moderator)"}
            >
              {post.user_id === viewerId ? "Delete" : "🛡️ Remove"}
            </button>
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

      <div className="flex items-center gap-5 px-4 py-3 text-sm">
        <form action={toggleLike}>
          <input type="hidden" name="post_id" value={post.id} />
          <button
            className={post.liked ? "font-semibold text-gold" : "text-muted grayscale hover:text-foreground hover:grayscale-0"}
            title={post.liked ? "Remove fire" : "Fire"}
          >
            🔥 {post.likes}
          </button>
        </form>
        <form action={toggleRepost}>
          <input type="hidden" name="post_id" value={post.id} />
          <button
            className={post.reposted ? "font-semibold text-win" : "text-muted hover:text-foreground"}
            title={post.reposted ? "Undo repost" : "Repost"}
          >
            ↻ {post.reposts}
          </button>
        </form>
        <span className="text-muted">💬 {post.comment_count}</span>
      </div>

      {comments.length > 0 && (
        <ul className="grid gap-2 border-t border-line px-4 py-3 text-sm">
          {comments.map((c) => (
            <li key={c.id}>
              <Link href={`/u/${c.username}`} className="font-bold hover:underline">{c.display_name}</Link>{" "}
              <span className="text-foreground/90">{c.body}</span>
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
