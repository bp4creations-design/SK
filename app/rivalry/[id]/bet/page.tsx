import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import {
  bettingOpensAt,
  challengeIndexAt,
  challengeTokens,
  ensureWallet,
  getLeague,
  isMember,
  liveChallenge,
  members,
  openChallenges,
  periodKey,
  periodName,
  periodRange,
} from "@/lib/leagues";
import { isMock, oddsStatus, syncGames, upcomingGames } from "@/lib/odds";
import { dayLabel, dayStarts, requestNow } from "@/lib/week";
import { LocalTime } from "@/components/ui";
import { OddsBoard } from "@/components/OddsBoard";
import { logoFor, teamLogos } from "@/lib/logos";

export default async function BetPage({ params, searchParams }: PageProps<"/rivalry/[id]/bet">) {
  const user = await requireUser();
  const league = await getLeague(Number((await params).id));
  if (!league || !(await isMember(league.id, user.id))) notFound();
  await syncGames();

  const now = requestNow();
  const { season, state } = await liveChallenge(league, now);
  const open = state.status === "over" ? [] : openChallenges(season, now);

  // Every bettable game, grouped by the challenge it's played in.
  const all = await upcomingGames();
  const byChallenge = new Map<number, typeof all>();
  for (const g of all) {
    const ci = challengeIndexAt(season, g.commence_time);
    if (ci === null || !open.includes(ci)) continue;
    if (!byChallenge.has(ci)) byChallenge.set(ci, []);
    byChallenge.get(ci)!.push(g);
  }
  const tabs = open.filter((i) => byChallenge.has(i));
  const asked = Number((await searchParams).c);
  const ci = tabs.includes(asked) ? asked : tabs[0];

  const back = <Link href={`/rivalry/${league.id}`} className="text-sm text-muted hover:text-foreground">← {league.name}</Link>;

  if (ci === undefined) {
    // Nothing to bet on: say why, and when that changes.
    const next = state.status === "over" ? null : open[0] ?? (state.status === "upcoming" ? 0 : state.index + 1);
    const opensAt = next !== null && next < season.periods ? bettingOpensAt(season, next) : null;
    return (
      <div className="grid gap-4">
        {back}
        <div className="card p-6">
          <h1 className="text-2xl font-bold">Betting board</h1>
          <p className="mt-2 text-muted">
            {state.status === "over" ? (
              <>Season {season.number} is over. The board opens again when the owner starts the next season.</>
            ) : opensAt !== null && opensAt > now ? (
              <>Betting on {periodName(season, next!)} opens <LocalTime t={opensAt} />.</>
            ) : (
              <>No games on the board fall inside {open.length ? "the open challenges" : "this season"} right now. Check back when more lines are posted.</>
            )}
          </p>
        </div>
      </div>
    );
  }

  const logos = await teamLogos(byChallenge.get(ci)!.map((g) => g.sport_key));
  const games = byChallenge.get(ci)!.map((g) => ({
    id: g.id,
    sport: g.sport_title,
    commence_time: g.commence_time,
    home: g.home,
    away: g.away,
    homeLogo: logoFor(logos, g.sport_key, g.home),
    awayLogo: logoFor(logos, g.sport_key, g.away),
    markets: g.markets,
  }));
  const balance = await ensureWallet(league.id, user.id, periodKey(season, ci), challengeTokens(season, ci));
  const others = (await members(league.id)).filter((m) => m.id !== user.id);
  const mock = isMock();
  const status = await oddsStatus();
  const ago = (t: number) => {
    const m = Math.round((now - t) / 60_000);
    return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} hr ago`;
  };
  const every = (ms: number) => (ms < 3600_000 ? `${Math.round(ms / 60_000)} min` : `${(ms / 3600_000).toFixed(1).replace(/\.0$/, "")} hr`);
  const startsAt = dayStarts(periodKey(season, ci));

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {back}
          <h1 className="text-2xl font-bold">Betting board</h1>
          <p className="text-sm text-muted">
            {periodName(season, ci)} of {season.periods} ({periodRange(season, ci)})
            {startsAt > now ? <> · starts {dayLabel(periodKey(season, ci))}</> : " · live now"}
          </p>
          <p className="text-sm text-muted">
            {mock ? (
              <>Sample lines. Add an <code>ODDS_API_KEY</code> to load live DraftKings odds.</>
            ) : (
              <>
                DraftKings lines
                {status.lastRefresh ? `, updated ${ago(status.lastRefresh)}` : ""}
                {status.refreshEvery ? ` · refreshes about every ${every(status.refreshEvery)}` : status.creditsLeft !== null ? " · odds paused until the monthly API reset" : ""}
                . Bets lock at the line shown.
              </>
            )}
          </p>
        </div>
      </div>

      {tabs.length > 1 && (
        <nav aria-label="Challenge" className="flex gap-2 overflow-x-auto pb-1">
          {tabs.map((i) => (
            <Link
              key={i}
              href={`/rivalry/${league.id}/bet?c=${i}`}
              aria-current={i === ci ? "page" : undefined}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm ${
                i === ci ? "border-brand bg-brand/15 font-semibold text-foreground" : "border-line text-muted hover:text-foreground"
              }`}
            >
              {periodName(season, i)} <span className="text-xs text-muted">· {periodRange(season, i)}</span>
            </Link>
          ))}
        </nav>
      )}
      <p className="-mt-2 text-xs text-muted">
        Each challenge has its own token stack. Bets here count toward {periodName(season, ci)} only.
      </p>

      <OddsBoard key={ci} games={games} leagueId={league.id} balance={balance} friends={others} />
    </div>
  );
}
