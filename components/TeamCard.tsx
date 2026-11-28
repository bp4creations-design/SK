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

export function PrivacyBadge({ isPrivate }: { isPrivate: boolean }) {
  return isPrivate ? (
    <span className="shrink-0 rounded bg-card-2 px-1.5 py-0.5 text-[11px] font-semibold text-muted" title="Only members can see this team">
      🔒 Private
    </span>
  ) : null;
}

export function RoleBadge({ role }: { role: string | null }) {
  if (role === "owner") return <span className="text-xs text-gold" title="Owner">👑 Owner</span>;
  if (role === "mod") return <span className="text-xs text-brand" title="Moderator">🛡️ Mod</span>;
  return null;
}

/** Join / leave. Private teams without a way in show nothing (they need the invite link). */
export function JoinButton({
  team,
  compact,
  canJoin = true,
}: {
  team: Pick<Team, "id" | "joined">;
  compact?: boolean;
  canJoin?: boolean;
}) {
  if (!team.joined && !canJoin) return null;
  return (
    <form action={toggleTeam}>
      <input type="hidden" name="team_id" value={team.id} />
      <SubmitButton
        className={team.joined ? "btn-ghost" : compact ? "btn px-3 py-1.5" : "btn"}
        pendingText="…"
      >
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
            <PrivacyBadge isPrivate={!!team.is_private} />
            <RoleBadge role={team.my_role} />
          </div>
          <div className="truncate text-xs text-muted">
            t/{team.slug} · {team.member_count.toLocaleString()} member{team.member_count === 1 ? "" : "s"}
            {team.description ? ` · ${team.description}` : ""}
          </div>
        </div>
      </Link>
      {/* Private teams only list for members (or rivalry members), who can always rejoin. */}
      <JoinButton team={team} compact />
    </li>
  );
}
