import "server-only";
import { all, claimEvery, one, run, setMeta, tx } from "./db";
import { credit } from "./leagues";
import { bookPayout, type Markets, type MarketKey, type Outcome } from "./odds-math";

export type Game = {
  id: string;
  sport_key: string;
  sport_title: string;
  commence_time: number;
  home: string;
  away: string;
  markets: Markets;
  home_score: number | null;
  away_score: number | null;
  completed: number;
};

type GameRow = Omit<Game, "markets"> & { markets: string };

const API = "https://api.the-odds-api.com/v4";
const SPORTS = (process.env.ODDS_SPORTS ?? "americanfootball_nfl,basketball_nba,icehockey_nhl")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

export const isMock = () => !process.env.ODDS_API_KEY;

function parse(row: GameRow): Game {
  return { ...row, markets: JSON.parse(row.markets) as Markets };
}

export async function getGame(id: string) {
  const row = await one<GameRow>("SELECT * FROM games WHERE id = ?", id);
  return row ? parse(row) : undefined;
}

export async function upcomingGames(): Promise<Game[]> {
  const filter = isMock() ? "id LIKE 'mock\\_%'" : "id NOT LIKE 'mock\\_%'";
  const rows = await all<GameRow>(
    `SELECT * FROM games WHERE commence_time > ? AND completed = 0 AND ${filter}
     ORDER BY commence_time LIMIT 60`,
    Date.now(),
  );
  return rows.map(parse);
}

/**
 * Brings odds and scores up to date, then settles anything that finished.
 * Throttled (across all servers) so page loads don't burn the Odds API quota.
 */
export async function syncGames() {
  const ttl = isMock() ? 30_000 : 10 * 60_000;
  if (await claimEvery("games_synced", ttl)) {
    try {
      if (isMock()) await mockSync();
      else await liveSync();
    } catch (e) {
      console.error("[odds] sync failed", e);
    }
  }
  await settleAll();
}

// ---------------------------------------------------------------- live data

type ApiEvent = {
  id: string;
  sport_key: string;
  sport_title: string;
  commence_time: string;
  home_team: string;
  away_team: string;
  bookmakers?: { key: string; markets: { key: string; outcomes: Outcome[] }[] }[];
};

type ApiScore = {
  id: string;
  completed: boolean;
  home_team: string;
  away_team: string;
  scores: { name: string; score: string }[] | null;
};

async function apiGet<T>(path: string, params: Record<string, string>): Promise<T> {
  const qs = new URLSearchParams({ ...params, apiKey: process.env.ODDS_API_KEY! });
  const res = await fetch(`${API}${path}?${qs}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Odds API ${res.status}: ${await res.text()}`);
  const remaining = res.headers.get("x-requests-remaining");
  if (remaining) await setMeta("odds_requests_remaining", remaining);
  return (await res.json()) as T;
}

async function liveSync() {
  const now = Date.now();
  for (const sport of SPORTS) {
    const events = await apiGet<ApiEvent[]>(`/sports/${sport}/odds`, {
      regions: "us",
      markets: "h2h,spreads,totals",
      bookmakers: "draftkings",
      oddsFormat: "american",
    });
    await tx(async () => {
      for (const ev of events) {
        const dk = ev.bookmakers?.find((b) => b.key === "draftkings");
        if (!dk) continue;
        const markets: Markets = {};
        for (const m of dk.markets) {
          if (m.key === "h2h" || m.key === "spreads" || m.key === "totals") markets[m.key] = m.outcomes;
        }
        // Lines lock at kickoff; only refresh odds for games that haven't started.
        await run(
          `INSERT INTO games (id, sport_key, sport_title, commence_time, home, away, markets, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET
             commence_time = excluded.commence_time,
             markets = CASE WHEN games.commence_time > ? THEN excluded.markets ELSE games.markets END,
             updated_at = excluded.updated_at`,
          ev.id, ev.sport_key, ev.sport_title, Date.parse(ev.commence_time),
          ev.home_team, ev.away_team, JSON.stringify(markets), now, now,
        );
      }
    });
  }

  // Only pull scores for sports that have started games someone has action on.
  const needScores = await all<{ sport_key: string }>(
    `SELECT DISTINCT g.sport_key FROM games g
     WHERE g.completed = 0 AND g.commence_time < ? AND g.id NOT LIKE 'mock\\_%' AND (
       EXISTS (SELECT 1 FROM bets b WHERE b.game_id = g.id AND b.status = 'pending') OR
       EXISTS (SELECT 1 FROM challenges c WHERE c.game_id = g.id AND c.status = 'accepted'))`,
    now,
  );
  for (const { sport_key } of needScores) {
    const scores = await apiGet<ApiScore[]>(`/sports/${sport_key}/scores`, { daysFrom: "3" });
    for (const s of scores) {
      if (!s.completed || !s.scores) continue;
      const h = s.scores.find((x) => x.name === s.home_team)?.score;
      const a = s.scores.find((x) => x.name === s.away_team)?.score;
      if (h == null || a == null) continue;
      await run(
        "UPDATE games SET home_score = ?, away_score = ?, completed = 1, updated_at = ? WHERE id = ? AND completed = 0",
        Number(h), Number(a), now, s.id,
      );
    }
  }
}

// ---------------------------------------------------------------- mock data

const TEAMS: Record<string, { title: string; teams: string[] }> = {
  americanfootball_nfl: {
    title: "NFL",
    teams: [
      "Kansas City Chiefs", "Buffalo Bills", "Philadelphia Eagles", "Detroit Lions",
      "Baltimore Ravens", "San Francisco 49ers", "Green Bay Packers", "Dallas Cowboys",
      "Miami Dolphins", "Cincinnati Bengals", "Houston Texans", "Los Angeles Rams",
      "Minnesota Vikings", "Pittsburgh Steelers", "Seattle Seahawks", "Denver Broncos",
    ],
  },
  basketball_nba: {
    title: "NBA",
    teams: [
      "Boston Celtics", "Denver Nuggets", "Oklahoma City Thunder", "Milwaukee Bucks",
      "New York Knicks", "Los Angeles Lakers", "Golden State Warriors", "Dallas Mavericks",
      "Phoenix Suns", "Minnesota Timberwolves", "Cleveland Cavaliers", "Miami Heat",
    ],
  },
  icehockey_nhl: {
    title: "NHL",
    teams: [
      "Florida Panthers", "Edmonton Oilers", "New York Rangers", "Dallas Stars",
      "Colorado Avalanche", "Vegas Golden Knights", "Toronto Maple Leafs", "Boston Bruins",
      "Carolina Hurricanes", "Winnipeg Jets",
    ],
  },
};

const MOCK_SIGMA: Record<string, { margin: number; total: number }> = {
  americanfootball_nfl: { margin: 13, total: 10 },
  basketball_nba: { margin: 12, total: 18 },
  icehockey_nhl: { margin: 2, total: 1.8 },
};

function probToAmerican(p: number) {
  const raw = p >= 0.5 ? (-100 * p) / (1 - p) : (100 * (1 - p)) / p;
  return Math.round(raw / 5) * 5;
}

function randn() {
  return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
}

const half = (x: number) => Math.round(x * 2) / 2;

function mockMarkets(sport: string, home: string, away: string): Markets {
  const pHome = 0.28 + Math.random() * 0.44;
  const vig = 1.025;
  const h2h: Outcome[] = [
    { name: home, price: probToAmerican(Math.min(0.95, pHome * vig)) },
    { name: away, price: probToAmerican(Math.min(0.95, (1 - pHome) * vig)) },
  ];
  let spreads: Outcome[];
  let total: number;
  if (sport === "icehockey_nhl") {
    const homeFav = pHome >= 0.5;
    spreads = [
      { name: home, price: homeFav ? 165 : -195, point: homeFav ? -1.5 : 1.5 },
      { name: away, price: homeFav ? -195 : 165, point: homeFav ? 1.5 : -1.5 },
    ];
    total = Math.random() < 0.6 ? 5.5 : 6.5;
  } else {
    const scale = sport === "basketball_nba" ? 32 : 30;
    let homeLine = -half((pHome - 0.5) * scale);
    if (homeLine === 0) homeLine = -0.5;
    spreads = [
      { name: home, price: -110, point: homeLine },
      { name: away, price: -110, point: -homeLine },
    ];
    total = sport === "basketball_nba" ? half(212 + Math.random() * 28) : half(38 + Math.random() * 14);
  }
  const totals: Outcome[] = [
    { name: "Over", price: -110, point: total },
    { name: "Under", price: -110, point: total },
  ];
  return { h2h, spreads, totals };
}

function mockScore(game: Game): [number, number] {
  const sig = MOCK_SIGMA[game.sport_key] ?? MOCK_SIGMA.americanfootball_nfl;
  const spread = game.markets.spreads?.find((o) => o.name === game.home)?.point ?? 0;
  const totalLine = game.markets.totals?.[0]?.point ?? 45;
  let margin = Math.round(-spread + randn() * sig.margin);
  const total = Math.max(Math.abs(margin) + 1, Math.round(totalLine + randn() * sig.total));
  if (margin === 0) margin = Math.random() < 0.5 ? 1 : -1;
  // Keep parity consistent so both scores are whole numbers.
  const t = (total - margin) % 2 === 0 ? total : total + 1;
  const home = (t + margin) / 2;
  return [home, t - home];
}

async function mockSync() {
  const now = Date.now();
  // Finish any mock game that started more than 3 hours ago.
  const done = await all<GameRow>(
    "SELECT * FROM games WHERE id LIKE 'mock\\_%' AND completed = 0 AND commence_time < ?",
    now - 3 * 3600_000,
  );
  for (const g of done) await finishGame(parse(g));

  const upcoming =
    (await one<{ n: number }>(
      "SELECT COUNT(*)::int AS n FROM games WHERE id LIKE 'mock\\_%' AND commence_time > ?",
      now,
    ))?.n ?? 0;
  if (upcoming >= 12) return;

  await tx(async () => {
    for (const [sport, { title, teams }] of Object.entries(TEAMS)) {
      const pool = [...teams].sort(() => Math.random() - 0.5);
      for (let i = 0; i + 1 < pool.length && i < 8; i += 2) {
        const home = pool[i];
        const away = pool[i + 1];
        // One game per sport tips off soon so there's something to watch settle.
        const start =
          i === 0 ? now + (20 + Math.random() * 40) * 60_000 : now + (3 + Math.random() * 6 * 24) * 3600_000;
        const rounded = Math.round(start / (5 * 60_000)) * 5 * 60_000;
        const id = `mock_${sport}_${rounded}_${Math.random().toString(36).slice(2, 8)}`;
        await run(
          `INSERT INTO games (id, sport_key, sport_title, commence_time, home, away, markets, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          id, sport, title, rounded, home, away, JSON.stringify(mockMarkets(sport, home, away)), now,
        );
      }
    }
  });
}

async function finishGame(g: Game) {
  const [h, a] = mockScore(g);
  await run(
    "UPDATE games SET home_score = ?, away_score = ?, completed = 1, updated_at = ? WHERE id = ? AND completed = 0",
    h, a, Date.now(), g.id,
  );
}

/** Sample-data mode only: start and finish a game right now. */
export async function mockFinishNow(gameId: string) {
  if (!isMock()) throw new Error("Only available with sample data");
  const g = await getGame(gameId);
  if (!g || g.completed) return;
  await run("UPDATE games SET commence_time = ? WHERE id = ?", Date.now() - 3600_000, g.id);
  await finishGame(g);
  await settleAll();
}

// ---------------------------------------------------------------- settlement

export type Result = "won" | "lost" | "push";

export function grade(
  game: Pick<Game, "home" | "home_score" | "away_score">,
  market: MarketKey,
  selection: string,
  point: number | null,
): Result {
  const h = game.home_score ?? 0;
  const a = game.away_score ?? 0;
  let diff: number;
  if (market === "totals") {
    const total = h + a;
    diff = selection === "Over" ? total - (point ?? 0) : (point ?? 0) - total;
  } else {
    const isHome = selection === game.home;
    const mine = isHome ? h : a;
    const theirs = isHome ? a : h;
    diff = mine + (market === "spreads" ? (point ?? 0) : 0) - theirs;
  }
  return diff > 0 ? "won" : diff < 0 ? "lost" : "push";
}

/**
 * Pays out everything that's ready. Each item is claimed with a guarded UPDATE
 * ("... WHERE status = 'pending'") so two servers settling at once can never
 * pay the same bet twice.
 */
export async function settleAll() {
  const now = Date.now();

  const bets = await all<{
    id: number; league_id: number; user_id: number; week: string; market: MarketKey;
    selection: string; point: number | null; price: number; stake: number;
    home: string; home_score: number; away_score: number;
  }>(
    `SELECT b.*, g.home, g.home_score, g.away_score FROM bets b
     JOIN games g ON g.id = b.game_id
     WHERE b.status = 'pending' AND g.completed = 1`,
  );
  for (const b of bets) {
    await tx(async () => {
      const r = grade(b, b.market, b.selection, b.point);
      const payout = r === "won" ? bookPayout(b.stake, b.price) : r === "push" ? b.stake : 0;
      const claimed = await run(
        "UPDATE bets SET status = ?, payout = ?, settled_at = ? WHERE id = ? AND status = 'pending'",
        r, payout, now, b.id,
      );
      if (claimed.changes === 1 && payout) await credit(b.league_id, b.user_id, b.week, payout);
    });
  }

  // Open challenges nobody accepted before kickoff: refund the challenger.
  const stale = await all<{ id: number; league_id: number; challenger_id: number; week: string; challenger_stake: number }>(
    `SELECT c.* FROM challenges c JOIN games g ON g.id = c.game_id
     WHERE c.status = 'open' AND g.commence_time <= ?`,
    now,
  );
  for (const c of stale) {
    await tx(async () => {
      const claimed = await run(
        "UPDATE challenges SET status = 'expired', settled_at = ? WHERE id = ? AND status = 'open'",
        now, c.id,
      );
      if (claimed.changes === 1) await credit(c.league_id, c.challenger_id, c.week, c.challenger_stake);
    });
  }

  // Accepted challenges on finished games.
  const chs = await all<{
    id: number; league_id: number; week: string; market: MarketKey; selection: string;
    point: number | null; challenger_id: number; opponent_id: number;
    challenger_stake: number; opponent_stake: number;
    home: string; home_score: number; away_score: number;
  }>(
    `SELECT c.*, g.home, g.home_score, g.away_score FROM challenges c
     JOIN games g ON g.id = c.game_id
     WHERE c.status = 'accepted' AND g.completed = 1`,
  );
  for (const c of chs) {
    await tx(async () => {
      const r = grade(c, c.market, c.selection, c.point);
      if (r === "push") {
        const claimed = await run(
          "UPDATE challenges SET status = 'push', settled_at = ? WHERE id = ? AND status = 'accepted'",
          now, c.id,
        );
        if (claimed.changes === 1) {
          await credit(c.league_id, c.challenger_id, c.week, c.challenger_stake);
          await credit(c.league_id, c.opponent_id, c.week, c.opponent_stake);
        }
      } else {
        const winner = r === "won" ? c.challenger_id : c.opponent_id;
        const claimed = await run(
          "UPDATE challenges SET status = 'settled', winner_id = ?, settled_at = ? WHERE id = ? AND status = 'accepted'",
          winner, now, c.id,
        );
        if (claimed.changes === 1) {
          await credit(c.league_id, winner, c.week, c.challenger_stake + c.opponent_stake);
        }
      }
    });
  }
}
