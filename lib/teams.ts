import "server-only";
import { all, one } from "./db";

export type Team = {
  id: number;
  slug: string;
  name: string;
  description: string;
  created_by: number | null;
  created_at: number;
  member_count: number;
  post_count: number;
  joined: boolean;
};

export const TEAM_SLUG = /^[a-z0-9_]{3,21}$/;

const TEAM_COLUMNS = `t.*,
  (SELECT COUNT(*)::int FROM team_members m WHERE m.team_id = t.id) AS member_count,
  (SELECT COUNT(*)::int FROM posts p WHERE p.team_id = t.id) AS post_count,
  EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = t.id AND m.user_id = ?) AS joined`;

export function teamBySlug(slug: string, viewerId: number) {
  return one<Team>(`SELECT ${TEAM_COLUMNS} FROM teams t WHERE t.slug = ?`, viewerId, slug.toLowerCase());
}

/** Teams a user belongs to, most recently joined first. */
export function teamsOf(userId: number, viewerId: number) {
  return all<Team>(
    `SELECT ${TEAM_COLUMNS} FROM teams t JOIN team_members tm ON tm.team_id = t.id
     WHERE tm.user_id = ? ORDER BY tm.joined_at DESC`,
    viewerId, userId,
  );
}

/** Teams the viewer hasn't joined, biggest first, optionally filtered by a search term. */
export function discoverTeams(viewerId: number, q: string) {
  const term = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return all<Team>(
    `SELECT * FROM (SELECT ${TEAM_COLUMNS} FROM teams t
       WHERE (? = '' OR t.name ILIKE ? OR t.slug ILIKE ? OR t.description ILIKE ?)) x
     WHERE NOT x.joined OR ? <> ''
     ORDER BY x.member_count DESC, x.created_at DESC LIMIT 30`,
    viewerId, q, term, term, term, q,
  );
}

export function teamMembers(teamId: number, limit = 24) {
  return all<{ username: string; display_name: string }>(
    `SELECT u.username, u.display_name FROM team_members m JOIN users u ON u.id = m.user_id
     WHERE m.team_id = ? ORDER BY m.joined_at LIMIT ${limit}`,
    teamId,
  );
}

export async function isTeamMember(teamId: number, userId: number) {
  return !!(await one("SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?", teamId, userId));
}

// ------------------------------------------------------------------ follows

export async function followInfo(userId: number, viewerId: number) {
  return (await one<{ followers: number; following: number; viewer_follows: boolean; follows_viewer: boolean }>(
    `SELECT
       (SELECT COUNT(*)::int FROM follows WHERE followee_id = ?) AS followers,
       (SELECT COUNT(*)::int FROM follows WHERE follower_id = ?) AS following,
       EXISTS (SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = ?) AS viewer_follows,
       EXISTS (SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = ?) AS follows_viewer`,
    userId, userId, viewerId, userId, userId, viewerId,
  ))!;
}

/** People a user follows, or people following them. */
export function followList(userId: number, which: "followers" | "following") {
  const [match, show] = which === "followers" ? ["followee_id", "follower_id"] : ["follower_id", "followee_id"];
  return all<{ username: string; display_name: string }>(
    `SELECT u.username, u.display_name FROM follows f JOIN users u ON u.id = f.${show}
     WHERE f.${match} = ? ORDER BY f.created_at DESC LIMIT 200`,
    userId,
  );
}
