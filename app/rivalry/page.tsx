import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { myLeagues } from "@/lib/leagues";
import { createLeague, joinLeague } from "../actions";
import { ActionForm, SubmitButton } from "@/components/ui";

export default async function RivalryListPage() {
  const user = await requireUser();
  const leagues = await myLeagues(user.id);
  return (
    <div className="grid gap-6 md:grid-cols-[1fr_320px]">
      <section>
        <h1 className="mb-4 text-2xl font-bold">Your Team Rivalries</h1>
        {leagues.length === 0 && (
          <p className="card p-6 text-muted">
            You’re not in a Team Rivalry yet. Start one and send your friends the invite code, or join with a code someone sent you. Everyone gets the same tokens each week; most tokens at the end of the week wins.
          </p>
        )}
        <ul className="grid gap-3">
          {leagues.map((l) => (
            <li key={l.id}>
              <Link href={`/rivalry/${l.id}`} className="card flex items-center justify-between p-4 hover:border-brand">
                <div>
                  <div className="font-semibold">{l.name}</div>
                  <div className="text-sm text-muted">
                    {l.member_count} member{l.member_count === 1 ? "" : "s"} · {l.weekly_bankroll.toLocaleString()} tokens / week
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
            <label className="grid gap-1 text-sm text-muted">
              Tokens each player gets per week
              <input name="bankroll" type="number" defaultValue={1000} min={100} max={1000000} step={100} required />
            </label>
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
