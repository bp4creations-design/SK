import Link from "next/link";
import { toggleTeam } from "@/app/actions";
import type { Team } from "@/lib/teams";
import { SubmitButton } from "./ui";

export function TeamIcon({ name, size = "size-10 text-base" }: { name: string; size?: string }) {
  return (
    <div className={`grid ${size} shrink-0 place-items-center rounded-xl bg-brand/20 font-black uppercase text-brand`}>
      {name.slice(0, 1)}
    </div>
  );
}

export function RivalryBadge() {
  return (
    <span className="shrink-0 rounded bg-gold/15 px-1.5 py-0.5 text-[11px] font-semibold text-gold" title="A Team Rivalry’s sub, members only">
      ⚔️ Rivalry
    </span>
  );
}

export function JoinButton({ team, compact }: { team: Pick<Team, "id" | "joined">; compact?: boolean }) {
  return (
    <form action={toggleTeam}>
      <input type="hidden" name="team_id" value={team.id} />
      <SubmitButton className={team.joined ? "btn-ghost" : compact ? "btn px-3 py-1.5" : "btn"} pendingText="…">
        {team.joined ? "Joined ✓" : "Join"}
      </SubmitButton>
    </form>
  );
}

export function TeamCard({ team }: { team: Team }) {
  return (
    <li className="card flex items-center gap-3 p-3">
      <Link href={`/teams/${team.slug}`} className="flex min-w-0 flex-1 items-center gap-3">
        <TeamIcon name={team.name} />
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate font-semibold">{team.name}</span>
            {team.league_id && <RivalryBadge />}
          </div>
          <div className="truncate text-xs text-muted">
            t/{team.slug} · {team.member_count.toLocaleString()} member{team.member_count === 1 ? "" : "s"}
            {team.description ? ` · ${team.description}` : ""}
          </div>
        </div>
      </Link>
      <JoinButton team={team} compact />
    </li>
  );
}
