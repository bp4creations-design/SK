import "server-only";
import { all, one, run } from "./db";
import { weekKey } from "./week";

export type League = {
  id: number;
  name: string;
  invite_code: string;
  owner_id: number;
  weekly_bankroll: number;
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
  return all<League & { member_count: number }>(
    `SELECT l.*, (SELECT COUNT(*)::int FROM league_members x WHERE x.league_id = l.id) AS member_count
     FROM leagues l JOIN league_members m ON m.league_id = l.id
     WHERE m.user_id = ? ORDER BY l.created_at DESC`,
    userId,
  );
}

/** Current-week balance, creating this week's wallet with a fresh bankroll if needed. */
export async function ensureWallet(league: League, userId: number, week = weekKey()) {
  await run(
    `INSERT INTO wallets (league_id, user_id, week, balance) VALUES (?, ?, ?, ?)
     ON CONFLICT DO NOTHING`,
    league.id, userId, week, league.weekly_bankroll,
  );
  const w = await one<{ balance: number }>(
    "SELECT balance FROM wallets WHERE league_id = ? AND user_id = ? AND week = ?",
    league.id, userId, week,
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

export type Standing = Member & {
  balance: number;
  at_risk: number;
  profit: number;
  record: string;
};

/** This week's table, computed in one query. */
export async function standings(league: League, week = weekKey()): Promise<Standing[]> {
  const rows = await all<Member & { balance: number | null; bets_risk: number; ch_risk: number; w: number; l: number; p: number }>(
    `WITH results AS (
       SELECT user_id, status FROM bets WHERE league_id = ? AND week = ? AND status IN ('won','lost','push')
       UNION ALL
       SELECT x.uid, CASE WHEN c.status = 'push' THEN 'push' WHEN c.winner_id = x.uid THEN 'won' ELSE 'lost' END
       FROM challenges c
       CROSS JOIN LATERAL (VALUES (c.challenger_id), (c.opponent_id)) AS x(uid)
       WHERE c.league_id = ? AND c.week = ? AND c.status IN ('settled','push')
     )
     SELECT u.id, u.username, u.display_name, w.balance,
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
      const balance = r.balance ?? league.weekly_bankroll;
      const atRisk = r.bets_risk + r.ch_risk;
      return {
        id: r.id,
        username: r.username,
        display_name: r.display_name,
        balance,
        at_risk: atRisk,
        profit: balance + atRisk - league.weekly_bankroll,
        record: `${r.w}-${r.l}${r.p ? `-${r.p}` : ""}`,
      };
    })
    .sort((a, b) => b.balance + b.at_risk - (a.balance + a.at_risk));
}

/** Winner of each finished week (most tokens). Ties share the win. */
export async function pastWinners(league: League) {
  const rows = await all<{ week: string; user_id: number; display_name: string; balance: number }>(
    `SELECT w.week, w.user_id, u.display_name, w.balance
     FROM wallets w JOIN users u ON u.id = w.user_id
     WHERE w.league_id = ? AND w.week < ?
       AND w.balance = (SELECT MAX(balance) FROM wallets x WHERE x.league_id = w.league_id AND x.week = w.week)
     ORDER BY w.week DESC, u.display_name`,
    league.id, weekKey(),
  );
  const weeks = new Map<string, { week: string; winners: typeof rows }>();
  for (const r of rows) {
    if (!weeks.has(r.week)) weeks.set(r.week, { week: r.week, winners: [] });
    weeks.get(r.week)!.winners.push(r);
  }
  return [...weeks.values()];
}

export function seasonWins(winners: Awaited<ReturnType<typeof pastWinners>>) {
  const tally = new Map<number, { name: string; wins: number }>();
  for (const w of winners) {
    for (const t of w.winners) {
      const cur = tally.get(t.user_id) ?? { name: t.display_name, wins: 0 };
      cur.wins++;
      tally.set(t.user_id, cur);
    }
  }
  return [...tally.values()].sort((a, b) => b.wins - a.wins);
}
