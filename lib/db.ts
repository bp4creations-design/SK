import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";

/**
 * Postgres everywhere:
 * - DATABASE_URL set (Supabase): postgres.js over the network.
 * - Not set (local dev): PGlite, an embedded Postgres stored in ./data/pglite.
 *
 * Write SQL with `?` placeholders; they're numbered to $1, $2… here.
 * Timestamps are DOUBLE PRECISION (ms) and aggregates are cast to ::int so every
 * number comes back as a plain JS number from both drivers.
 */

export const DATA_DIR = path.join(process.cwd(), "data");

type Row = Record<string, unknown>;
type Param = string | number | boolean | null;

interface Conn {
  query(text: string, params: Param[]): Promise<{ rows: Row[]; count: number }>;
  exec(text: string): Promise<void>;
  begin<T>(fn: (c: Conn) => Promise<T>): Promise<T>;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at DOUBLE PRECISION NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at DOUBLE PRECISION NOT NULL
);
CREATE TABLE IF NOT EXISTS posts (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  pick TEXT,
  odds INTEGER,
  stake DOUBLE PRECISION,
  payout DOUBLE PRECISION,
  image TEXT,
  verified INTEGER NOT NULL DEFAULT 0,
  bet_ref TEXT UNIQUE,
  created_at DOUBLE PRECISION NOT NULL
);
CREATE TABLE IF NOT EXISTS post_likes (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, user_id)
);
CREATE TABLE IF NOT EXISTS comments (
  id SERIAL PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at DOUBLE PRECISION NOT NULL
);
CREATE TABLE IF NOT EXISTS leagues (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  weekly_bankroll INTEGER NOT NULL DEFAULT 1000,
  created_at DOUBLE PRECISION NOT NULL
);
CREATE TABLE IF NOT EXISTS league_members (
  league_id INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at DOUBLE PRECISION NOT NULL,
  PRIMARY KEY (league_id, user_id)
);
CREATE TABLE IF NOT EXISTS wallets (
  league_id INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week TEXT NOT NULL,
  balance INTEGER NOT NULL,
  PRIMARY KEY (league_id, user_id, week)
);
CREATE TABLE IF NOT EXISTS games (
  id TEXT PRIMARY KEY,
  sport_key TEXT NOT NULL,
  sport_title TEXT NOT NULL,
  commence_time DOUBLE PRECISION NOT NULL,
  home TEXT NOT NULL,
  away TEXT NOT NULL,
  markets TEXT NOT NULL,
  home_score INTEGER,
  away_score INTEGER,
  completed INTEGER NOT NULL DEFAULT 0,
  updated_at DOUBLE PRECISION NOT NULL
);
CREATE TABLE IF NOT EXISTS bets (
  id SERIAL PRIMARY KEY,
  league_id INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week TEXT NOT NULL,
  game_id TEXT NOT NULL REFERENCES games(id),
  market TEXT NOT NULL,
  selection TEXT NOT NULL,
  point DOUBLE PRECISION,
  price INTEGER NOT NULL,
  stake INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  payout INTEGER NOT NULL DEFAULT 0,
  created_at DOUBLE PRECISION NOT NULL,
  settled_at DOUBLE PRECISION
);
CREATE TABLE IF NOT EXISTS challenges (
  id SERIAL PRIMARY KEY,
  league_id INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  week TEXT NOT NULL,
  game_id TEXT NOT NULL REFERENCES games(id),
  market TEXT NOT NULL,
  selection TEXT NOT NULL,
  point DOUBLE PRECISION,
  fair_prob DOUBLE PRECISION NOT NULL,
  challenger_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opponent_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  challenger_stake INTEGER NOT NULL,
  opponent_stake INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  winner_id INTEGER,
  created_at DOUBLE PRECISION NOT NULL,
  settled_at DOUBLE PRECISION
);
CREATE TABLE IF NOT EXISTS reposts (
  post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DOUBLE PRECISION NOT NULL,
  PRIMARY KEY (post_id, user_id)
);
ALTER TABLE post_likes ADD COLUMN IF NOT EXISTS created_at DOUBLE PRECISION;
-- Profile: photo URL, short bio, favorite sports (comma-separated keys), favorite team.
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS fav_sports TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS fav_team TEXT;
CREATE TABLE IF NOT EXISTS teams (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at DOUBLE PRECISION NOT NULL
);
CREATE TABLE IF NOT EXISTS team_members (
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at DOUBLE PRECISION NOT NULL,
  PRIMARY KEY (team_id, user_id)
);
CREATE TABLE IF NOT EXISTS follows (
  follower_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  followee_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DOUBLE PRECISION NOT NULL,
  PRIMARY KEY (follower_id, followee_id),
  CHECK (follower_id <> followee_id)
);
ALTER TABLE posts ADD COLUMN IF NOT EXISTS team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL;
-- escrowed = 1: the challenger's stake was taken when the challenge was sent (the old rule).
-- New challenges take nothing until accepted (0). Older rows get marked once here.
-- A Team Rivalry's own team sub (private to the rivalry's members).
ALTER TABLE teams ADD COLUMN IF NOT EXISTS league_id INTEGER UNIQUE REFERENCES leagues(id) ON DELETE CASCADE;
-- Private teams are hidden from non-members and joined by invite link. Rivalry subs start private.
ALTER TABLE teams ADD COLUMN IF NOT EXISTS is_private INTEGER;
UPDATE teams SET is_private = CASE WHEN league_id IS NOT NULL THEN 1 ELSE 0 END WHERE is_private IS NULL;
ALTER TABLE teams ADD COLUMN IF NOT EXISTS invite_code TEXT UNIQUE;
-- owner | mod | member. Whoever made the team owns it.
ALTER TABLE team_members ADD COLUMN IF NOT EXISTS role TEXT;
UPDATE team_members tm SET role = CASE WHEN tm.user_id = t.created_by THEN 'owner' ELSE 'member' END
  FROM teams t WHERE t.id = tm.team_id AND tm.role IS NULL;
ALTER TABLE challenges ADD COLUMN IF NOT EXISTS escrowed INTEGER;
UPDATE challenges SET escrowed = CASE WHEN status = 'open' THEN 1 ELSE 0 END WHERE escrowed IS NULL;
CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  actor_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  link TEXT,
  created_at DOUBLE PRECISION NOT NULL,
  read_at DOUBLE PRECISION
);
-- A rivalry runs in seasons: back-to-back challenges ("periods") of period_days days each,
-- starting at 12:00 AM Eastern on start_key. Each challenge's wallets/bets use the
-- challenge's first day (YYYY-MM-DD) as their week key. Seasons never overlap.
CREATE TABLE IF NOT EXISTS seasons (
  id SERIAL PRIMARY KEY,
  league_id INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  number INTEGER NOT NULL,
  start_key TEXT NOT NULL,
  period_days INTEGER NOT NULL,
  periods INTEGER NOT NULL,
  bankroll INTEGER NOT NULL,
  created_at DOUBLE PRECISION NOT NULL,
  UNIQUE (league_id, number)
);
-- refill: tokens everyone gets at the start of challenges 2+ (NULL = same as bankroll, the Challenge 1 amount).
-- A mid-season change waits for the next challenge: refill_next applies from challenge index refill_next_from on.
ALTER TABLE seasons ADD COLUMN IF NOT EXISTS refill INTEGER;
ALTER TABLE seasons ADD COLUMN IF NOT EXISTS refill_next INTEGER;
ALTER TABLE seasons ADD COLUMN IF NOT EXISTS refill_next_from INTEGER;
-- How many days before a challenge starts players may bet on its games. -1 = any time;
-- NULL = automatic (any time for 1-day challenges, otherwise once the challenge starts).
ALTER TABLE seasons ADD COLUMN IF NOT EXISTS bet_lead_days INTEGER;
-- Set when the owner ends a season early: it's over from this instant (ms).
ALTER TABLE seasons ADD COLUMN IF NOT EXISTS ended_at DOUBLE PRECISION;
-- Tokens a wallet started its challenge with, so +/- stays right if the bankroll changes later.
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS start_balance INTEGER;
UPDATE wallets w SET start_balance = l.weekly_bankroll FROM leagues l WHERE l.id = w.league_id AND w.start_balance IS NULL;
-- Email for password resets. Only a verified address counts, and each can verify on one account.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at DOUBLE PRECISION;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_verified_email ON users (lower(email)) WHERE email_verified_at IS NOT NULL;
-- One-time links (verify an email, reset a password). Only a SHA-256 of the token is stored.
CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  email TEXT NOT NULL,
  created_at DOUBLE PRECISION NOT NULL,
  expires_at DOUBLE PRECISION NOT NULL,
  used_at DOUBLE PRECISION
);
CREATE INDEX IF NOT EXISTS idx_auth_tokens_user ON auth_tokens(user_id, kind, created_at);
-- All of a post's photos, as a JSON array of URLs in order. posts.image keeps the first one.
ALTER TABLE posts ADD COLUMN IF NOT EXISTS images TEXT;
-- Private rivalries: joining needs the owner's OK. Existing rivalries stay public.
ALTER TABLE leagues ADD COLUMN IF NOT EXISTS is_private INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS league_requests (
  league_id INTEGER NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DOUBLE PRECISION NOT NULL,
  PRIMARY KEY (league_id, user_id)
);
CREATE TABLE IF NOT EXISTS comment_likes (
  comment_id INTEGER NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at DOUBLE PRECISION NOT NULL,
  PRIMARY KEY (comment_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id, created_at);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_bets_game ON bets(game_id, status);
CREATE INDEX IF NOT EXISTS idx_ch_game ON challenges(game_id, status);
CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at);
CREATE INDEX IF NOT EXISTS idx_games_time ON games(commence_time);
CREATE INDEX IF NOT EXISTS idx_posts_user ON posts(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_reposts_user ON reposts(user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_likes_user ON post_likes(user_id);
CREATE INDEX IF NOT EXISTS idx_posts_team ON posts(team_id, created_at);
CREATE INDEX IF NOT EXISTS idx_team_members_user ON team_members(user_id);
CREATE INDEX IF NOT EXISTS idx_follows_followee ON follows(followee_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at);

-- Supabase exposes the public schema through its REST API. Row Level Security
-- with no policies blocks that API entirely; this app connects as the database
-- owner, which bypasses RLS.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE post_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE leagues ENABLE ROW LEVEL SECURITY;
ALTER TABLE league_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE games ENABLE ROW LEVEL SECURITY;
ALTER TABLE bets ENABLE ROW LEVEL SECURITY;
ALTER TABLE challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE reposts ENABLE ROW LEVEL SECURITY;
ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE comment_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE league_requests ENABLE ROW LEVEL SECURITY;
`;

// ------------------------------------------------------------------ drivers

/* eslint-disable @typescript-eslint/no-explicit-any */
function wrapPostgres(sql: any): Conn {
  return {
    async query(text, params) {
      const r = await sql.unsafe(text, params);
      return { rows: [...r] as Row[], count: r.count ?? 0 };
    },
    async exec(text) {
      await sql.unsafe(text);
    },
    begin: (fn) => sql.begin((tx: any) => fn(wrapPostgres(tx))),
  };
}

function wrapPglite(pg: any, isTx = false): Conn {
  return {
    async query(text, params) {
      const r = await pg.query(text, params);
      return { rows: r.rows as Row[], count: r.affectedRows ?? 0 };
    },
    async exec(text) {
      await pg.exec(text);
    },
    begin: (fn) => (isTx ? fn(wrapPglite(pg, true)) : pg.transaction((tx: any) => fn(wrapPglite(tx, true)))),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

async function connect(): Promise<Conn> {
  const url = process.env.DATABASE_URL;
  let conn: Conn;
  if (url) {
    const { default: postgres } = await import("postgres");
    // prepare: false is required by Supabase's transaction pooler (port 6543).
    const sql = postgres(url, { prepare: false, max: 5, idle_timeout: 20, onnotice: () => {} });
    conn = wrapPostgres(sql);
  } else {
    if (process.env.VERCEL) {
      throw new Error(
        "DATABASE_URL is not set. Add your Supabase Transaction pooler connection string in Vercel → Settings → Environment Variables, then redeploy.",
      );
    }
    const { PGlite } = await import("@electric-sql/pglite");
    const { mkdirSync } = await import("node:fs");
    mkdirSync(DATA_DIR, { recursive: true });
    const pg = await PGlite.create(path.join(DATA_DIR, "pglite"));
    conn = wrapPglite(pg);
  }
  await conn.exec(SCHEMA);
  return conn;
}

const g = globalThis as unknown as { __bbconn?: Promise<Conn> };

function getConn() {
  if (!g.__bbconn) {
    g.__bbconn = connect().catch((e) => {
      g.__bbconn = undefined;
      throw e;
    });
  }
  return g.__bbconn;
}

const txStore = new AsyncLocalStorage<Conn>();

async function q(sql: string, params: Param[]) {
  const c = txStore.getStore() ?? (await getConn());
  let i = 0;
  const text = sql.replace(/\?/g, () => `$${++i}`);
  return c.query(text, params);
}

// ------------------------------------------------------------------ helpers

export async function one<T>(sql: string, ...params: Param[]): Promise<T | undefined> {
  return (await q(sql, params)).rows[0] as T | undefined;
}

export async function all<T>(sql: string, ...params: Param[]): Promise<T[]> {
  return (await q(sql, params)).rows as T[];
}

/** Runs a statement; `changes` is the number of rows affected. */
export async function run(sql: string, ...params: Param[]) {
  return { changes: (await q(sql, params)).count };
}

/** Runs fn in one transaction. Queries inside use it automatically; nested calls join it. */
export async function tx<T>(fn: () => Promise<T>): Promise<T> {
  if (txStore.getStore()) return fn();
  const c = await getConn();
  return c.begin((t) => txStore.run(t, fn));
}

export async function getMeta(key: string) {
  return (await one<{ value: string }>("SELECT value FROM meta WHERE key = ?", key))?.value;
}

export async function setMeta(key: string, value: string) {
  await run(
    "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    key,
    value,
  );
}

/**
 * Claims a throttled job: returns true for at most one caller per `everyMs`,
 * even with many servers running at once.
 */
export async function claimEvery(key: string, everyMs: number) {
  const now = Date.now();
  const r = await all(
    `INSERT INTO meta (key, value) VALUES (?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value
     WHERE meta.value::double precision <= ?
     RETURNING key`,
    key,
    String(now),
    now - everyMs,
  );
  return r.length > 0;
}
