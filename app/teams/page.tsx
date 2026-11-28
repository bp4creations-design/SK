import { requireUser } from "@/lib/auth";
import { discoverTeams, ensureLeagueTeams, teamsOf } from "@/lib/teams";
import { createTeam } from "../actions";
import { ActionForm, SubmitButton } from "@/components/ui";
import { TeamCard } from "@/components/TeamCard";
import { Explainer } from "@/components/Explainer";

export default async function TeamsPage({ searchParams }: PageProps<"/teams">) {
  const user = await requireUser();
  const { q: rawQ } = await searchParams;
  const q = typeof rawQ === "string" ? rawQ.trim().slice(0, 50) : "";
  await ensureLeagueTeams(user.id);
  const [mine, discover] = await Promise.all([teamsOf(user.id, user.id), discoverTeams(user.id, q)]);

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_300px]">
      <div className="grid content-start gap-6">
        {mine.length === 0 && (
          <Explainer
            title="What’s a team?"
            intro="Teams are communities on NXTPIXS: one for your sport, your squad, or just your group chat. Join as many as you like."
            points={[
              { icon: "💬", title: "Post where it counts", text: "Share a win into a team so the people who care see it first, right in the team’s feed." },
              { icon: "🌐", title: "Public or private", text: "Anyone can find and join public teams. Private teams are invite-link only." },
              { icon: "🛡️", title: "Run your own", text: "Start a team and you’re the owner. Make mods and keep the posts on topic." },
              { icon: "⚔️", title: "Built into rivalries", text: "Every Team Rivalry comes with its own private team for trash talk." },
            ]}
            next="Join one below, or start your own team to get going."
          />
        )}
        <section>
          <h1 className="mb-3 text-2xl font-bold">Your teams</h1>
          {mine.length === 0 ? (
            <p className="text-sm text-muted">You haven’t joined any teams yet.</p>
          ) : (
            <ul className="grid gap-2">
              {mine.map((t) => <TeamCard key={t.id} team={t} />)}
            </ul>
          )}
        </section>

        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">{q ? `Results for “${q}”` : "Discover teams"}</h2>
            <form className="flex gap-2" role="search">
              <input name="q" defaultValue={q} placeholder="Search teams" aria-label="Search teams" className="w-44" />
              <button className="btn-ghost">Search</button>
            </form>
          </div>
          {discover.length === 0 ? (
            <p className="text-sm text-muted">{q ? "No teams match that." : "No other teams yet. Start one!"}</p>
          ) : (
            <ul className="grid gap-2">
              {discover.map((t) => <TeamCard key={t.id} team={t} />)}
            </ul>
          )}
        </section>
      </div>

      <aside className="card h-fit p-4">
        <h2 className="mb-3 font-bold">Start a team</h2>
        <ActionForm action={createTeam} className="grid gap-2">
          <label className="grid gap-1 text-sm text-muted">
            Handle
            <div className="flex items-center gap-1">
              <span className="text-foreground">t/</span>
              <input name="slug" placeholder="nfl_sweats" required maxLength={21} pattern="[A-Za-z0-9_]{3,21}" className="flex-1" />
            </div>
          </label>
          <input name="name" placeholder="Display name (e.g. NFL Sweats)" maxLength={50} />
          <textarea name="description" placeholder="What’s this team about?" rows={2} maxLength={300} />
          <fieldset className="grid gap-1 text-sm">
            <legend className="mb-1 text-muted">Who can see it?</legend>
            <label className="flex items-center gap-2">
              <input type="radio" name="privacy" value="public" defaultChecked className="w-auto" /> 🌐 Public: anyone can find and join
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="privacy" value="private" className="w-auto" /> 🔒 Private: invite link only
            </label>
          </fieldset>
          <p className="text-xs text-muted">You’ll be the owner and can change this anytime.</p>
          <SubmitButton pendingText="Creating…">Create team</SubmitButton>
        </ActionForm>
      </aside>
    </div>
  );
}
