import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { one } from "@/lib/db";
import { isMember } from "@/lib/leagues";
import { joinLeague } from "../../actions";
import { ActionForm, SubmitButton } from "@/components/ui";

export default async function JoinPage({ params }: PageProps<"/join/[code]">) {
  const { code } = await params;
  const user = await getUser();
  if (!user) redirect(`/signup?next=/join/${encodeURIComponent(code)}`);
  const league = await one<{ id: number; name: string; weekly_bankroll: number }>(
    "SELECT id, name, weekly_bankroll FROM leagues WHERE invite_code = ?",
    code.toUpperCase(),
  );
  if (!league) return <p className="card p-6 text-muted">That invite link isn’t valid.</p>;
  if (await isMember(league.id, user.id)) redirect(`/rivalry/${league.id}`);
  return (
    <div className="card mx-auto max-w-md p-6 text-center">
      <p className="text-muted">You’ve been invited to the Team Rivalry</p>
      <h1 className="my-2 text-2xl font-bold">{league.name}</h1>
      <p className="mb-4 text-sm text-muted">
        Everyone starts each challenge with {league.weekly_bankroll.toLocaleString()} tokens.
      </p>
      <ActionForm action={joinLeague} className="grid gap-2">
        <input type="hidden" name="code" value={code} />
        <SubmitButton pendingText="Joining…">Join rivalry</SubmitButton>
      </ActionForm>
    </div>
  );
}
