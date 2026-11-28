import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { requireUser } from "@/lib/auth";
import { isMember } from "@/lib/leagues";
import { commentsFor, teamPosts } from "@/lib/posts";
import { ensureTeamInvite, isMod, teamBySlug, teamMembers } from "@/lib/teams";
import { requestNow } from "@/lib/week";
import { setTeamPrivacy, setTeamRole, transferTeam } from "../../actions";
import { PostCard } from "@/components/PostCard";
import { PostComposer } from "@/components/PostComposer";
import { JoinButton, PrivacyBadge, RivalryBadge, RoleBadge, TeamIcon } from "@/components/TeamCard";
import { CopyButton } from "@/components/CopyButton";
import { SubmitButton } from "@/components/ui";

export default async function TeamPage({ params }: PageProps<"/teams/[slug]">) {
  const user = await requireUser();
  const team = await teamBySlug(decodeURIComponent((await params).slug), user.id);
  if (!team) notFound();

  const mod = isMod(team.my_role);
  const isOwner = team.my_role === "owner";
  const [posts, members] = await Promise.all([teamPosts(team.id, user.id), teamMembers(team.id)]);
  const comments = await commentsFor(posts.map((p) => p.id), user.id);
  const now = requestNow();
  // Private teams can be joined with the button only by members of the team's rivalry.
  const canJoin = !team.is_private || (team.league_id !== null && (await isMember(team.league_id, user.id)));

  let inviteUrl: string | null = null;
  if (mod && team.is_private) {
    const code = await ensureTeamInvite(team.id);
    const h = await headers();
    inviteUrl = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}/teams/join/${code}`;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
      <div className="grid content-start gap-5">
        <section className="card flex flex-wrap items-center gap-4 p-5">
          <TeamIcon name={team.name} size="size-16 text-2xl" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-2xl font-black tracking-tight">{team.name}</h1>
              {team.league_id && <RivalryBadge />}
              <PrivacyBadge isPrivate={!!team.is_private} />
            </div>
            <p className="text-sm text-muted">
              t/{team.slug} · {team.member_count.toLocaleString()} member{team.member_count === 1 ? "" : "s"} ·{" "}
              {team.post_count.toLocaleString()} post{team.post_count === 1 ? "" : "s"}
              {team.my_role && team.my_role !== "member" && (
                <> · <RoleBadge role={team.my_role} /></>
              )}
            </p>
            {team.description && <p className="mt-2 text-sm">{team.description}</p>}
            {team.league_id && (
              <Link href={`/rivalry/${team.league_id}`} className="mt-2 inline-block text-sm font-semibold text-brand hover:underline">
                ⚔️ Standings, bets and challenges →
              </Link>
            )}
          </div>
          <JoinButton team={team} canJoin={canJoin} />
        </section>

        {team.joined ? (
          <PostComposer teamId={team.id} title={`Post in t/${team.slug}`} />
        ) : (
          <p className="card p-4 text-sm text-muted">Join t/{team.slug} to post here.</p>
        )}

        {posts.length === 0 ? (
          <p className="py-10 text-center text-muted">No posts in this team yet.</p>
        ) : (
          posts.map((p) => (
            <PostCard
              key={p.item_key}
              post={p}
              comments={comments.get(p.id) ?? []}
              viewerId={user.id}
              now={now}
              canModerate={mod}
            />
          ))
        )}
      </div>

      <aside className="grid h-fit gap-4">
        {mod && (
          <section className="card grid gap-3 p-4">
            <h2 className="font-bold">🛡️ Moderator tools</h2>
            <div>
              <p className="mb-2 text-sm text-muted">Who can see and join this team?</p>
              <div className="grid grid-cols-2 gap-2">
                {(["public", "private"] as const).map((p) => {
                  const active = (p === "private") === !!team.is_private;
                  return (
                    <form key={p} action={setTeamPrivacy}>
                      <input type="hidden" name="team_id" value={team.id} />
                      <input type="hidden" name="privacy" value={p} />
                      <SubmitButton className={`w-full ${active ? "btn" : "btn-ghost"}`} pendingText="…">
                        {p === "public" ? "🌐 Public" : "🔒 Private"}
                      </SubmitButton>
                    </form>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-muted">
                {team.is_private
                  ? team.league_id
                    ? "Hidden from everyone outside the rivalry. Rivalry members can always join; others need the invite link."
                    : "Hidden from non-members. People join with the invite link below."
                  : "Anyone can find this team, read it and join."}
              </p>
            </div>
            {inviteUrl && (
              <div className="border-t border-line pt-3">
                <p className="mb-2 text-sm text-muted">Invite link (only mods see this)</p>
                <CopyButton text={inviteUrl} label="Copy invite link" />
              </div>
            )}
          </section>
        )}

        <section className="card p-4">
          <h2 className="mb-3 font-bold">Members</h2>
          <ul className="grid gap-2 text-sm">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-2">
                <Link href={`/u/${m.username}`} className="min-w-0 flex-1 truncate hover:text-brand">
                  {m.display_name}
                </Link>
                <RoleBadge role={m.role} />
                {mod && m.id !== user.id && m.role === "member" && (
                  <RoleForm action={setTeamRole} teamId={team.id} userId={m.id} role="mod" label="Make mod" />
                )}
                {isOwner && m.id !== user.id && m.role === "mod" && (
                  <>
                    <RoleForm action={setTeamRole} teamId={team.id} userId={m.id} role="member" label="Remove mod" />
                    <RoleForm action={transferTeam} teamId={team.id} userId={m.id} label="Make owner" />
                  </>
                )}
              </li>
            ))}
          </ul>
          {team.member_count > members.length && (
            <p className="mt-2 text-xs text-muted">+{team.member_count - members.length} more</p>
          )}
          {isOwner && (
            <p className="mt-3 border-t border-line pt-3 text-xs text-muted">
              You own this team. If you leave, it passes to the longest-serving mod (or member).
            </p>
          )}
        </section>
      </aside>
    </div>
  );
}

function RoleForm({
  action,
  teamId,
  userId,
  role,
  label,
}: {
  action: (fd: FormData) => Promise<void>;
  teamId: number;
  userId: number;
  role?: string;
  label: string;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="team_id" value={teamId} />
      <input type="hidden" name="user_id" value={userId} />
      {role && <input type="hidden" name="role" value={role} />}
      <SubmitButton className="rounded px-1.5 py-0.5 text-xs text-muted hover:bg-card-2 hover:text-foreground" pendingText="…">
        {label}
      </SubmitButton>
    </form>
  );
}
