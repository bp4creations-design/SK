"use client";

import { startTransition, useActionState } from "react";
import { leaveLeague } from "@/app/actions";
import { FormMessage } from "./ui";

export function LeaveRivalry({ leagueId, name }: { leagueId: number; name: string }) {
  const [state, action, pending] = useActionState(leaveLeague, undefined);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (!confirm(`Leave ${name}? You'll drop off the standings. You can rejoin later with the invite code.`)) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="grid gap-2 px-1"
    >
      <input type="hidden" name="league_id" value={leagueId} />
      <button className="text-left text-sm text-muted hover:text-loss" disabled={pending}>
        {pending ? "Leaving…" : "Leave this rivalry"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}
