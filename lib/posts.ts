import "server-only";
import { all } from "./db";
import { teamVisible } from "./teams";

export type FeedPost = {
  item_key: string;
  id: number;
  user_id: number;
  username: string;
  display_name: string;
  avatar: string | null;
  body: string;
  pick: string | null;
  odds: number | null;
  stake: number | null;
  payout: number | null;
  image: string | null;
  /** JSON array of photo URLs; older posts only have `image`. Read with postImages(). */
  images: string | null;
  verified: number;
  created_at: number;
  likes: number;
  liked: boolean;
  reposts: number;
  reposted: boolean;
  comment_count: number;
  /** Set when this item is someone's repost. */
  reposter_name: string | null;
  reposter_username: string | null;
  /** Set when the post was made in a team. */
  team_slug: string | null;
  team_name: string | null;
};

export type FeedComment = {
  id: number;
  post_id: number;
  user_id: number;
  username: string;
  display_name: string;
  avatar: string | null;
  body: string;
  created_at: number;
  likes: number;
  liked: boolean;
};

/** Comment columns plus 🔥 count and whether the viewer gave one (param: viewer id). */
const COMMENT_COLS = `c.id, c.post_id, c.user_id, c.body, c.created_at, u.username, u.display_name, u.avatar,
  (SELECT COUNT(*)::int FROM comment_likes cl WHERE cl.comment_id = c.id) AS likes,
  EXISTS (SELECT 1 FROM comment_likes cl WHERE cl.comment_id = c.id AND cl.user_id = ?) AS liked`;

type Param = string | number | null;

/**
 * Loads posts in the order given by `itemsSql`, which must select
 * (post_id, sort_at, reposter_id, kind). Adds counts and the viewer's like/repost state.
 */
async function loadItems(itemsSql: string, itemsParams: Param[], viewerId: number, limit = 50) {
  return all<FeedPost>(
    `SELECT item.kind || '-' || p.id || '-' || COALESCE(item.reposter_id, 0) AS item_key,
       p.*, u.username, u.display_name, u.avatar,
       ru.display_name AS reposter_name, ru.username AS reposter_username,
       t.slug AS team_slug, t.name AS team_name,
       (SELECT COUNT(*)::int FROM post_likes l WHERE l.post_id = p.id) AS likes,
       EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked,
       (SELECT COUNT(*)::int FROM reposts r WHERE r.post_id = p.id) AS reposts,
       EXISTS (SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted,
       (SELECT COUNT(*)::int FROM comments c WHERE c.post_id = p.id) AS comment_count
     FROM (${itemsSql}) item
     JOIN posts p ON p.id = item.post_id
     JOIN users u ON u.id = p.user_id
     LEFT JOIN users ru ON ru.id = item.reposter_id
     LEFT JOIN teams t ON t.id = p.team_id
     WHERE (t.id IS NULL OR ${teamVisible("t")})
     ORDER BY item.sort_at DESC
     LIMIT ${limit}`,
    viewerId, viewerId, ...itemsParams, viewerId,
  );
}

/**
 * "all": everyone's posts plus reposts.
 * "following": your own posts, posts and reposts by people you follow, and posts in your teams.
 */
export function feedPosts(viewerId: number, mode: "all" | "following" = "all") {
  if (mode === "all") {
    return loadItems(
      `SELECT id AS post_id, created_at AS sort_at, NULL::int AS reposter_id, 'p' AS kind FROM posts
       UNION ALL
       SELECT post_id, created_at, user_id, 'r' FROM reposts`,
      [],
      viewerId,
    );
  }
  return loadItems(
    `SELECT id AS post_id, created_at AS sort_at, NULL::int AS reposter_id, 'p' AS kind FROM posts
     WHERE user_id = ?
        OR user_id IN (SELECT followee_id FROM follows WHERE follower_id = ?)
        OR team_id IN (SELECT team_id FROM team_members WHERE user_id = ?)
     UNION ALL
     SELECT post_id, created_at, user_id, 'r' FROM reposts
     WHERE user_id IN (SELECT followee_id FROM follows WHERE follower_id = ?)`,
    [viewerId, viewerId, viewerId, viewerId],
    viewerId,
  );
}

export function teamPosts(teamId: number, viewerId: number) {
  return loadItems(
    `SELECT id AS post_id, created_at AS sort_at, NULL::int AS reposter_id, 'p' AS kind
     FROM posts WHERE team_id = ?`,
    [teamId],
    viewerId,
  );
}

export function postsBy(userId: number, viewerId: number) {
  return loadItems(
    `SELECT id AS post_id, created_at AS sort_at, NULL::int AS reposter_id, 'p' AS kind
     FROM posts WHERE user_id = ?`,
    [userId],
    viewerId,
  );
}

export function repostsBy(userId: number, viewerId: number) {
  return loadItems(
    `SELECT post_id, created_at AS sort_at, user_id AS reposter_id, 'r' AS kind
     FROM reposts WHERE user_id = ?`,
    [userId],
    viewerId,
  );
}

export function likedBy(userId: number, viewerId: number) {
  return loadItems(
    `SELECT l.post_id, COALESCE(l.created_at, p.created_at) AS sort_at, NULL::int AS reposter_id, 'l' AS kind
     FROM post_likes l JOIN posts p ON p.id = l.post_id WHERE l.user_id = ?`,
    [userId],
    viewerId,
  );
}

/** Each post's top comments for the feed: most 🔥 first, then oldest. Grouped by post id. */
export async function commentsFor(postIds: number[], viewerId: number, perPost = 2) {
  const ids = [...new Set(postIds)];
  const byPost = new Map<number, FeedComment[]>();
  if (!ids.length) return byPost;
  const rows = await all<FeedComment>(
    `SELECT * FROM (
       SELECT x.*, ROW_NUMBER() OVER (PARTITION BY x.post_id ORDER BY x.likes DESC, x.created_at) AS rank
       FROM (
         SELECT ${COMMENT_COLS} FROM comments c JOIN users u ON u.id = c.user_id
         WHERE c.post_id IN (${ids.map(() => "?").join(",")})
       ) x
     ) ranked WHERE rank <= ${perPost}
     ORDER BY post_id, likes DESC, created_at`,
    viewerId, ...ids,
  );
  for (const c of rows) {
    if (!byPost.has(c.post_id)) byPost.set(c.post_id, []);
    byPost.get(c.post_id)!.push(c);
  }
  return byPost;
}

export type ProfileStats = {
  posts: number;
  fire_received: number;
  reposts_received: number;
  wins: number;
  losses: number;
  pushes: number;
  rivalries: number;
  teams: number;
};

/** Counts for the profile header. The record covers every Team Rivalry the user plays in. */
export async function profileStats(userId: number, viewerId: number): Promise<ProfileStats> {
  const [row] = await all<ProfileStats>(
    `SELECT
       (SELECT COUNT(*)::int FROM posts WHERE user_id = ?) AS posts,
       (SELECT COUNT(*)::int FROM post_likes l JOIN posts p ON p.id = l.post_id WHERE p.user_id = ?) AS fire_received,
       (SELECT COUNT(*)::int FROM reposts r JOIN posts p ON p.id = r.post_id WHERE p.user_id = ?) AS reposts_received,
       (SELECT COUNT(*)::int FROM bets WHERE user_id = ? AND status = 'won')
         + (SELECT COUNT(*)::int FROM challenges WHERE status = 'settled' AND winner_id = ?) AS wins,
       (SELECT COUNT(*)::int FROM bets WHERE user_id = ? AND status = 'lost')
         + (SELECT COUNT(*)::int FROM challenges WHERE status = 'settled' AND winner_id <> ?
              AND (challenger_id = ? OR opponent_id = ?)) AS losses,
       (SELECT COUNT(*)::int FROM bets WHERE user_id = ? AND status = 'push')
         + (SELECT COUNT(*)::int FROM challenges WHERE status = 'push'
              AND (challenger_id = ? OR opponent_id = ?)) AS pushes,
       (SELECT COUNT(*)::int FROM league_members WHERE user_id = ?) AS rivalries,
       (SELECT COUNT(*)::int FROM team_members tm JOIN teams t ON t.id = tm.team_id
          WHERE tm.user_id = ? AND ${teamVisible("t")}) AS teams`,
    ...Array<number>(14).fill(userId),
    viewerId,
  );
  return row;
}

/** Every comment on a post: most 🔥 first, then oldest. */
export function allComments(postId: number, viewerId: number) {
  return all<FeedComment>(
    `SELECT ${COMMENT_COLS} FROM comments c JOIN users u ON u.id = c.user_id
     WHERE c.post_id = ? ORDER BY likes DESC, c.created_at`,
    viewerId, postId,
  );
}

/** One post with counts and the viewer's 🔥/repost state, if they may see it. */
export async function onePost(postId: number, viewerId: number) {
  const rows = await loadItems(
    `SELECT id AS post_id, created_at AS sort_at, NULL::int AS reposter_id, 'p' AS kind FROM posts WHERE id = ?`,
    [postId],
    viewerId,
    1,
  );
  return rows[0];
}

export const MAX_POST_PHOTOS = 10;

/** A post's photos in order, for both new (images) and older (image) posts. */
export function postImages(p: { image: string | null; images: string | null }): string[] {
  if (p.images) {
    try {
      const list = JSON.parse(p.images);
      if (Array.isArray(list)) return list.filter((u): u is string => typeof u === "string");
    } catch {}
  }
  return p.image ? [p.image] : [];
}
