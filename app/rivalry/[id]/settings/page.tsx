import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import {
  challengeTokens,
  getLeague,
  isMember,
  joinRequests,
  liveChallenge,
  members,
  periodName,
  periodRange,
  SEASON_LIMITS,
  seasonEndKey,
  seasonHasAction,
} from "@/lib/leagues";
import { one } from "@/lib/db";
import { addDays, dayKey, dayLabel, requestNow } from "@/lib/week";
import { respondJoinRequest, startNextSeason, updateRivalrySettings } from "../../../actions";
import { ActionForm, SubmitButton } from "@/components/ui";
import { SeasonFields } from "@/components/SeasonFields";
import { EndRivalryButton } from "@/components/EndRivalryButton";
import { RemoveMemberButton } from "@/components/RemoveMemberButton";
import { Avatar } from "@/components/PostCard";
import { UserLink } from "@/components/UserLink";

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
  const [requests, roster] = await Promise.all([joinRequests(league.id), members(league.id)]);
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
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm text-muted">Who can join?</legend>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input type="radio" name="privacy" value="public" defaultChecked={!league.is_private} className="mt-1 w-auto" />
              <span><b>🌐 Public</b> <span className="text-muted">Anyone with the invite code joins right away, and it’s listed for others to find.</span></span>
            </label>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input type="radio" name="privacy" value="private" defaultChecked={!!league.is_private} className="mt-1 w-auto" />
              <span><b>🔒 Private</b> <span className="text-muted">The invite link sends you a request, and you approve who gets in.</span></span>
            </label>
          </fieldset>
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

      {(league.is_private || requests.length > 0) && (
        <section id="requests" className="card scroll-mt-20 p-4">
          <h2 className="font-bold">
            Join requests{requests.length ? <span className="font-normal text-muted"> · {requests.length}</span> : null}
          </h2>
          {requests.length === 0 ? (
            <p className="mt-1 text-sm text-muted">No one’s waiting. Share the invite link and requests show up here.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {requests.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <Avatar name={r.display_name} src={r.avatar} size="size-8" />
                  <div className="min-w-0 flex-1 text-sm">
                    <UserLink username={r.username} className="font-semibold">{r.display_name}</UserLink>
                    <span className="text-muted"> @{r.username}</span>
                  </div>
                  <form action={respondJoinRequest}>
                    <input type="hidden" name="league_id" value={league.id} />
                    <input type="hidden" name="user_id" value={r.id} />
                    <input type="hidden" name="action" value="approve" />
                    <SubmitButton className="btn px-3 py-1.5">Approve</SubmitButton>
                  </form>
                  <form action={respondJoinRequest}>
                    <input type="hidden" name="league_id" value={league.id} />
                    <input type="hidden" name="user_id" value={r.id} />
                    <input type="hidden" name="action" value="deny" />
                    <SubmitButton className="btn-ghost">Deny</SubmitButton>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="card p-4">
        <h2 className="font-bold">Members <span className="font-normal text-muted">· {roster.length}</span></h2>
        <ul className="mt-2 divide-y divide-line">
          {roster.map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-2.5 text-sm">
              <div className="min-w-0 flex-1">
                <UserLink username={m.username} className="font-semibold">{m.display_name}</UserLink>
                <span className="text-muted"> @{m.username}</span>
                {m.id === league.owner_id && <span className="ml-2 text-xs text-gold">👑 Owner</span>}
              </div>
              {m.id !== league.owner_id && <RemoveMemberButton leagueId={league.id} userId={m.id} name={m.display_name} />}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted">
          Members with bets still in play can be removed once those settle.
        </p>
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
