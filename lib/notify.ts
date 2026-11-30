import "server-only";
import { all, one, run } from "./db";

export type NotificationType =
  | "follow"
  | "like"
  | "repost"
  | "comment"
  | "comment_like"
  | "challenge_offer"
  | "challenge_open"
  | "challenge_accepted"
  | "challenge_declined"
  | "challenge_cancelled"
  | "challenge_void"
  | "challenge_expired"
  | "challenge_result"
  | "bet_result"
  | "rivalry_join"
  | "rivalry_season"
  | "rivalry_result"
  | "rivalry_request"
  | "rivalry_member"
  | "team_role";

export type Notification = {
  id: number;
  type: NotificationType;
  text: string;
  link: string | null;
  created_at: number;
  read_at: number | null;
  actor_username: string | null;
  actor_name: string | null;
  actor_avatar: string | null;
};

/** Toggle-style events (follow, 🔥, repost) only notify once per actor and target. */
const ONCE: NotificationType[] = ["follow", "like", "repost", "comment_like"];

/**
 * Sends a notification. Skips notifying people about their own actions.
 * `text` is shown after the actor's name when there is an actor.
 */
export async function notify(
  userId: number,
  type: NotificationType,
  text: string,
  opts: { actorId?: number | null; link?: string | null } = {},
) {
  const actorId = opts.actorId ?? null;
  if (actorId !== null && actorId === userId) return;
  const link = opts.link ?? null;
  if (ONCE.includes(type)) {
    await run(
      `INSERT INTO notifications (user_id, type, actor_id, text, link, created_at)
       SELECT ?, ?, ?, ?, ?, ?
       WHERE NOT EXISTS (SELECT 1 FROM notifications WHERE user_id = ? AND type = ? AND actor_id = ? AND text = ?)`,
      userId, type, actorId, text, link, Date.now(), userId, type, actorId, text,
    );
    return;
  }
  await run(
    "INSERT INTO notifications (user_id, type, actor_id, text, link, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    userId, type, actorId, text, link, Date.now(),
  );
}

/** Notifies everyone in a rivalry except `exceptUserId`. */
export async function notifyRivalry(
  leagueId: number,
  exceptUserId: number,
  type: NotificationType,
  text: string,
  opts: { actorId?: number | null; link?: string | null } = {},
) {
  const members = await all<{ user_id: number }>(
    "SELECT user_id FROM league_members WHERE league_id = ? AND user_id <> ?",
    leagueId, exceptUserId,
  );
  for (const m of members) await notify(m.user_id, type, text, opts);
}

export async function unreadCount(userId: number) {
  return (await one<{ n: number }>(
    "SELECT COUNT(*)::int AS n FROM notifications WHERE user_id = ? AND read_at IS NULL",
    userId,
  ))?.n ?? 0;
}

export function listNotifications(userId: number, limit = 60) {
  return all<Notification>(
    `SELECT n.id, n.type, n.text, n.link, n.created_at, n.read_at,
       u.username AS actor_username, u.display_name AS actor_name, u.avatar AS actor_avatar
     FROM notifications n LEFT JOIN users u ON u.id = n.actor_id
     WHERE n.user_id = ? ORDER BY n.created_at DESC LIMIT ${limit}`,
    userId,
  );
}

export async function markAllRead(userId: number) {
  await run("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL", Date.now(), userId);
}
