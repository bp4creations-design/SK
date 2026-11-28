import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { joinTeamByCode } from "../../../actions";
import { ActionForm, SubmitButton } from "@/components/ui";
import { TeamIcon } from "@/components/TeamCard";

export default async function JoinTeamPage({ params }: PageProps<"/teams/join/[code]">) {
  const { code } = await params;
  const user = await getUser();
  if (!user) redirect(`/signup?next=/teams/join/${encodeURIComponent(code)}`);
  const team = await one<{ id: number; slug: string; name: string; description: string; members: number; joined: boolean }>(
    `SELECT t.id, t.slug, t.name, t.description,
       (SELECT COUNT(*)::int FROM team_members m WHERE m.team_id = t.id) AS members,
       EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = t.id AND m.user_id = ?) AS joined
     FROM teams t WHERE t.invite_code = ?`,
    user.id, code.toUpperCase(),
  );
  if (!team) return <p className="card mx-auto max-w-md p-6 text-muted">That invite link isn’t valid anymore.</p>;
  if (team.joined) redirect(`/teams/${team.slug}`);
  return (
    <div className="card mx-auto grid max-w-md justify-items-center gap-2 p-6 text-center">
      <TeamIcon name={team.name} size="size-14 text-xl" />
      <p className="text-muted">You’ve been invited to join</p>
      <h1 className="text-2xl font-bold">{team.name}</h1>
      <p className="text-sm text-muted">
        🔒 Private team · t/{team.slug} · {team.members} member{team.members === 1 ? "" : "s"}
      </p>
      {team.description && <p className="text-sm">{team.description}</p>}
      <ActionForm action={joinTeamByCode} className="mt-2 grid w-full gap-2">
        <input type="hidden" name="code" value={code} />
        <SubmitButton pendingText="Joining…">Join team</SubmitButton>
      </ActionForm>
    </div>
  );
}
