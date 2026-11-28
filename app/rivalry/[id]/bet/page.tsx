import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { challengeTokens, ensureWallet, getLeague, isMember, liveChallenge, members, periodName } from "@/lib/leagues";
import { isMock, oddsStatus, syncGames, upcomingGames } from "@/lib/odds";
import { requestNow } from "@/lib/week";
import { LocalTime } from "@/components/ui";
import { OddsBoard } from "@/components/OddsBoard";

export default async function BetPage({ params }: PageProps<"/rivalry/[id]/bet">) {
  const user = await requireUser();
  const league = await getLeague(Number((await params).id));
  if (!league || !(await isMember(league.id, user.id))) notFound();
  await syncGames();

  const now = requestNow();
  const { season, state, key } = await liveChallenge(league, now);
  if (!key) {
    return (
      <div className="grid gap-4">
        <Link href={`/rivalry/${league.id}`} className="text-sm text-muted hover:text-foreground">← {league.name}</Link>
        <div className="card p-6">
          <h1 className="text-2xl font-bold">Betting board</h1>
          <p className="mt-2 text-muted">
            {state.status === "upcoming"
              ? <>Season {season.number} starts <LocalTime t={state.seasonStartsAt} />. The board opens then.</>
              : <>Season {season.number} is over. The board opens again when the owner starts the next season.</>}
          </p>
        </div>
      </div>
    );
  }
  // Only games that start before this challenge ends can count toward it.
  const games = (await upcomingGames()).filter((g) => g.commence_time < state.endsAt).map((g) => ({
    id: g.id,
    sport: g.sport_title,
    commence_time: g.commence_time,
    home: g.home,
    away: g.away,
    markets: g.markets,
  }));
  const balance = await ensureWallet(league.id, user.id, key, challengeTokens(season, state.index));
  const others = (await members(league.id)).filter((m) => m.id !== user.id);
  const mock = isMock();
  const status = await oddsStatus();
  const ago = (t: number) => {
    const m = Math.round((now - t) / 60_000);
    return m < 1 ? "just now" : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} hr ago`;
  };
  const every = (ms: number) => (ms < 3600_000 ? `${Math.round(ms / 60_000)} min` : `${(ms / 3600_000).toFixed(1).replace(/\.0$/, "")} hr`);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/rivalry/${league.id}`} className="text-sm text-muted hover:text-foreground">← {league.name}</Link>
          <h1 className="text-2xl font-bold">Betting board</h1>
          <p className="text-sm text-muted">
            {periodName(season, state.index)} of {season.periods} · only games starting before <LocalTime t={state.endsAt} /> count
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
      <OddsBoard games={games} leagueId={league.id} balance={balance} friends={others} />
    </div>
  );
}
