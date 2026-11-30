import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { hasRequested, isMember } from "@/lib/leagues";
import { joinLeague } from "../../actions";
import { ActionForm, SubmitButton } from "@/components/ui";

export default async function JoinPage({ params }: PageProps<"/join/[code]">) {
  const { code } = await params;
  const user = await getUser();
  if (!user) redirect(`/signup?next=/join/${encodeURIComponent(code)}`);
  const league = await one<{ id: number; name: string; weekly_bankroll: number; is_private: number; members: number }>(
    `SELECT id, name, weekly_bankroll, is_private,
       (SELECT COUNT(*)::int FROM league_members m WHERE m.league_id = l.id) AS members
     FROM leagues l WHERE invite_code = ?`,
    code.toUpperCase(),
  );
  if (!league) return <p className="card p-6 text-muted">That invite link isn’t valid.</p>;
  if (await isMember(league.id, user.id)) redirect(`/rivalry/${league.id}`);
  const asked = league.is_private ? await hasRequested(league.id, user.id) : false;

  return (
    <div className="card mx-auto max-w-md p-6 text-center">
      <p className="text-muted">You’ve been invited to the Team Rivalry</p>
      <h1 className="my-2 text-2xl font-bold">{league.name}</h1>
      <p className="mb-4 text-sm text-muted">
        {league.is_private ? "🔒 Private" : "🌐 Public"} · {league.members} member{league.members === 1 ? "" : "s"} · everyone
        starts each challenge with {league.weekly_bankroll.toLocaleString()} tokens.
      </p>
      {asked ? (
        <p className="rounded-lg bg-card-2 p-3 text-sm">
          ⏳ Request sent. The owner has to approve you, and you’ll get a notification when they do.
        </p>
      ) : (
        <ActionForm action={joinLeague} className="grid gap-2">
          <input type="hidden" name="code" value={code} />
          <SubmitButton pendingText={league.is_private ? "Sending…" : "Joining…"}>
            {league.is_private ? "Request to join" : "Join rivalry"}
          </SubmitButton>
          {league.is_private ? (
            <p className="text-xs text-muted">This rivalry is private, so the owner approves who joins.</p>
          ) : null}
        </ActionForm>
      )}
    </div>
  );
}
