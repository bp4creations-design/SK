import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import {
  challengeTokens,
  getLeague,
  isMember,
  liveChallenge,
  periodName,
  periodRange,
  SEASON_LIMITS,
  seasonEndKey,
  seasonHasAction,
} from "@/lib/leagues";
import { one } from "@/lib/db";
import { addDays, dayKey, dayLabel, requestNow } from "@/lib/week";
import { startNextSeason, updateRivalrySettings } from "../../../actions";
import { ActionForm, SubmitButton } from "@/components/ui";
import { SeasonFields } from "@/components/SeasonFields";
import { EndRivalryButton } from "@/components/EndRivalryButton";

export default async function RivalrySettingsPage({ params }: PageProps<"/rivalry/[id]/settings">) {
  const user = await requireUser();
  const league = await getLeague(Number((await params).id));
  if (!league || !(await isMember(league.id, user.id))) notFound();
  if (league.owner_id !== user.id) {
    return (
      <div className="card p-6">
        <Link href={`/rivalry/${league.id}`} className="text-sm text-muted hover:text-foreground">← {league.name}</Link>
        <p className="mt-2 text-muted">Only the rivalry’s owner can change its settings.</p>
      </div>
    );
  }

  const now = requestNow();
  const { season, state } = await liveChallenge(league, now);
  const today = dayKey(now);
  const maxStart = addDays(today, SEASON_LIMITS.maxLeadDays);
  const prev = await one<{ start_key: string; period_days: number; periods: number }>(
    "SELECT start_key, period_days, periods FROM seasons WHERE league_id = ? AND number = ?",
    league.id, season.number - 1,
  );
  const prevEnd = prev ? seasonEndKey(prev) : null;
  const minStart = prevEnd && prevEnd > today ? prevEnd : today;
  // Tokens the next challenge hands out, and what the season ended on (carried into the next one).
  const nextTokens = challengeTokens(season, state.index + 1);
  const lastRefill = challengeTokens(season, Math.max(1, season.periods - 1));
  // Bets already in lock the dates and tokens even before it starts.
  const locked = state.status === "active" || (state.status === "upcoming" && (await seasonHasAction(season)));
  const nextStart = seasonEndKey(season) > today ? seasonEndKey(season) : today;

  return (
    <div className="mx-auto grid max-w-xl gap-6">
      <div>
        <Link href={`/rivalry/${league.id}`} className="text-sm text-muted hover:text-foreground">← {league.name}</Link>
        <h1 className="text-2xl font-bold">Rivalry settings</h1>

      </div>

      <section className="card grid gap-3 p-4">
        <div>
          <h2 className="font-bold">{season.periods === 1 ? "The challenge" : `Season ${season.number}`}</h2>
          <p className="text-sm text-muted">
            {state.status === "upcoming" && (
              locked
                ? <>Starts {dayLabel(season.start_key)}. Players already have bets in, so the dates and tokens are locked.</>
                : <>Starts {dayLabel(season.start_key)}. You can change anything until someone places a bet.</>
            )}
            {state.status === "active" && (
              <>
                Live now: {periodName(season, state.index)} of {season.periods} ({periodRange(season, state.index)}).
              </>
            )}
            {state.status === "over" && <>Finished {dayLabel(addDays(seasonEndKey(season), -1))}.</>}
          </p>
        </div>
        <ActionForm action={updateRivalrySettings} className="grid gap-3">
          <input type="hidden" name="league_id" value={league.id} />
          <label className="grid gap-1 text-sm text-muted">
            Rivalry name
            <input name="name" defaultValue={league.name} required maxLength={50} />
          </label>
          {state.status === "upcoming" && !locked && (
            <SeasonFields
              start={season.start_key}
              minStart={minStart}
              maxStart={maxStart}
              periodDays={season.period_days}
              periods={season.periods}
              bankroll={season.bankroll}
              refill={season.refill}
              betLead={season.bet_lead_days}
              maxPeriods={SEASON_LIMITS.maxPeriods}
            />
          )}
          {locked && (
            <SeasonFields
              start={season.start_key}
              minStart={season.start_key}
              maxStart={maxStart}
              periodDays={season.period_days}
              periods={season.periods}
              bankroll={season.bankroll}
              refill={nextTokens === season.bankroll ? null : nextTokens}
              betLead={season.bet_lead_days}
              maxPeriods={SEASON_LIMITS.maxPeriods}
              running={{ index: state.index }}
            />
          )}
          <SubmitButton pendingText="Saving…">Save</SubmitButton>
        </ActionForm>
      </section>

      {state.status !== "over" && (
        <section className="card grid gap-2 border-loss/40 p-4">
          <h2 className="font-bold">End it early</h2>
          <p className="text-sm text-muted">
            Wrapping up before the last day? Ending now closes betting and locks in the final standings. The top three
            get a congrats, and everyone sees the podium. Any bets still in play have to settle first.
          </p>
          <EndRivalryButton leagueId={league.id} name={league.name} />
        </section>
      )}

      {state.status === "over" && (
        <section className="card grid gap-3 p-4">
          <h2 className="font-bold">Start the next one</h2>
          <ActionForm action={startNextSeason} className="grid gap-3">
            <input type="hidden" name="league_id" value={league.id} />
            <SeasonFields
              start={nextStart}
              minStart={nextStart}
              maxStart={maxStart}
              periodDays={season.period_days}
              periods={season.periods}
              bankroll={season.bankroll}
              refill={lastRefill === season.bankroll ? null : lastRefill}
              betLead={season.bet_lead_days}
              maxPeriods={SEASON_LIMITS.maxPeriods}
            />
            <SubmitButton pendingText="Starting…">Start it</SubmitButton>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
