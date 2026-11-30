import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { requireUser } from "@/lib/auth";
import { all } from "@/lib/db";
import {
  challengeTokens,
  challengeWinners,
  ensureWallet,
  finishedRange,
  getLeague,
  isMember,
  durationText,
  liveChallenge,
  joinRequests,
  podium,
  type PodiumSpot,
  openChallenges,
  seasonEndKey,
  pastChampions,
  periodKey,
  periodName,
  seasonLeaderboard,
  standings,
  tokensSummary,
  type Season,
  type SeasonRow,
} from "@/lib/leagues";
import { isMock, syncGames } from "@/lib/odds";
import { cashOutOffer, describePick, formatPrice, otherPick, type MarketKey } from "@/lib/odds-math";
import { CashOutButton } from "@/components/CashOutButton";
import { addDays, dayLabel, daysBetween, requestNow } from "@/lib/week";
import { respondChallenge, shareWin, simulateFinish } from "../../actions";
import { LocalTime, SubmitButton } from "@/components/ui";
import { CopyButton } from "@/components/CopyButton";
import { LeaveRivalry } from "@/components/LeaveRivalry";
import { ensureLeagueTeams, leagueTeamSlug } from "@/lib/teams";
import { EXTRA_ROW, ShowMore } from "@/components/ShowMore";
import { UserLink } from "@/components/UserLink";
import { TeamLogo } from "@/components/TeamLogo";
import { logoFor, teamLogos, type LogoMap } from "@/lib/logos";

type BetRow = {
  week: string;
  id: number; user_id: number; league_id: number; game_id: string; username: string; display_name: string; market: MarketKey; selection: string;
  point: number | null; price: number; stake: number; status: string; payout: number;
  home: string; away: string; commence_time: number; home_score: number | null; away_score: number | null;
  settled_at: number | null; markets: string; sport_key: string;
};

type ChallengeRow = {
  id: number; league_id: number; game_id: string; market: MarketKey; selection: string; point: number | null; status: string;
  challenger_id: number; opponent_id: number | null; winner_id: number | null;
  challenger_stake: number; opponent_stake: number; challenger: string; opponent: string | null;
  challenger_username: string; opponent_username: string | null; sport_key: string;
  home: string; away: string; commence_time: number; home_score: number | null; away_score: number | null;
};

export default async function RivalryPage({ params }: PageProps<"/rivalry/[id]">) {
  const user = await requireUser();
  const league = await getLeague(Number((await params).id));
  if (!league || !(await isMember(league.id, user.id))) notFound();
  await syncGames();
  await ensureLeagueTeams(user.id);
  const subSlug = await leagueTeamSlug(league.id);

  const now = requestNow();
  const { season, state, key } = await liveChallenge(league, now);
  // Challenges you can bet on now (the live one, plus any that open early per the owner's setting).
  const open = state.status === "over" ? [] : openChallenges(season, now);
  // The challenge on screen: the live one, else the first one open for early betting, else the season's last.
  const week = key
    ?? (open.length ? periodKey(season, open[0]) : state.status === "over" ? periodKey(season, season.periods - 1) : null);
  const indexOf = (k: string) => Math.floor(daysBetween(season.start_key, k) / season.period_days);
  const myBalance = week && open.length
    ? await ensureWallet(league.id, user.id, week, challengeTokens(season, indexOf(week)))
    : null;
  const table = week ? await standings(league, week, challengeTokens(season, indexOf(week))) : [];
  const [doneFrom, doneTo] = finishedRange(season, state);
  const winners = await challengeWinners(league.id, doneFrom, doneTo);
  const seasonTable = await seasonLeaderboard(league, season, state);
  const champions = await pastChampions(league, now);
  const isOwner = league.owner_id === user.id;
  const pendingRequests = isOwner ? (await joinRequests(league.id)).length : 0;
  const anyPlayed = seasonTable.some((r) => r.played > 0);
  // A one-time challenge has no season to speak of: skip the season table, crowns list and wording.
  const oneTime = season.periods === 1;
  const top = state.status === "over" ? await podium(league, season, state) : [];

  const bets = await all<BetRow>(
    `SELECT b.*, u.username, u.display_name, g.home, g.away, g.commence_time, g.home_score, g.away_score, g.markets, g.sport_key
     FROM bets b JOIN users u ON u.id = b.user_id JOIN games g ON g.id = b.game_id
     WHERE b.league_id = ? AND b.week >= ? AND b.week < ? ORDER BY b.created_at DESC LIMIT 100`,
    league.id, week ?? "9999", seasonEndKey(season),
  );
  const challenges = await all<ChallengeRow>(
    `SELECT c.*, uc.display_name AS challenger, uo.display_name AS opponent,
            uc.username AS challenger_username, uo.username AS opponent_username,
            g.home, g.away, g.commence_time, g.home_score, g.away_score, g.sport_key
     FROM challenges c JOIN users uc ON uc.id = c.challenger_id
     LEFT JOIN users uo ON uo.id = c.opponent_id JOIN games g ON g.id = c.game_id
     WHERE c.league_id = ? AND (c.week = ? OR c.status IN ('open','accepted'))
     ORDER BY CASE c.status WHEN 'open' THEN 0 WHEN 'accepted' THEN 1 ELSE 2 END, c.created_at DESC
     LIMIT 60`,
    league.id, week ?? "",
  );
  const logos = await teamLogos([...bets, ...challenges].map((x) => x.sport_key));
  const myBets = bets.filter((b) => b.user_id === user.id);
  const othersBets = bets.filter((b) => b.user_id !== user.id);
  // Head-to-heads waiting on someone to accept, and ones that are on (or done).
  const openChallengesList = challenges.filter((c) => c.status === "open");
  const lockedChallenges = challenges.filter((c) => ["accepted", "settled", "push"].includes(c.status));
  /** Lists show this many before "Show more". */
  const SHOW = 2;
  /** Standings always show the top three plus you. */
  const showRow = (i: number, id: number) => i < 3 || id === user.id;
  const tagFor = (b: { week: string }) => (b.week !== week ? periodName(season, indexOf(b.week)) : undefined);

  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const inviteUrl = `${origin}/join/${league.invite_code}`;

  return (
    <div className="grid gap-6">
      <header className="grid gap-4">
        {/* Back on the left; the owner's settings in the top-right corner. */}
        <div className="flex items-center justify-between">
          <Link href="/rivalry" className="text-sm text-muted hover:text-foreground">← Team Rivalry</Link>
          {isOwner && (
            <Link
              href={`/rivalry/${league.id}/settings`}
              aria-label="Rivalry settings"
              title="Rivalry settings"
              className="flex items-center gap-2 rounded-full border border-line bg-card px-2.5 py-2 text-sm text-muted transition hover:border-brand hover:text-foreground sm:px-3.5"
            >
              <GearIcon />
              <span className="hidden sm:inline">Settings</span>
            </Link>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
          <div className="min-w-0">
            <h1 className="text-3xl font-black tracking-tight">
              {league.name}
              {league.is_private ? <span className="ml-2 align-middle text-xs font-semibold text-muted">🔒 Private</span> : null}
            </h1>
            <p className="mt-1 text-sm text-muted">
              {oneTime ? "One-time challenge" : `Season ${season.number}`} ·{" "}
              {state.status === "active" ? (
                <>{periodName(season, state.index)} of {season.periods} · runs through {dayLabel(addDays(periodKey(season, state.index), season.period_days - 1))}</>
              ) : state.status === "upcoming" ? (
                <>starts {dayLabel(season.start_key)}</>
              ) : (
                <>final</>
              )}
            </p>
            <p className="text-sm text-muted">
              {oneTime ? `${season.bankroll.toLocaleString()} tokens each` : `${tokensSummary(season)} · ${season.periods} challenges this season`}
            </p>
            {subSlug && (
              <Link
                href={`/teams/${subSlug}`}
                className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-line bg-card px-3 py-1.5 text-sm font-semibold transition hover:border-brand"
              >
                <span aria-hidden>💬</span> Team chat <span aria-hidden className="text-muted">→</span>
              </Link>
            )}
          </div>

          {myBalance !== null && week && (
            <div className="relative flex items-center gap-4 overflow-hidden rounded-2xl border border-gold/30 bg-card p-4 md:min-w-80">
              <div aria-hidden className="pointer-events-none absolute -left-10 -top-10 size-32 rounded-full bg-gold/10 blur-2xl" />
              <div className="relative">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Your tokens{week !== key ? ` · ${periodName(season, indexOf(week))}` : ""}
                </div>
                <div className="tabular whitespace-nowrap text-2xl font-black leading-tight text-gold sm:text-3xl">
                  {myBalance.toLocaleString()} <span aria-hidden className="text-xl sm:text-2xl">🪙</span>
                </div>
              </div>
              <Link
                href={`/rivalry/${league.id}/bet`}
                className="bg-brand-gradient relative ml-auto inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-4 py-3 font-bold text-white sm:px-5 shadow-lg shadow-brand/30 transition hover:-translate-y-0.5 hover:shadow-brand/50 hover:brightness-110"
              >
                <span aria-hidden>🎯</span> Place bets <span aria-hidden>→</span>
              </Link>
            </div>
          )}
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="grid content-start gap-6">
          {pendingRequests > 0 && (
            <Link
              href={`/rivalry/${league.id}/settings#requests`}
              className="card flex items-center justify-between border-brand/50 p-4 hover:border-brand"
            >
              <span>🙋 <b>{pendingRequests}</b> {pendingRequests === 1 ? "person wants" : "people want"} to join</span>
              <span className="text-sm font-semibold text-brand">Review →</span>
            </Link>
          )}
          {state.status !== "active" && (
            <SeasonBanner
              season={season}
              status={state.status}
              startsAt={state.seasonStartsAt}
              top={top}
              me={user.id}
              bettingOpen={open.length > 0}
              isOwner={isOwner}
              leagueId={league.id}
            />
          )}

          {!oneTime && (
            <SeasonTable rows={seasonTable} me={user.id} season={season} anyPlayed={anyPlayed} over={state.status === "over"} />
          )}

          {week && (
          <section className="group/more card overflow-hidden">
            <h2 className="border-b border-line px-4 py-3 font-bold">
              {periodName(season, indexOf(week))} standings{state.status === "over" ? " (final)" : ""}
            </h2>
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-4 py-2">#</th>
                  <th className="py-2">Player</th>
                  <th className="py-2 text-right">Tokens</th>
                  <th className="hidden py-2 text-right sm:table-cell">In play</th>
                  <th className="py-2 text-right">+/-</th>
                  <th className="px-4 py-2 text-right">W-L</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {table.map((s, i) => (
                  <tr key={s.id} className={`border-t border-line ${s.id === user.id ? "bg-brand/10" : ""} ${showRow(i, s.id) ? "" : EXTRA_ROW}`}>
                    <td className="px-4 py-2.5 text-muted">{i === 0 ? "👑" : i + 1}</td>
                    <td className="py-2.5 font-semibold"><UserLink username={s.username}>{s.display_name}</UserLink></td>
                    <td className="py-2.5 text-right">{s.balance.toLocaleString()}</td>
                    <td className="hidden py-2.5 text-right text-muted sm:table-cell">{s.at_risk.toLocaleString()}</td>
                    <td className={`py-2.5 text-right ${s.profit > 0 ? "text-win" : s.profit < 0 ? "text-loss" : "text-muted"}`}>
                      {s.profit > 0 ? "+" : ""}{s.profit.toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5 text-right text-muted">{s.record}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ShowMore count={table.filter((s, i) => !showRow(i, s.id)).length} noun="player" />
            <p className="border-t border-line px-4 py-2 text-xs text-muted">
              Ranked by tokens plus tokens in play. Most tokens when the challenge ends takes the crown 👑.
            </p>
          </section>
          )}

          <section className="group/more card">
            <h2 className="border-b border-line px-4 py-3 font-bold">
              Your bets{myBets.length ? <span className="font-normal text-muted"> · {myBets.length}</span> : null}
            </h2>
            {myBets.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted">
                No bets yet.{open.length > 0 && <> <Link href={`/rivalry/${league.id}/bet`} className="text-brand hover:underline">Open the board</Link>.</>}
              </p>
            ) : (
              <>
                <ul className="divide-y divide-line">
                  {myBets.map((b, i) => (
                    <BetItem key={b.id} b={b} now={now} mine tag={tagFor(b)} extra={i >= SHOW} logos={logos} />
                  ))}
                </ul>
                <ShowMore count={myBets.length - SHOW} noun="bet" />
              </>
            )}
          </section>

          <section className="group/more card">
            <h2 className="border-b border-line px-4 py-3 font-bold">
              Open challenges 🥊{openChallengesList.length ? <span className="font-normal text-muted"> · {openChallengesList.length}</span> : null}
            </h2>
            {openChallengesList.length === 0 ? (
              <p className="px-4 py-5 text-sm text-muted">
                Nothing waiting to be accepted. On the betting board, switch to Head-to-head and pick a line to call someone out.
              </p>
            ) : (
              <>
                <ul className="divide-y divide-line">
                  {openChallengesList.map((c, i) => (
                    <ChallengeItem key={c.id} c={c} me={user.id} now={now} extra={i >= SHOW} logos={logos} />
                  ))}
                </ul>
                <ShowMore count={openChallengesList.length - SHOW} noun="challenge" />
              </>
            )}
          </section>

          <section className="group/more card">
            <h2 className="border-b border-line px-4 py-3 font-bold">
              Accepted head-to-heads 🔒{lockedChallenges.length ? <span className="font-normal text-muted"> · {lockedChallenges.length}</span> : null}
            </h2>
            {lockedChallenges.length === 0 ? (
              <p className="px-4 py-5 text-sm text-muted">None accepted yet. Once someone takes a challenge, it locks in here.</p>
            ) : (
              <>
                <ul className="divide-y divide-line">
                  {lockedChallenges.map((c, i) => (
                    <ChallengeItem key={c.id} c={c} me={user.id} now={now} extra={i >= SHOW} logos={logos} />
                  ))}
                </ul>
                <ShowMore count={lockedChallenges.length - SHOW} noun="head-to-head" />
              </>
            )}
          </section>

          {othersBets.length > 0 && (
            <section className="group/more card">
              <h2 className="border-b border-line px-4 py-3 font-bold">
                Rivalry action <span className="font-normal text-muted">· {othersBets.length}</span>
              </h2>
              <ul className="divide-y divide-line">
                {othersBets.map((b, i) => (
                  <BetItem key={b.id} b={b} now={now} tag={tagFor(b)} extra={i >= SHOW} logos={logos} />
                ))}
              </ul>
              <ShowMore count={othersBets.length - SHOW} noun="bet" />
            </section>
          )}
        </div>

        <aside className="grid content-start gap-4">
          <div className="card p-4">
            <h2 className="mb-2 font-bold">Invite friends</h2>
            <p className="text-sm text-muted">Code</p>
            <p className="mb-2 font-mono text-2xl font-bold tracking-widest">{league.invite_code}</p>
            <CopyButton text={inviteUrl} label="Copy invite link" />
          </div>
          {!oneTime && <div className="card p-4">
            <h2 className="mb-2 font-bold">Season {season.number} crowns 👑</h2>
            {winners.length === 0 ? (
              <p className="text-sm text-muted">The first crown goes out when {periodName(season, 0)} ends.</p>
            ) : (
              <ul className="grid gap-1 text-xs text-muted">
                {winners.map((w) => (
                  <li key={w.week} className="flex justify-between gap-2">
                    <span>{periodName(season, indexOf(w.week))}</span>
                    <span className="text-right text-foreground">
                      {w.winners.map((x, i) => (
                        <span key={x.user_id}>{i > 0 && ", "}<UserLink username={x.username}>{x.display_name}</UserLink></span>
                      ))}{" "}({w.winners[0]?.balance.toLocaleString()})
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>}
          {champions.length > 0 && (
            <div className="card p-4">
              <h2 className="mb-2 font-bold">Past seasons 🏆</h2>
              <ul className="grid gap-1 text-sm">
                {champions.map(({ season: ps, champion }) => (
                  <li key={ps.id} className="flex justify-between gap-2">
                    <span className="text-muted">Season {ps.number}</span>
                    <span className="text-right">
                      {champion ? <><UserLink username={champion.username}>{champion.display_name}</UserLink> <span className="tabular text-xs text-win">{signed(champion.net)}</span></> : "No winner"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <LeaveRivalry leagueId={league.id} name={league.name} />
        </aside>
      </div>
    </div>
  );
}

function signed(n: number) {
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toLocaleString()}`;
}

const MEDAL = ["🏆", "🥈", "🥉"];

function SeasonBanner({ season, status, startsAt, top, me, isOwner, leagueId, bettingOpen }: {
  season: Season; status: "upcoming" | "over"; startsAt: number; top: PodiumSpot[]; me: number; isOwner: boolean;
  leagueId: number; bettingOpen?: boolean;
}) {
  const what = season.periods === 1 ? "The challenge" : `Season ${season.number}`;
  return (
    <section className="card grid gap-2 border-brand/50 p-4">
      {status === "upcoming" ? (
        <>
          <h2 className="font-bold">
            {season.periods === 1 ? "Challenge" : `Season ${season.number}`} starts {dayLabel(season.start_key)}
            <span className="sr-only"> (<LocalTime t={startsAt} />)</span>
          </h2>
          <p className="text-sm text-muted">
            {season.periods === 1
              ? `One challenge lasting ${durationText(season.period_days)}. Everyone starts with ${season.bankroll.toLocaleString()} tokens; most at the end wins.`
              : `${season.periods} challenges, each lasting ${durationText(season.period_days)}. Tokens: ${tokensSummary(season)}.`}
          </p>
          {bettingOpen && (
            <p className="text-sm font-semibold text-win">Betting is already open, so get your picks in early.</p>
          )}
        </>
      ) : (
        <>
          <h2 className="text-lg font-black tracking-tight">
            {what} is over{top[0] ? <>: <span className="text-gold">{top.filter((t) => t.place === 1).map((t, i) => (
              <span key={t.id}>{i > 0 && " & "}<UserLink username={t.username}>{t.display_name}</UserLink></span>
            ))}</span> {top.filter((t) => t.place === 1).length > 1 ? "share the crown" : "takes the crown"} 🏆</> : ""}
          </h2>
          {top.length > 0 && (
            <ol className="grid gap-2 sm:grid-cols-3">
              {top.map((t) => (
                <li
                  key={t.id}
                  className={`flex items-center gap-3 rounded-xl border p-3 ${t.place === 1 ? "border-gold/60 bg-gold/10" : "border-line bg-card-2"} ${t.id === me ? "ring-1 ring-brand" : ""}`}
                >
                  <span className="text-2xl leading-none" aria-label={`Place ${t.place}`}>{MEDAL[t.place - 1]}</span>
                  <div className="min-w-0">
                    <div className="truncate font-semibold"><UserLink username={t.username}>{t.display_name}</UserLink>{t.id === me ? " (you)" : ""}</div>
                    <div className={`tabular text-sm ${t.net > 0 ? "text-win" : t.net < 0 ? "text-loss" : "text-muted"}`}>
                      {t.net > 0 ? "+" : t.net < 0 ? "−" : ""}{Math.abs(t.net).toLocaleString()} tokens
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
          <p className="text-sm text-muted">
            {isOwner ? "Set up the next one whenever your crew is ready." : "The board opens again when the owner starts the next one."}
          </p>
        </>
      )}
      {isOwner && (
        <Link href={`/rivalry/${leagueId}/settings`} className="btn w-fit">
          {status === "over" ? "Start the next one →" : "Edit season settings"}
        </Link>
      )}
    </section>
  );
}

function SeasonTable({ rows, me, season, anyPlayed, over }: {
  rows: SeasonRow[]; me: number; season: Season; anyPlayed: boolean; over: boolean;
}) {
  return (
    <section className="group/more card overflow-hidden">
      <h2 className="border-b border-line px-4 py-3 font-bold">Season {season.number} leaderboard{over ? " (final)" : ""}</h2>
      {!anyPlayed ? (
        <p className="px-4 py-6 text-sm text-muted">Season totals show up once the first challenge starts.</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-2">#</th>
              <th className="py-2">Player</th>
              <th className="py-2 text-right">Season +/-</th>
              <th className="py-2 text-right">Crowns</th>
              <th className="hidden py-2 text-right sm:table-cell">Best</th>
              <th className="px-4 py-2 text-right">Played</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {rows.map((r, i) => (
              <tr key={r.id} className={`border-t border-line ${r.id === me ? "bg-brand/10" : ""} ${i < 3 || r.id === me ? "" : EXTRA_ROW}`}>
                <td className="px-4 py-2.5 text-muted">{i === 0 && r.played > 0 ? "🏆" : i + 1}</td>
                <td className="py-2.5 font-semibold"><UserLink username={r.username}>{r.display_name}</UserLink></td>
                <td className={`py-2.5 text-right font-semibold ${r.net > 0 ? "text-win" : r.net < 0 ? "text-loss" : "text-muted"}`}>
                  {signed(r.net)}
                </td>
                <td className="py-2.5 text-right text-gold">{r.crowns ? `👑 ${r.crowns}` : <span className="text-muted">0</span>}</td>
                <td className="hidden py-2.5 text-right text-muted sm:table-cell">{r.best === null ? "–" : signed(r.best)}</td>
                <td className="px-4 py-2.5 text-right text-muted">{r.played}/{season.periods}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {anyPlayed && <ShowMore count={rows.filter((r, i) => !(i < 3 || r.id === me)).length} noun="player" />}
      <p className="border-t border-line px-4 py-2 text-xs text-muted">
        Net tokens won across every challenge this season (bets still in play count at their stake). Most at the end of the season wins it.
      </p>
    </section>
  );
}

function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-[18px]" aria-hidden>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

/** Sample-data mode only: end a game now so you can watch it settle. */
function SimFinal({ leagueId, gameId }: { leagueId: number; gameId: string }) {
  if (!isMock()) return null;
  return (
    <form action={simulateFinish}>
      <input type="hidden" name="league_id" value={leagueId} />
      <input type="hidden" name="game_id" value={gameId} />
      <SubmitButton className="btn-ghost text-xs" pendingText="Simulating…">⏩ Sim final</SubmitButton>
    </form>
  );
}

function Score({ b }: { b: { home: string; away: string; home_score: number | null; away_score: number | null } }) {
  if (b.home_score == null) return null;
  return <span className="text-muted"> · Final {b.away_score}–{b.home_score}</span>;
}

const STATUS_STYLE: Record<string, string> = {
  won: "bg-win/15 text-win",
  lost: "bg-loss/15 text-loss",
  push: "bg-muted/15 text-muted",
  pending: "bg-gold/15 text-gold",
  cashed: "bg-brand/15 text-brand",
};

function BetItem({ b, mine, now, tag, extra, logos }: {
  b: BetRow; mine?: boolean; now: number; tag?: string; extra?: boolean; logos: LogoMap;
}) {
  const started = b.commence_time <= now;
  const live = b.status === "pending" && started;
  const offer = mine && b.status === "pending" && !started ? cashOutOffer(b, JSON.parse(b.markets)) : null;
  return (
    <li className={`flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm ${extra ? "hidden group-has-[.more-toggle:checked]/more:flex" : "flex"}`}>
      <span className={`rounded px-2 py-0.5 text-xs font-semibold uppercase ${STATUS_STYLE[b.status]}`}>
        {live ? "live" : b.status}
      </span>
      {tag && <span className="rounded bg-brand/15 px-2 py-0.5 text-xs font-semibold text-brand">{tag}</span>}
      <div className="min-w-[12rem] flex-1">
        <div className="font-semibold">
          {!mine && <span className="text-muted"><UserLink username={b.username}>{b.display_name}</UserLink>: </span>}
          <TeamLogo src={logoFor(logos, b.sport_key, b.selection)} className="mr-1.5 size-5 align-[-0.3em]" />
          {describePick(b.market, b.selection, b.point)} <span className="text-muted">({formatPrice(b.price)})</span>
        </div>
        <div className="text-xs text-muted">
          {b.away} @ {b.home} · <LocalTime t={b.commence_time} />
          <Score b={b} />
        </div>
        {b.status === "pending" && (
          <div className="text-xs text-muted">
            🔒 Locked in{started ? " until it settles" : mine ? ": no cancels, but you can cash out before kickoff" : ""}
          </div>
        )}
      </div>
      <div className="tabular ml-auto text-right">
        <div>{b.stake.toLocaleString()} 🪙</div>
        {b.status === "won" && <div className="text-xs text-win">+{(b.payout - b.stake).toLocaleString()}</div>}
        {b.status === "cashed" && (
          <div className={`text-xs ${b.payout >= b.stake ? "text-win" : "text-loss"}`}>
            cashed {b.payout.toLocaleString()} ({b.payout >= b.stake ? "+" : "−"}{Math.abs(b.payout - b.stake).toLocaleString()})
          </div>
        )}
      </div>
      {offer !== null && <CashOutButton betId={b.id} offer={offer} stake={b.stake} />}
      {b.status === "pending" && <SimFinal leagueId={b.league_id} gameId={b.game_id} />}
      {mine && b.status === "won" && (
        <form action={shareWin}>
          <input type="hidden" name="kind" value="bet" />
          <input type="hidden" name="id" value={b.id} />
          <SubmitButton className="btn-ghost text-xs">Share win</SubmitButton>
        </form>
      )}
    </li>
  );
}

function ChallengeItem({ c, me, now, extra, logos }: {
  c: ChallengeRow; me: number; now: number; extra?: boolean; logos: LogoMap;
}) {
  // Each side's team (none on over/under, where both sides are the same game).
  const mySideTeam = c.market === "totals" ? null : c.selection;
  const otherSideTeam = mySideTeam === null ? null : mySideTeam === c.home ? c.away : c.home;
  const challengerPick = describePick(c.market, c.selection, c.point);
  const opponentPick = otherPick(c.market, c.selection, c.point, c.home, c.away);
  const pot = c.challenger_stake + c.opponent_stake;
  const canAccept = c.status === "open" && c.challenger_id !== me && (c.opponent_id === null || c.opponent_id === me);
  const label =
    c.status === "open" ? (c.opponent_id ? "pending" : "open")
    : c.status === "accepted" ? (c.commence_time <= now ? "live" : "on")
    : c.status === "settled" ? (c.winner_id === me ? "won" : c.challenger_id === me || c.opponent_id === me ? "lost" : "final")
    : c.status;
  const style =
    label === "won" ? STATUS_STYLE.won
    : label === "lost" ? STATUS_STYLE.lost
    : ["open", "pending", "on", "live"].includes(label) ? STATUS_STYLE.pending
    : STATUS_STYLE.push;
  const winnerName = c.winner_id === c.challenger_id ? c.challenger : c.opponent;

  return (
    <li className={`gap-2 px-4 py-3 text-sm ${extra ? "hidden group-has-[.more-toggle:checked]/more:grid" : "grid"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded px-2 py-0.5 text-xs font-semibold uppercase ${style}`}>{label}</span>
        <span className="text-xs text-muted">
          {c.away} @ {c.home} · <LocalTime t={c.commence_time} />
          <Score b={c} />
        </span>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div className="rounded-lg bg-card-2 px-3 py-2">
          <div className="font-semibold"><UserLink username={c.challenger_username}>{c.challenger}</UserLink></div>
          <div className="flex items-center gap-1.5">
            <TeamLogo src={mySideTeam ? logoFor(logos, c.sport_key, mySideTeam) : null} />
            {challengerPick}
          </div>
          <div className="tabular text-xs text-muted">risks {c.challenger_stake.toLocaleString()}</div>
        </div>
        <div className="text-center text-xs text-muted">vs<br /><span className="tabular text-gold">{pot.toLocaleString()}</span></div>
        <div className="rounded-lg bg-card-2 px-3 py-2">
          <div className="font-semibold">{c.opponent && c.opponent_username ? <UserLink username={c.opponent_username}>{c.opponent}</UserLink> : "Anyone"}</div>
          <div className="flex items-center gap-1.5">
            <TeamLogo src={otherSideTeam ? logoFor(logos, c.sport_key, otherSideTeam) : null} />
            {opponentPick}
          </div>
          <div className="tabular text-xs text-muted">risks {c.opponent_stake.toLocaleString()}</div>
        </div>
      </div>
      {c.status === "open" && (
        <div className="text-xs text-muted">No house edge · tokens come out of both balances only when it’s accepted</div>
      )}
      {c.status === "accepted" && (
        <div className="text-xs text-muted">🔒 Locked in: accepted bets can’t be cancelled by either side.</div>
      )}
      {c.status === "void" && (
        <div className="text-xs text-muted">Called off: {c.challenger} didn’t have enough tokens left when it was accepted.</div>
      )}
      {c.status === "settled" && (
        <div className="text-xs text-muted">🏆 {winnerName} took the {pot.toLocaleString()}-token pot</div>
      )}
      <div className="flex flex-wrap gap-2">
        {canAccept && (
          <form action={respondChallenge}>
            <input type="hidden" name="challenge_id" value={c.id} />
            <input type="hidden" name="action" value="accept" />
            <SubmitButton className="btn px-3 py-1.5">Accept: risk {c.opponent_stake.toLocaleString()}</SubmitButton>
          </form>
        )}
        {c.status === "open" && c.opponent_id === me && (
          <form action={respondChallenge}>
            <input type="hidden" name="challenge_id" value={c.id} />
            <input type="hidden" name="action" value="decline" />
            <SubmitButton className="btn-ghost">Decline</SubmitButton>
          </form>
        )}
        {c.status === "open" && c.challenger_id === me && (
          <form action={respondChallenge}>
            <input type="hidden" name="challenge_id" value={c.id} />
            <input type="hidden" name="action" value="cancel" />
            <SubmitButton className="btn-ghost">Cancel challenge</SubmitButton>
          </form>
        )}
        {c.status === "accepted" && <SimFinal leagueId={c.league_id} gameId={c.game_id} />}
        {c.status === "settled" && c.winner_id === me && (
          <form action={shareWin}>
            <input type="hidden" name="kind" value="challenge" />
            <input type="hidden" name="id" value={c.id} />
            <SubmitButton className="btn-ghost text-xs">Share win</SubmitButton>
          </form>
        )}
      </div>
    </li>
  );
}
