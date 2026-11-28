import "server-only";
import { all } from "./db";

export type FeedPost = {
  item_key: string;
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
  reposts: number;
  reposted: boolean;
  comment_count: number;
  /** Set when this item is someone's repost. */
  reposter_name: string | null;
  reposter_username: string | null;
};

export type FeedComment = {
  id: number;
  post_id: number;
  username: string;
  display_name: string;
  body: string;
  created_at: number;
};

type Param = string | number | null;

/**
 * Loads posts in the order given by `itemsSql`, which must select
 * (post_id, sort_at, reposter_id, kind). Adds counts and the viewer's like/repost state.
 */
async function loadItems(itemsSql: string, itemsParams: Param[], viewerId: number, limit = 50) {
  return all<FeedPost>(
    `SELECT item.kind || '-' || p.id || '-' || COALESCE(item.reposter_id, 0) AS item_key,
       p.*, u.username, u.display_name,
       ru.display_name AS reposter_name, ru.username AS reposter_username,
       (SELECT COUNT(*)::int FROM post_likes l WHERE l.post_id = p.id) AS likes,
       EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked,
       (SELECT COUNT(*)::int FROM reposts r WHERE r.post_id = p.id) AS reposts,
       EXISTS (SELECT 1 FROM reposts r WHERE r.post_id = p.id AND r.user_id = ?) AS reposted,
       (SELECT COUNT(*)::int FROM comments c WHERE c.post_id = p.id) AS comment_count
     FROM (${itemsSql}) item
     JOIN posts p ON p.id = item.post_id
     JOIN users u ON u.id = p.user_id
     LEFT JOIN users ru ON ru.id = item.reposter_id
     ORDER BY item.sort_at DESC
     LIMIT ${limit}`,
    viewerId, viewerId, ...itemsParams,
  );
}

/** Everyone's posts plus reposts, newest first. */
export function feedPosts(viewerId: number) {
  return loadItems(
    `SELECT id AS post_id, created_at AS sort_at, NULL::int AS reposter_id, 'p' AS kind FROM posts
     UNION ALL
     SELECT post_id, created_at, user_id, 'r' FROM reposts`,
    [],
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

/** Comments for a set of posts, grouped by post id. */
export async function commentsFor(postIds: number[]) {
  const ids = [...new Set(postIds)];
  const byPost = new Map<number, FeedComment[]>();
  if (!ids.length) return byPost;
  const rows = await all<FeedComment>(
    `SELECT c.*, u.username, u.display_name FROM comments c JOIN users u ON u.id = c.user_id
     WHERE c.post_id IN (${ids.map(() => "?").join(",")}) ORDER BY c.created_at`,
    ...ids,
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
  groups: number;
};

/** Counts for the profile header. The record covers every group the user plays in. */
export async function profileStats(userId: number): Promise<ProfileStats> {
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
       (SELECT COUNT(*)::int FROM league_members WHERE user_id = ?) AS groups`,
    userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId, userId,
  );
  return row;
}
