import "server-only";
import crypto from "node:crypto";
import { all, one, run } from "./db";

export type TeamRole = "owner" | "mod" | "member";

export type Team = {
  id: number;
  slug: string;
  name: string;
  description: string;
  created_by: number | null;
  created_at: number;
  member_count: number;
  post_count: number;
  /** The viewer's role in this team, or null if they're not in it. */
  my_role: TeamRole | null;
  joined: boolean;
  /** 1 = hidden from non-members, joined by invite link (or by being in the rivalry). */
  is_private: number;
  invite_code: string | null;
  /** Set when this is a Team Rivalry's own sub. */
  league_id: number | null;
};

export const TEAM_SLUG = /^[a-z0-9_]{3,21}$/;
export const isMod = (role: TeamRole | null | undefined) => role === "owner" || role === "mod";

const TEAM_COLUMNS = `t.*,
  (SELECT COUNT(*)::int FROM team_members m WHERE m.team_id = t.id) AS member_count,
  (SELECT COUNT(*)::int FROM posts p WHERE p.team_id = t.id) AS post_count,
  (SELECT m.role FROM team_members m WHERE m.team_id = t.id AND m.user_id = ?) AS my_role`;

const withJoined = (t: Omit<Team, "joined">): Team => ({ ...t, joined: t.my_role !== null });

/**
 * SQL condition taking one `?` (the viewer's id): true when the viewer may see the team.
 * Public teams are visible to all; private ones to their members and, for a rivalry's
 * sub, to that rivalry's members.
 */
export const teamVisible = (alias: string) =>
  `EXISTS (SELECT 1 FROM (SELECT ?::int AS v) vw WHERE ${alias}.is_private = 0
     OR EXISTS (SELECT 1 FROM team_members tmv WHERE tmv.team_id = ${alias}.id AND tmv.user_id = vw.v)
     OR EXISTS (SELECT 1 FROM league_members lmv WHERE lmv.league_id = ${alias}.league_id AND lmv.user_id = vw.v))`;

/**
 * SQL condition taking one `?` (the user's id): true when they can join with the Join
 * button. Private teams need the invite link, except rivalry members joining their sub.
 */
export const teamJoinable = (alias: string) =>
  `(${alias}.is_private = 0 OR EXISTS (SELECT 1 FROM league_members lmj
     WHERE lmj.league_id = ${alias}.league_id AND lmj.user_id = ?))`;

export async function teamBySlug(slug: string, viewerId: number) {
  const t = await one<Omit<Team, "joined">>(
    `SELECT ${TEAM_COLUMNS} FROM teams t WHERE t.slug = ? AND ${teamVisible("t")}`,
    viewerId, slug.toLowerCase(), viewerId,
  );
  return t ? withJoined(t) : undefined;
}

/** Teams a user belongs to (that the viewer may see), most recently joined first. */
export async function teamsOf(userId: number, viewerId: number) {
  const rows = await all<Omit<Team, "joined">>(
    `SELECT ${TEAM_COLUMNS} FROM teams t JOIN team_members tm ON tm.team_id = t.id
     WHERE tm.user_id = ? AND ${teamVisible("t")} ORDER BY tm.joined_at DESC`,
    viewerId, userId, viewerId,
  );
  return rows.map(withJoined);
}

/** Visible teams the viewer hasn't joined, biggest first, optionally filtered by a search term. */
export async function discoverTeams(viewerId: number, q: string) {
  const term = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = await all<Omit<Team, "joined">>(
    `SELECT * FROM (SELECT ${TEAM_COLUMNS} FROM teams t
       WHERE (? = '' OR t.name ILIKE ? OR t.slug ILIKE ? OR t.description ILIKE ?) AND ${teamVisible("t")}) x
     WHERE x.my_role IS NULL OR ? <> ''
     ORDER BY x.member_count DESC, x.created_at DESC LIMIT 30`,
    viewerId, q, term, term, term, viewerId, q,
  );
  return rows.map(withJoined);
}

export function teamMembers(teamId: number, limit = 60) {
  return all<{ id: number; username: string; display_name: string; role: TeamRole }>(
    `SELECT u.id, u.username, u.display_name, m.role FROM team_members m JOIN users u ON u.id = m.user_id
     WHERE m.team_id = ?
     ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'mod' THEN 1 ELSE 2 END, m.joined_at
     LIMIT ${limit}`,
    teamId,
  );
}

export async function isTeamMember(teamId: number, userId: number) {
  return !!(await one("SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ?", teamId, userId));
}

export async function roleIn(teamId: number, userId: number) {
  return (await one<{ role: TeamRole }>(
    "SELECT role FROM team_members WHERE team_id = ? AND user_id = ?",
    teamId, userId,
  ))?.role ?? null;
}

/** Makes sure a team with members always has an owner (after the owner leaves). */
export async function ensureTeamOwner(teamId: number) {
  const hasOwner = await one("SELECT 1 FROM team_members WHERE team_id = ? AND role = 'owner'", teamId);
  if (hasOwner) return;
  await run(
    `UPDATE team_members SET role = 'owner' WHERE team_id = ? AND user_id = (
       SELECT user_id FROM team_members WHERE team_id = ?
       ORDER BY CASE role WHEN 'mod' THEN 0 ELSE 1 END, joined_at LIMIT 1)`,
    teamId, teamId,
  );
}

function newCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.randomBytes(8), (b) => alphabet[b % alphabet.length]).join("");
}

/** The team's invite code, creating one the first time it's needed. */
export async function ensureTeamInvite(teamId: number) {
  for (let i = 0; i < 5; i++) {
    const existing = await one<{ invite_code: string | null }>("SELECT invite_code FROM teams WHERE id = ?", teamId);
    if (existing?.invite_code) return existing.invite_code;
    const code = newCode();
    await run(
      `UPDATE teams SET invite_code = ? WHERE id = ? AND invite_code IS NULL
       AND NOT EXISTS (SELECT 1 FROM teams WHERE invite_code = ?)`,
      code, teamId, code,
    );
  }
  throw new Error("Couldn't create an invite code");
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
 * Creates a Team Rivalry's private sub (t/<name>) and adds everyone already in the
 * rivalry; the rivalry's creator owns it. Does nothing if it exists. Returns the handle.
 */
export async function createLeagueTeam(league: { id: number; name: string; owner_id: number }) {
  const existing = await one<{ slug: string }>("SELECT slug FROM teams WHERE league_id = ?", league.id);
  if (existing) return existing.slug;
  const base = slugify(league.name);
  for (let i = 1; i < 100; i++) {
    const slug = i === 1 ? base : `${base}_${i}`;
    const team = await one<{ id: number }>(
      `INSERT INTO teams (slug, name, description, created_by, league_id, is_private, created_at)
       VALUES (?, ?, ?, ?, ?, 1, ?) ON CONFLICT DO NOTHING RETURNING id`,
      slug, league.name, "Members-only sub for this Team Rivalry: trash talk, picks and receipts.",
      league.owner_id, league.id, Date.now(),
    );
    if (team) {
      await run(
        `INSERT INTO team_members (team_id, user_id, joined_at, role)
         SELECT ?, user_id, joined_at, CASE WHEN user_id = ? THEN 'owner' ELSE 'member' END
         FROM league_members WHERE league_id = ?
         ON CONFLICT DO NOTHING`,
        team.id, league.owner_id, league.id,
      );
      await ensureTeamOwner(team.id);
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
  return all<{ username: string; display_name: string; avatar: string | null; bio: string | null }>(
    `SELECT u.username, u.display_name, u.avatar, u.bio FROM follows f JOIN users u ON u.id = f.${show}
     WHERE f.${match} = ? ORDER BY f.created_at DESC LIMIT 200`,
    userId,
  );
}
