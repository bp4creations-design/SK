import "server-only";
import { all, one, run, tx } from "./db";
import { addDays, dayKey, daysBetween, dayStarts, shortDate, weekKey } from "./week";

export type League = {
  id: number;
  name: string;
  invite_code: string;
  owner_id: number;
  /** Mirrors the current season's bankroll, for list pages. */
  weekly_bankroll: number;
  /** 1 = joining needs the owner's approval. */
  is_private: number;
};

export type Member = { id: number; username: string; display_name: string };

export function getLeague(id: number) {
  if (!Number.isInteger(id)) return Promise.resolve(undefined);
  return one<League>("SELECT * FROM leagues WHERE id = ?", id);
}

export async function isMember(leagueId: number, userId: number) {
  return !!(await one("SELECT 1 FROM league_members WHERE league_id = ? AND user_id = ?", leagueId, userId));
}

export function members(leagueId: number) {
  return all<Member>(
    `SELECT u.id, u.username, u.display_name FROM league_members m
     JOIN users u ON u.id = m.user_id WHERE m.league_id = ? ORDER BY u.display_name`,
    leagueId,
  );
}

export function myLeagues(userId: number) {
  return all<League & { member_count: number; period_days: number | null }>(
    `SELECT l.*, (SELECT COUNT(*)::int FROM league_members x WHERE x.league_id = l.id) AS member_count,
       (SELECT s.period_days FROM seasons s WHERE s.league_id = l.id ORDER BY s.number DESC LIMIT 1) AS period_days
     FROM leagues l JOIN league_members m ON m.league_id = l.id
     WHERE m.user_id = ? ORDER BY l.created_at DESC`,
    userId,
  );
}

// ------------------------------------------------------------------ seasons

export type Season = {
  id: number;
  league_id: number;
  number: number;
  start_key: string;
  period_days: number;
  periods: number;
  /** Tokens everyone starts Challenge 1 with. */
  bankroll: number;
  /** Tokens handed out at the start of each later challenge; null = same as bankroll. */
  refill: number | null;
  /** A mid-season change to refill, waiting for challenge index refill_next_from. */
  refill_next: number | null;
  refill_next_from: number | null;
  /** Days before a challenge starts that its games open for betting. -1 = any time, null = automatic. */
  bet_lead_days: number | null;
  /** When the owner ended it early (ms), else null. */
  ended_at: number | null;
};

export { BET_LEAD_OPTIONS } from "./season-options";

/** The setting with "automatic" resolved: -1 (any time) or a number of days. */
export function betLeadDays(s: Pick<Season, "bet_lead_days" | "period_days">) {
  return s.bet_lead_days ?? (s.period_days === 1 ? -1 : 0);
}

/** When challenge i opens for betting (ms). */
export function bettingOpensAt(s: Season, i: number) {
  const lead = betLeadDays(s);
  return lead < 0 ? -Infinity : dayStarts(addDays(periodKey(s, i), -lead));
}

/** Which challenge an instant (a game's start) falls in, or null if outside the season. */
export function challengeIndexAt(s: Season, t: number) {
  const days = daysBetween(s.start_key, dayKey(t));
  if (days < 0) return null;
  const i = Math.floor(days / s.period_days);
  return i < s.periods ? i : null;
}

/** Challenges you can bet on right now: not over yet, and open per the betting setting. */
export function openChallenges(s: Season, now = Date.now()) {
  const out: number[] = [];
  for (let i = 0; i < s.periods; i++) {
    if (dayStarts(periodKey(s, i + 1)) <= now) continue;
    if (bettingOpensAt(s, i) > now) break;
    out.push(i);
  }
  return out;
}

/** Tokens everyone starts challenge i (0-based) with. */
export function challengeTokens(s: Season, i: number) {
  if (i <= 0) return s.bankroll;
  if (s.refill_next !== null && s.refill_next_from !== null && i >= s.refill_next_from) return s.refill_next;
  return s.refill ?? s.bankroll;
}

export const SEASON_LIMITS = {
  periodDays: [1, 2, 3, 4, 5, 7, 10, 14, 21, 28],
  maxPeriods: 52,
  minBankroll: 100,
  maxBankroll: 1_000_000,
  /** How far ahead a season can be scheduled. */
  maxLeadDays: 120,
};

export function periodKey(s: Pick<Season, "start_key" | "period_days">, i: number) {
  return addDays(s.start_key, i * s.period_days);
}

/** The first day after the season (exclusive end key). */
export function seasonEndKey(s: Pick<Season, "start_key" | "period_days" | "periods">) {
  return periodKey(s, s.periods);
}

/** "Week 3", "Day 3" or "Challenge 3". */
export function periodName(s: Pick<Season, "period_days">, i: number) {
  return `${s.period_days === 7 ? "Week" : s.period_days === 1 ? "Day" : "Challenge"} ${i + 1}`;
}

/** "day", "week", "2 weeks", "3 days". */
export function lengthLabel(days: number) {
  if (days === 1) return "day";
  if (days === 7) return "week";
  if (days % 7 === 0) return `${days / 7} weeks`;
  return `${days} days`;
}

export function periodRange(s: Season, i: number) {
  const first = periodKey(s, i);
  const last = addDays(first, s.period_days - 1);
  return first === last ? shortDate(first) : `${shortDate(first)} – ${shortDate(last)}`;
}

export type SeasonState = {
  status: "upcoming" | "active" | "over";
  /** Index of the current challenge (clamped to the season). */
  index: number;
  /** Week key of the live challenge; null unless active. */
  key: string | null;
  /** Active: when the live challenge ends. Upcoming: when the season starts. Over: when it ended. */
  endsAt: number;
  seasonStartsAt: number;
  seasonEndsAt: number;
};

export function seasonState(s: Season, now = Date.now()): SeasonState {
  if (s.ended_at !== null && s.ended_at <= now) {
    const at = s.ended_at;
    return { status: "over", index: s.periods - 1, key: null, endsAt: at, seasonStartsAt: dayStarts(s.start_key), seasonEndsAt: at };
  }
  const days = daysBetween(s.start_key, dayKey(now));
  const seasonStartsAt = dayStarts(s.start_key);
  const seasonEndsAt = dayStarts(seasonEndKey(s));
  if (days < 0) return { status: "upcoming", index: 0, key: null, endsAt: seasonStartsAt, seasonStartsAt, seasonEndsAt };
  const idx = Math.floor(days / s.period_days);
  if (idx >= s.periods) {
    return { status: "over", index: s.periods - 1, key: null, endsAt: seasonEndsAt, seasonStartsAt, seasonEndsAt };
  }
  return {
    status: "active",
    index: idx,
    key: periodKey(s, idx),
    endsAt: dayStarts(periodKey(s, idx + 1)),
    seasonStartsAt,
    seasonEndsAt,
  };
}

export function listSeasons(leagueId: number) {
  return all<Season>("SELECT * FROM seasons WHERE league_id = ? ORDER BY number DESC", leagueId);
}

/**
 * The rivalry's latest season. Rivalries from before seasons existed get one made
 * from their history: weekly challenges from their first week, at least 12 weeks long.
 */
export async function currentSeason(league: League): Promise<Season> {
  const s = await one<Season>("SELECT * FROM seasons WHERE league_id = ? ORDER BY number DESC LIMIT 1", league.id);
  if (s) {
    await repairStrayKeys(s);
    return s;
  }
  const first = await one<{ week: string | null; created_at: number }>(
    `SELECT (SELECT MIN(week) FROM wallets WHERE league_id = l.id) AS week, l.created_at FROM leagues l WHERE l.id = ?`,
    league.id,
  );
  const start = first?.week ?? weekKey(first?.created_at ?? Date.now());
  const elapsed = Math.floor(daysBetween(start, dayKey()) / 7);
  await run(
    `INSERT INTO seasons (league_id, number, start_key, period_days, periods, bankroll, created_at)
     VALUES (?, 1, ?, 7, ?, ?, ?) ON CONFLICT DO NOTHING`,
    league.id, start, Math.min(SEASON_LIMITS.maxPeriods, Math.max(12, elapsed + 1)), league.weekly_bankroll, Date.now(),
  );
  return (await one<Season>("SELECT * FROM seasons WHERE league_id = ? ORDER BY number DESC LIMIT 1", league.id))!;
}

/** The latest season, its state, and the live challenge's key (null if none is running). */
export async function liveChallenge(league: League, now = Date.now()) {
  const season = await currentSeason(league);
  const state = seasonState(season, now);
  return { season, state, key: state.key };
}

// ------------------------------------------------------------------ wallets

/** A challenge's balance, creating the wallet with a fresh bankroll if needed. */
export async function ensureWallet(leagueId: number, userId: number, week: string, bankroll: number) {
  await run(
    `INSERT INTO wallets (league_id, user_id, week, balance, start_balance) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT DO NOTHING`,
    leagueId, userId, week, bankroll, bankroll,
  );
  const w = await one<{ balance: number }>(
    "SELECT balance FROM wallets WHERE league_id = ? AND user_id = ? AND week = ?",
    leagueId, userId, week,
  );
  return w!.balance;
}

/** Atomically takes tokens out of a wallet; returns false if the balance is too low. */
export async function debit(leagueId: number, userId: number, week: string, amount: number) {
  const r = await run(
    `UPDATE wallets SET balance = balance - ?
     WHERE league_id = ? AND user_id = ? AND week = ? AND balance >= ?`,
    amount, leagueId, userId, week, amount,
  );
  return r.changes === 1;
}

export async function credit(leagueId: number, userId: number, week: string, amount: number) {
  await run(
    "UPDATE wallets SET balance = balance + ? WHERE league_id = ? AND user_id = ? AND week = ?",
    amount, leagueId, userId, week,
  );
}

// ------------------------------------------------------------------ standings

export type Standing = Member & {
  balance: number;
  at_risk: number;
  profit: number;
  record: string;
};

/** One challenge's table, computed in one query. */
export async function standings(league: League, week: string, bankroll: number): Promise<Standing[]> {
  const rows = await all<Member & {
    balance: number | null; start_balance: number | null; bets_risk: number; ch_risk: number; w: number; l: number; p: number;
  }>(
    `WITH results AS (
       SELECT user_id, status FROM bets WHERE league_id = ? AND week = ? AND status IN ('won','lost','push')
       UNION ALL
       SELECT x.uid, CASE WHEN c.status = 'push' THEN 'push' WHEN c.winner_id = x.uid THEN 'won' ELSE 'lost' END
       FROM challenges c
       CROSS JOIN LATERAL (VALUES (c.challenger_id), (c.opponent_id)) AS x(uid)
       WHERE c.league_id = ? AND c.week = ? AND c.status IN ('settled','push')
     )
     SELECT u.id, u.username, u.display_name, w.balance, w.start_balance,
       (SELECT COALESCE(SUM(stake),0)::int FROM bets b
          WHERE b.league_id = m.league_id AND b.user_id = u.id AND b.week = ? AND b.status = 'pending') AS bets_risk,
       (SELECT COALESCE(SUM(CASE WHEN c.challenger_id = u.id THEN c.challenger_stake ELSE c.opponent_stake END),0)::int
          FROM challenges c WHERE c.league_id = m.league_id AND c.week = ?
          AND (c.challenger_id = u.id AND (c.status = 'accepted' OR c.status = 'open' AND c.escrowed = 1)
               OR c.opponent_id = u.id AND c.status = 'accepted')) AS ch_risk,
       (SELECT COUNT(*)::int FROM results r WHERE r.user_id = u.id AND r.status = 'won') AS w,
       (SELECT COUNT(*)::int FROM results r WHERE r.user_id = u.id AND r.status = 'lost') AS l,
       (SELECT COUNT(*)::int FROM results r WHERE r.user_id = u.id AND r.status = 'push') AS p
     FROM league_members m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN wallets w ON w.league_id = m.league_id AND w.user_id = u.id AND w.week = ?
     WHERE m.league_id = ?`,
    league.id, week, league.id, week, week, week, week, league.id,
  );
  return rows
    .map((r) => {
      const balance = r.balance ?? bankroll;
      const atRisk = r.bets_risk + r.ch_risk;
      return {
        id: r.id,
        username: r.username,
        display_name: r.display_name,
        balance,
        at_risk: atRisk,
        profit: balance + atRisk - (r.start_balance ?? bankroll),
        record: `${r.w}-${r.l}${r.p ? `-${r.p}` : ""}`,
      };
    })
    .sort((a, b) => b.balance + b.at_risk - (a.balance + a.at_risk));
}

export type ChallengeResult = {
  week: string;
  winners: { week: string; user_id: number; username: string; display_name: string; balance: number }[];
};

/** Winner of each challenge keyed in [from, to): most tokens. Ties share the win. */
export async function challengeWinners(leagueId: number, from: string, to: string): Promise<ChallengeResult[]> {
  const rows = await all<{ week: string; user_id: number; username: string; display_name: string; balance: number }>(
    `SELECT w.week, w.user_id, u.username, u.display_name, w.balance
     FROM wallets w JOIN users u ON u.id = w.user_id
     WHERE w.league_id = ? AND w.week >= ? AND w.week < ?
       AND w.balance = (SELECT MAX(balance) FROM wallets x WHERE x.league_id = w.league_id AND x.week = w.week)
     ORDER BY w.week DESC, u.display_name`,
    leagueId, from, to,
  );
  const weeks = new Map<string, ChallengeResult>();
  for (const r of rows) {
    if (!weeks.has(r.week)) weeks.set(r.week, { week: r.week, winners: [] });
    weeks.get(r.week)!.winners.push(r);
  }
  return [...weeks.values()];
}

/** Key range [from, to) of this season's challenges that are over. */
export function finishedRange(s: Season, state: SeasonState): [string, string] {
  if (state.status === "upcoming") return [s.start_key, s.start_key];
  return [s.start_key, state.key ?? seasonEndKey(s)];
}

export type SeasonRow = Member & {
  /** Net tokens won across the season's challenges, counting tokens still in play. */
  net: number;
  in_play: number;
  crowns: number;
  played: number;
  best: number | null;
};

/** Cumulative season table: everyone's net winnings summed over every challenge this season. */
export async function seasonLeaderboard(league: League, s: Season, state: SeasonState): Promise<SeasonRow[]> {
  const from = s.start_key;
  const to = seasonEndKey(s);
  const rows = await all<Member & { net: number; played: number; best: number | null; in_play: number }>(
    `SELECT u.id, u.username, u.display_name,
       COALESCE(SUM(w.balance - w.start_balance), 0)::int AS net,
       COUNT(w.week)::int AS played,
       MAX(w.balance - w.start_balance)::int AS best,
       ((SELECT COALESCE(SUM(stake),0) FROM bets b
          WHERE b.league_id = m.league_id AND b.user_id = u.id AND b.week >= ? AND b.week < ? AND b.status = 'pending')
        + (SELECT COALESCE(SUM(CASE WHEN c.challenger_id = u.id THEN c.challenger_stake ELSE c.opponent_stake END),0)
          FROM challenges c WHERE c.league_id = m.league_id AND c.week >= ? AND c.week < ?
          AND (c.challenger_id = u.id AND (c.status = 'accepted' OR c.status = 'open' AND c.escrowed = 1)
               OR c.opponent_id = u.id AND c.status = 'accepted')))::int AS in_play
     FROM league_members m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN wallets w ON w.league_id = m.league_id AND w.user_id = u.id AND w.week >= ? AND w.week < ?
     WHERE m.league_id = ?
     GROUP BY u.id, u.username, u.display_name, m.league_id`,
    from, to, from, to, from, to, league.id,
  );
  const [doneFrom, doneTo] = finishedRange(s, state);
  const crowns = new Map<number, number>();
  for (const r of await challengeWinners(league.id, doneFrom, doneTo)) {
    for (const w of r.winners) crowns.set(w.user_id, (crowns.get(w.user_id) ?? 0) + 1);
  }
  return rows
    .map((r) => ({ ...r, net: r.net + r.in_play, crowns: crowns.get(r.id) ?? 0 }))
    .sort((a, b) => b.net - a.net || b.crowns - a.crowns || a.display_name.localeCompare(b.display_name));
}

/** Champions of finished seasons, newest first. */
export async function pastChampions(league: League, now = Date.now()) {
  const out: { season: Season; champion: SeasonRow | undefined }[] = [];
  for (const s of await listSeasons(league.id)) {
    const state = seasonState(s, now);
    if (state.status !== "over") continue;
    const table = await seasonLeaderboard(league, s, state);
    out.push({ season: s, champion: table.find((r) => r.played > 0) });
  }
  return out;
}

/** "1-day", "3-day", "1-week", "2-week". */
export function lengthAdj(days: number) {
  if (days % 7 === 0) return `${days / 7}-week`;
  return `${days}-day`;
}

/** "1 day", "3 days", "1 week", "2 weeks". */
export function durationText(days: number) {
  const [n, unit] = days % 7 === 0 ? [days / 7, "week"] : [days, "day"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

/**
 * "1,000 tokens per 3-day challenge", or "1,000 tokens to start, then 500 each new
 * challenge", plus any change waiting for a later challenge.
 */
export function tokensSummary(s: Season) {
  const later = s.refill ?? s.bankroll;
  let text = later === s.bankroll
    ? `${s.bankroll.toLocaleString()} tokens per ${lengthAdj(s.period_days)} challenge`
    : `${s.bankroll.toLocaleString()} tokens to start, then ${later.toLocaleString()} each new ${lengthAdj(s.period_days)} challenge`;
  if (s.refill_next !== null && s.refill_next_from !== null && s.refill_next_from < s.periods && s.refill_next !== later) {
    text += ` (${s.refill_next.toLocaleString()} from ${periodName(s, s.refill_next_from)} on)`;
  }
  return text;
}

// ------------------------------------------------------------------ date-change safety

/** Whether anyone has a bet or a live/finished head-to-head in this season yet. */
export async function seasonHasAction(s: Season) {
  const end = seasonEndKey(s);
  return !!(await one(
    `SELECT 1 WHERE EXISTS (SELECT 1 FROM bets WHERE league_id = ? AND week >= ? AND week < ?)
        OR EXISTS (SELECT 1 FROM challenges WHERE league_id = ? AND week >= ? AND week < ?
                   AND status NOT IN ('cancelled', 'declined', 'void'))`,
    s.league_id, s.start_key, end, s.league_id, s.start_key, end,
  ));
}

/**
 * Tokens and bets are filed under their challenge's first day. If a season's dates changed
 * after bets were in (older versions allowed it), some were left under a day that no longer
 * starts a challenge. This moves them onto the challenge that day now belongs to, merging
 * each player's stack: the new stack takes on the old stack's wins and losses.
 */
async function repairStrayKeys(s: Season) {
  const end = seasonEndKey(s);
  const findStray = async () =>
    (await all<{ week: string }>(
      `SELECT week FROM wallets WHERE league_id = ? AND week >= ? AND week < ?
       UNION SELECT week FROM bets WHERE league_id = ? AND week >= ? AND week < ?
       UNION SELECT week FROM challenges WHERE league_id = ? AND week >= ? AND week < ?`,
      s.league_id, s.start_key, end, s.league_id, s.start_key, end, s.league_id, s.start_key, end,
    ))
      .map((r) => r.week)
      .filter((k) => daysBetween(s.start_key, k) % s.period_days !== 0);
  if (!(await findStray()).length) return;

  await tx(async () => {
    // One repair at a time per season; a second caller finds nothing left to do.
    await one("SELECT id FROM seasons WHERE id = ? FOR UPDATE", s.id);
    for (const stray of await findStray()) {
      const target = periodKey(s, Math.floor(daysBetween(s.start_key, stray) / s.period_days));
      const wallets = await all<{ user_id: number; balance: number; start_balance: number | null }>(
        "SELECT user_id, balance, start_balance FROM wallets WHERE league_id = ? AND week = ?",
        s.league_id, stray,
      );
      for (const w of wallets) {
        const has = await one("SELECT 1 FROM wallets WHERE league_id = ? AND user_id = ? AND week = ?", s.league_id, w.user_id, target);
        if (!has) {
          await run("UPDATE wallets SET week = ? WHERE league_id = ? AND user_id = ? AND week = ?", target, s.league_id, w.user_id, stray);
        } else {
          await run(
            "UPDATE wallets SET balance = balance + ? WHERE league_id = ? AND user_id = ? AND week = ?",
            w.balance - (w.start_balance ?? s.bankroll), s.league_id, w.user_id, target,
          );
          await run("DELETE FROM wallets WHERE league_id = ? AND user_id = ? AND week = ?", s.league_id, w.user_id, stray);
        }
      }
      await run("UPDATE bets SET week = ? WHERE league_id = ? AND week = ?", target, s.league_id, stray);
      await run("UPDATE challenges SET week = ? WHERE league_id = ? AND week = ?", target, s.league_id, stray);
    }
  });
}

// ------------------------------------------------------------------ final results

export type PodiumSpot = SeasonRow & { place: number };

/**
 * Final top three by net winnings (for a one-time challenge that's the same order as most
 * tokens). Ties share a place, so two people can both be 1st, and the next one is 3rd.
 */
export async function podium(league: League, s: Season, state: SeasonState): Promise<PodiumSpot[]> {
  const rows = (await seasonLeaderboard(league, s, state)).filter((r) => r.played > 0);
  const out: PodiumSpot[] = [];
  rows.forEach((r, i) => {
    const place = i > 0 && r.net === rows[i - 1].net ? out[i - 1].place : i + 1;
    out.push({ ...r, place });
  });
  return out.filter((r) => r.place <= 3);
}

// ------------------------------------------------------------------ privacy and membership

export type JoinRequest = Member & { avatar: string | null; created_at: number };

export function joinRequests(leagueId: number) {
  return all<JoinRequest>(
    `SELECT u.id, u.username, u.display_name, u.avatar, r.created_at FROM league_requests r
     JOIN users u ON u.id = r.user_id WHERE r.league_id = ? ORDER BY r.created_at`,
    leagueId,
  );
}

export async function hasRequested(leagueId: number, userId: number) {
  return !!(await one("SELECT 1 FROM league_requests WHERE league_id = ? AND user_id = ?", leagueId, userId));
}

/** Rivalries you've asked to join that haven't answered yet. */
export function myRequests(userId: number) {
  return all<{ id: number; name: string; created_at: number }>(
    `SELECT l.id, l.name, r.created_at FROM league_requests r JOIN leagues l ON l.id = r.league_id
     WHERE r.user_id = ? ORDER BY r.created_at DESC`,
    userId,
  );
}

/** Public rivalries you're not in, biggest first, so people can find a game to join. */
export function publicLeagues(userId: number, limit = 12) {
  return all<League & { member_count: number; period_days: number | null }>(
    `SELECT l.*, (SELECT COUNT(*)::int FROM league_members x WHERE x.league_id = l.id) AS member_count,
       (SELECT s.period_days FROM seasons s WHERE s.league_id = l.id ORDER BY s.number DESC LIMIT 1) AS period_days
     FROM leagues l
     WHERE l.is_private = 0 AND NOT EXISTS (SELECT 1 FROM league_members m WHERE m.league_id = l.id AND m.user_id = ?)
     ORDER BY member_count DESC, l.created_at DESC
     LIMIT ${limit}`,
    userId,
  );
}

/** Bets and accepted head-to-heads a member still has in play (they can't leave or be removed until 0). */
export async function inPlayCount(leagueId: number, userId: number) {
  return (await one<{ n: number }>(
    `SELECT (
       (SELECT COUNT(*) FROM bets WHERE league_id = ? AND user_id = ? AND status = 'pending') +
       (SELECT COUNT(*) FROM challenges WHERE league_id = ? AND status = 'accepted'
          AND (challenger_id = ? OR opponent_id = ?))
     )::int AS n`,
    leagueId, userId, leagueId, userId, userId,
  ))!.n;
}
