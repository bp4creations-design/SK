import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { lengthLabel, myLeagues, SEASON_LIMITS } from "@/lib/leagues";
import { addDays, dayKey, requestNow } from "@/lib/week";
import { SeasonFields } from "@/components/SeasonFields";
import { createLeague, joinLeague } from "../actions";
import { ActionForm, SubmitButton } from "@/components/ui";
import { Explainer } from "@/components/Explainer";

export default async function RivalryListPage() {
  const user = await requireUser();
  const leagues = await myLeagues(user.id);
  const today = dayKey(requestNow());
  return (
    <div className="grid gap-6 md:grid-cols-[1fr_320px]">
      <section>
        <h1 className="mb-4 text-2xl font-bold">Your Team Rivalries</h1>
        {leagues.length === 0 && (
          <Explainer
            title="What’s a Team Rivalry?"
            intro="A fantasy-style league for you and your friends. Everyone bets real DraftKings lines with free tokens, and the best picker takes the crown. No real money, ever."
            points={[
              { icon: "🪙", title: "Same tokens for everyone", text: "Each challenge, every player starts with the same stack. Bet it however you like." },
              { icon: "📅", title: "You set the schedule", text: "The creator picks how long a challenge lasts (a day to four weeks) and how many make a season." },
              { icon: "👑", title: "Crowns and champions", text: "Most tokens when a challenge ends wins the crown. Most winnings across the season is champion." },
              { icon: "🥊", title: "Call out a friend", text: "Go head-to-head on any game with the house edge removed. Winner takes the pot." },
            ]}
            next="Start a rivalry and send your friends the invite code, or join with a code someone sent you."
          />
        )}
        <ul className="grid gap-3">
          {leagues.map((l) => (
            <li key={l.id}>
              <Link href={`/rivalry/${l.id}`} className="card flex items-center justify-between p-4 hover:border-brand">
                <div>
                  <div className="font-semibold">{l.name}</div>
                  <div className="text-sm text-muted">
                    {l.member_count} member{l.member_count === 1 ? "" : "s"} · {l.weekly_bankroll.toLocaleString()} tokens / {lengthLabel(l.period_days ?? 7)}
                  </div>
                </div>
                <span className="text-muted">→</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <aside className="grid content-start gap-4">
        <div className="card p-4">
          <h2 className="mb-3 font-bold">Start a rivalry</h2>
          <ActionForm action={createLeague} className="grid gap-2">
            <input name="name" placeholder="Rivalry name" required maxLength={50} />
            <SeasonFields
              start={today}
              minStart={today}
              maxStart={addDays(today, SEASON_LIMITS.maxLeadDays)}
              maxPeriods={SEASON_LIMITS.maxPeriods}
            />
            <SubmitButton pendingText="Creating…">Create rivalry</SubmitButton>
          </ActionForm>
        </div>
        <div className="card p-4">
          <h2 className="mb-3 font-bold">Join with a code</h2>
          <ActionForm action={joinLeague} className="grid gap-2">
            <input name="code" placeholder="e.g. K7Q2MX" required className="uppercase" maxLength={6} />
            <SubmitButton pendingText="Joining…">Join</SubmitButton>
          </ActionForm>
        </div>
      </aside>
    </div>
  );
}
