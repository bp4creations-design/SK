import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import {
  challengeTokens,
  getLeague,
  isMember,
  durationText,
  liveChallenge,
  periodName,
  periodRange,
  SEASON_LIMITS,
  seasonEndKey,
  tokensSummary,
} from "@/lib/leagues";
import { one } from "@/lib/db";
import { addDays, dayKey, requestNow, shortDate } from "@/lib/week";
import { startNextSeason, updateRivalrySettings } from "../../../actions";
import { ActionForm, LocalTime, SubmitButton } from "@/components/ui";
import { SeasonFields } from "@/components/SeasonFields";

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
  const nextStart = seasonEndKey(season) > today ? seasonEndKey(season) : today;

  return (
    <div className="mx-auto grid max-w-xl gap-6">
      <div>
        <Link href={`/rivalry/${league.id}`} className="text-sm text-muted hover:text-foreground">← {league.name}</Link>
        <h1 className="text-2xl font-bold">Rivalry settings</h1>
        <p className="text-sm text-muted">
          A season is a run of back-to-back challenges. Everyone starts each challenge with the same tokens; most tokens at the end wins the challenge 👑, and the most net winnings across the season wins the season 🏆.
        </p>
      </div>

      <section className="card grid gap-3 p-4">
        <div>
          <h2 className="font-bold">Season {season.number}</h2>
          <p className="text-sm text-muted">
            {state.status === "upcoming" && <>Starts <LocalTime t={state.seasonStartsAt} />. You can change anything until then.</>}
            {state.status === "active" && (
              <>
                On {periodName(season, state.index)} of {season.periods} ({periodRange(season, state.index)}). Ends{" "}
                <LocalTime t={state.seasonEndsAt} />. While a season is running you can change its length, when betting opens, and the tokens handed out for later challenges; the current challenge keeps what it started with.
              </>
            )}
            {state.status === "over" && <>Finished <LocalTime t={state.seasonEndsAt} />.</>}
          </p>
          <p className="text-sm text-muted">
            {season.periods} challenges × {durationText(season.period_days)} · {tokensSummary(season)} · started {shortDate(season.start_key)}
          </p>
        </div>
        <ActionForm action={updateRivalrySettings} className="grid gap-3">
          <input type="hidden" name="league_id" value={league.id} />
          <label className="grid gap-1 text-sm text-muted">
            Rivalry name
            <input name="name" defaultValue={league.name} required maxLength={50} />
          </label>
          {state.status === "upcoming" && (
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
          {state.status === "active" && (
            <SeasonFields
              start={season.start_key}
              minStart={season.start_key}
              maxStart={maxStart}
              periodDays={season.period_days}
              periods={season.periods}
              bankroll={season.bankroll}
              refill={nextTokens === season.bankroll ? null : nextTokens}
              betLead={season.bet_lead_days}
              minPeriods={state.index + 1}
              maxPeriods={SEASON_LIMITS.maxPeriods}
              lockedExceptLength
            />
          )}
          {state.status === "active" && (
            <p className="text-xs text-muted">
              Set challenges to {state.index + 1} to end the season when {periodName(season, state.index)} ends.
            </p>
          )}
          <SubmitButton pendingText="Saving…">Save</SubmitButton>
        </ActionForm>
      </section>

      {state.status === "over" && (
        <section className="card grid gap-3 p-4">
          <h2 className="font-bold">Start Season {season.number + 1}</h2>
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
            <SubmitButton pendingText="Starting…">Start Season {season.number + 1}</SubmitButton>
          </ActionForm>
        </section>
      )}
    </div>
  );
}
