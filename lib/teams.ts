import "server-only";
import { all, one, run } from "./db";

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
  /** Set when this is a Team Rivalry's own sub (private to the rivalry's members). */
  league_id: number | null;
};

export const TEAM_SLUG = /^[a-z0-9_]{3,21}$/;

const TEAM_COLUMNS = `t.*,
  (SELECT COUNT(*)::int FROM team_members m WHERE m.team_id = t.id) AS member_count,
  (SELECT COUNT(*)::int FROM posts p WHERE p.team_id = t.id) AS post_count,
  EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = t.id AND m.user_id = ?) AS joined`;

/**
 * SQL condition (one `?` = viewer id): public teams, or a rivalry sub the viewer's
 * rivalry membership lets them see. `alias` is the teams table alias.
 */
export const teamVisible = (alias: string) =>
  `(${alias}.league_id IS NULL OR EXISTS (SELECT 1 FROM league_members lm
     WHERE lm.league_id = ${alias}.league_id AND lm.user_id = ?))`;

export function teamBySlug(slug: string, viewerId: number) {
  return one<Team>(
    `SELECT ${TEAM_COLUMNS} FROM teams t WHERE t.slug = ? AND ${teamVisible("t")}`,
    viewerId, slug.toLowerCase(), viewerId,
  );
}

/** Teams a user belongs to (that the viewer may see), most recently joined first. */
export function teamsOf(userId: number, viewerId: number) {
  return all<Team>(
    `SELECT ${TEAM_COLUMNS} FROM teams t JOIN team_members tm ON tm.team_id = t.id
     WHERE tm.user_id = ? AND ${teamVisible("t")} ORDER BY tm.joined_at DESC`,
    viewerId, userId, viewerId,
  );
}

/** Teams the viewer hasn't joined, biggest first, optionally filtered by a search term. */
export function discoverTeams(viewerId: number, q: string) {
  const term = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  return all<Team>(
    `SELECT * FROM (SELECT ${TEAM_COLUMNS} FROM teams t
       WHERE (? = '' OR t.name ILIKE ? OR t.slug ILIKE ? OR t.description ILIKE ?) AND ${teamVisible("t")}) x
     WHERE NOT x.joined OR ? <> ''
     ORDER BY x.member_count DESC, x.created_at DESC LIMIT 30`,
    viewerId, q, term, term, term, viewerId, q,
  );
}

// ------------------------------------------------------------------ rivalry subs

function slugify(name: string) {
  const s = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 17)
    .replace(/_+$/, "");
  return s.length >= 3 ? s : "rivalry";
}

/**
 * Creates a Team Rivalry's sub (t/<name>) and adds everyone already in the rivalry.
 * Does nothing if it already has one. Returns the sub's handle.
 */
export async function createLeagueTeam(league: { id: number; name: string; owner_id: number }) {
  const existing = await one<{ slug: string }>("SELECT slug FROM teams WHERE league_id = ?", league.id);
  if (existing) return existing.slug;
  const base = slugify(league.name);
  for (let i = 1; i < 100; i++) {
    const slug = i === 1 ? base : `${base}_${i}`;
    const team = await one<{ id: number }>(
      `INSERT INTO teams (slug, name, description, created_by, league_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id`,
      slug, league.name, "Members-only sub for this Team Rivalry: trash talk, picks and receipts.", league.owner_id, league.id, Date.now(),
    );
    if (team) {
      await run(
        `INSERT INTO team_members (team_id, user_id, joined_at)
         SELECT ?, user_id, joined_at FROM league_members WHERE league_id = ?
         ON CONFLICT DO NOTHING`,
        team.id, league.id,
      );
      return slug;
    }
    // Lost a race to create this rivalry's sub: use the winner's.
    const raced = await one<{ slug: string }>("SELECT slug FROM teams WHERE league_id = ?", league.id);
    if (raced) return raced.slug;
  }
  throw new Error("Couldn't pick a handle for the rivalry's team");
}

/** Backfills subs for any of the user's rivalries made before rivalry subs existed. */
export async function ensureLeagueTeams(userId: number) {
  const missing = await all<{ id: number; name: string; owner_id: number }>(
    `SELECT l.id, l.name, l.owner_id FROM leagues l JOIN league_members m ON m.league_id = l.id
     WHERE m.user_id = ? AND NOT EXISTS (SELECT 1 FROM teams t WHERE t.league_id = l.id)`,
    userId,
  );
  for (const l of missing) await createLeagueTeam(l);
}

export async function leagueTeamSlug(leagueId: number) {
  return (await one<{ slug: string }>("SELECT slug FROM teams WHERE league_id = ?", leagueId))?.slug ?? null;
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
