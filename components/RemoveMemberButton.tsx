"use client";

import { startTransition, useActionState } from "react";
import { removeMember } from "@/app/actions";
import { FormMessage } from "./ui";

/** Owner's "Remove" next to a member, with a confirm. */
export function RemoveMemberButton({ leagueId, userId, name }: { leagueId: number; userId: number; name: string }) {
  const [state, action, pending] = useActionState(removeMember, undefined);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (!confirm(`Remove ${name} from this rivalry? Their open challenges are called off. They can ask to join again later.`)) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="grid justify-items-end gap-1"
    >
      <input type="hidden" name="league_id" value={leagueId} />
      <input type="hidden" name="user_id" value={userId} />
      <button className="text-sm text-muted hover:text-loss" disabled={pending}>{pending ? "Removing…" : "Remove"}</button>
      {state?.error && <FormMessage state={state} />}
    </form>
  );
}
