"use client";

import { startTransition, useActionState } from "react";
import { endRivalryNow } from "@/app/actions";
import { FormMessage } from "./ui";

/** Owner's "End now", with a confirm since it can't be undone. */
export function EndRivalryButton({ leagueId, name }: { leagueId: number; name: string }) {
  const [state, action, pending] = useActionState(endRivalryNow, undefined);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        if (!confirm(`End ${name} now? Betting closes, final standings lock in, and the top three get their congrats. This can’t be undone.`)) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="grid gap-2"
    >
      <input type="hidden" name="league_id" value={leagueId} />
      <button className="btn w-fit bg-loss hover:brightness-110" disabled={pending}>
        {pending ? "Ending…" : "🏁 End now and crown the winners"}
      </button>
      <FormMessage state={state} />
    </form>
  );
}
