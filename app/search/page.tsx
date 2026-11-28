import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { searchPeople, suggestedPeople, type PersonResult } from "@/lib/search";
import { discoverTeams } from "@/lib/teams";
import { toggleFollow } from "../actions";
import { Avatar } from "@/components/PostCard";
import { TeamCard } from "@/components/TeamCard";
import { SearchBox } from "@/components/SearchBox";
import { SubmitButton } from "@/components/ui";

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const user = await requireUser();
  const raw = (await searchParams).q;
  const q = typeof raw === "string" ? raw.trim().slice(0, 50) : "";

  const [people, teams] = q
    ? await Promise.all([searchPeople(user.id, q), discoverTeams(user.id, q.replace(/^t\//i, ""))])
    : await Promise.all([suggestedPeople(user.id), discoverTeams(user.id, "")]);
  const shownPeople = people.filter((p) => q || p.id !== user.id);
  const shownTeams = q ? teams : teams.slice(0, 6);

  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <div className="grid gap-3">
        <h1 className="text-2xl font-bold">Search</h1>
        <SearchBox initial={q} />
      </div>

      <section aria-labelledby="people-h">
        <h2 id="people-h" className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
          {q ? "People" : "People to follow"}
        </h2>
        {shownPeople.length === 0 ? (
          <p className="text-sm text-muted">{q ? `No one matches “${q}”.` : "You’re following everyone. Nice."}</p>
        ) : (
          <ul className="grid gap-2">
            {shownPeople.map((p) => <PersonRow key={p.id} p={p} me={user.id} />)}
          </ul>
        )}
      </section>

      <section aria-labelledby="teams-h">
        <h2 id="teams-h" className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
          {q ? "Teams" : "Popular teams"}
        </h2>
        {shownTeams.length === 0 ? (
          <p className="text-sm text-muted">
            {q ? <>No teams match “{q}”. <Link href="/teams" className="text-brand hover:underline">Start one</Link>?</> : "No teams to suggest yet."}
          </p>
        ) : (
          <ul className="grid gap-2">
            {shownTeams.map((t) => <TeamCard key={t.id} team={t} />)}
          </ul>
        )}
      </section>
    </div>
  );
}

function PersonRow({ p, me }: { p: PersonResult; me: number }) {
  return (
    <li className="card flex items-center gap-3 p-3">
      <Link href={`/u/${p.username}`} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar name={p.display_name} src={p.avatar} size="size-10" />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate font-semibold">{p.display_name}</span>
            {p.follows_viewer && <span className="shrink-0 rounded bg-card-2 px-1.5 py-0.5 text-[11px] text-muted">Follows you</span>}
          </div>
          <div className="truncate text-xs text-muted">
            @{p.username} · {p.followers.toLocaleString()} follower{p.followers === 1 ? "" : "s"}
            {p.bio ? ` · ${p.bio}` : ""}
          </div>
        </div>
      </Link>
      {p.id !== me && (
        <form action={toggleFollow}>
          <input type="hidden" name="user_id" value={p.id} />
          <SubmitButton className={p.viewer_follows ? "btn-ghost" : "btn px-3 py-1.5"} pendingText="…">
            {p.viewer_follows ? "Following" : "Follow"}
          </SubmitButton>
        </form>
      )}
    </li>
  );
}
