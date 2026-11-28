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
  return one<League>("SELECT * FROM leagues WHERE id = ?", id);
}

export function isMember(leagueId: number, userId: number) {
  return !!one("SELECT 1 FROM league_members WHERE league_id = ? AND user_id = ?", leagueId, userId);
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
    `SELECT l.*, (SELECT COUNT(*) FROM league_members x WHERE x.league_id = l.id) AS member_count
     FROM leagues l JOIN league_members m ON m.league_id = l.id
     WHERE m.user_id = ? ORDER BY l.created_at DESC`,
    userId,
  );
}

/** Current-week balance, creating this week's wallet with a fresh bankroll if needed. */
export function ensureWallet(league: League, userId: number, week = weekKey()) {
  run(
    "INSERT OR IGNORE INTO wallets (league_id, user_id, week, balance) VALUES (?, ?, ?, ?)",
    league.id, userId, week, league.weekly_bankroll,
  );
  return one<{ balance: number }>(
    "SELECT balance FROM wallets WHERE league_id = ? AND user_id = ? AND week = ?",
    league.id, userId, week,
  )!.balance;
}

/** Atomically takes tokens out of a wallet; returns false if the balance is too low. */
export function debit(leagueId: number, userId: number, week: string, amount: number) {
  const r = run(
    `UPDATE wallets SET balance = balance - ?
     WHERE league_id = ? AND user_id = ? AND week = ? AND balance >= ?`,
    amount, leagueId, userId, week, amount,
  );
  return r.changes === 1;
}

export type Standing = Member & {
  balance: number;
  at_risk: number;
  profit: number;
  record: string;
};

export function standings(league: League, week = weekKey()): Standing[] {
  const rows = all<Member & { balance: number | null }>(
    `SELECT u.id, u.username, u.display_name, w.balance FROM league_members m
     JOIN users u ON u.id = m.user_id
     LEFT JOIN wallets w ON w.league_id = m.league_id AND w.user_id = u.id AND w.week = ?
     WHERE m.league_id = ?`,
    week, league.id,
  );
  return rows
    .map((r) => {
      const atRisk =
        (one<{ s: number }>(
          "SELECT COALESCE(SUM(stake),0) AS s FROM bets WHERE league_id=? AND user_id=? AND week=? AND status='pending'",
          league.id, r.id, week,
        )?.s ?? 0) +
        (one<{ s: number }>(
          `SELECT COALESCE(SUM(CASE WHEN challenger_id = ? THEN challenger_stake ELSE opponent_stake END),0) AS s
           FROM challenges WHERE league_id=? AND week=? AND status IN ('open','accepted')
           AND (challenger_id = ? OR (opponent_id = ? AND status = 'accepted'))`,
          r.id, league.id, week, r.id, r.id,
        )?.s ?? 0);
      const rec = one<{ w: number; l: number; p: number }>(
        `SELECT
           SUM(CASE WHEN status='won' THEN 1 ELSE 0 END) AS w,
           SUM(CASE WHEN status='lost' THEN 1 ELSE 0 END) AS l,
           SUM(CASE WHEN status='push' THEN 1 ELSE 0 END) AS p
         FROM (
           SELECT status FROM bets WHERE league_id=? AND user_id=? AND week=?
           UNION ALL
           SELECT CASE WHEN status='push' THEN 'push' WHEN winner_id = ? THEN 'won' ELSE 'lost' END
           FROM challenges WHERE league_id=? AND week=? AND status IN ('settled','push')
             AND (challenger_id = ? OR opponent_id = ?)
         )`,
        league.id, r.id, week, r.id, league.id, week, r.id, r.id,
      );
      const balance = r.balance ?? league.weekly_bankroll;
      return {
        id: r.id,
        username: r.username,
        display_name: r.display_name,
        balance,
        at_risk: atRisk,
        profit: balance + atRisk - league.weekly_bankroll,
        record: `${rec?.w ?? 0}-${rec?.l ?? 0}${rec?.p ? `-${rec.p}` : ""}`,
      };
    })
    .sort((a, b) => b.balance + b.at_risk - (a.balance + a.at_risk));
}

/** Winner of each finished week (most tokens). Ties share the win. */
export function pastWinners(league: League) {
  const current = weekKey();
  const weeks = all<{ week: string }>(
    "SELECT DISTINCT week FROM wallets WHERE league_id = ? AND week < ? ORDER BY week DESC",
    league.id, current,
  );
  return weeks.map(({ week }) => {
    const top = all<{ user_id: number; display_name: string; balance: number }>(
      `SELECT w.user_id, u.display_name, w.balance FROM wallets w JOIN users u ON u.id = w.user_id
       WHERE w.league_id = ? AND w.week = ?
       AND w.balance = (SELECT MAX(balance) FROM wallets WHERE league_id = ? AND week = ?)`,
      league.id, week, league.id, week,
    );
    return { week, winners: top };
  });
}

export function seasonWins(league: League) {
  const tally = new Map<number, { name: string; wins: number }>();
  for (const w of pastWinners(league)) {
    for (const t of w.winners) {
      const cur = tally.get(t.user_id) ?? { name: t.display_name, wins: 0 };
      cur.wins++;
      tally.set(t.user_id, cur);
    }
  }
  return [...tally.values()].sort((a, b) => b.wins - a.wins);
}
