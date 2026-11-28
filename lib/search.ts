import "server-only";
import { all } from "./db";

export type PersonResult = {
  id: number;
  username: string;
  display_name: string;
  avatar: string | null;
  bio: string | null;
  followers: number;
  viewer_follows: boolean;
  follows_viewer: boolean;
};

const PERSON_COLS = `u.id, u.username, u.display_name, u.avatar, u.bio,
  (SELECT COUNT(*)::int FROM follows f WHERE f.followee_id = u.id) AS followers,
  EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followee_id = u.id) AS viewer_follows,
  EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = u.id AND f.followee_id = ?) AS follows_viewer`;

/** People whose username or display name matches, best matches first (exact, then starts-with). */
export function searchPeople(viewerId: number, q: string, limit = 20) {
  const plain = q.replace(/^@/, "").toLowerCase();
  const esc = plain.replace(/[\\%_]/g, (c) => `\\${c}`);
  return all<PersonResult>(
    `SELECT ${PERSON_COLS} FROM users u
     WHERE u.username ILIKE ? OR u.display_name ILIKE ?
     ORDER BY (u.username = ?) DESC,
              (u.username ILIKE ? OR u.display_name ILIKE ?) DESC,
              followers DESC, u.username
     LIMIT ${limit}`,
    viewerId, viewerId, `%${esc}%`, `%${esc}%`, plain, `${esc}%`, `${esc}%`,
  );
}

/** With nothing typed yet: popular people the viewer doesn't follow. */
export function suggestedPeople(viewerId: number, limit = 6) {
  return all<PersonResult>(
    `SELECT ${PERSON_COLS} FROM users u
     WHERE u.id <> ? AND NOT EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.followee_id = u.id)
     ORDER BY followers DESC, u.created_at DESC
     LIMIT ${limit}`,
    viewerId, viewerId, viewerId, viewerId,
  );
}
