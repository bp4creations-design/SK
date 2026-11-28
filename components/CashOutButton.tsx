"use client";

import { startTransition, useActionState } from "react";
import { cashOutBet } from "@/app/actions";
import { FormMessage } from "./ui";

export function CashOutButton({ betId, offer, stake }: { betId: number; offer: number; stake: number }) {
  const [state, action, pending] = useActionState(cashOutBet, undefined);
  const diff = offer - stake;
  return (
    <form
      action={action}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const verdict = diff >= 0 ? `lock in +${diff}` : `take a ${Math.abs(diff)}-token loss`;
        if (!confirm(`Cash out for ${offer} tokens and ${verdict}? This can't be undone.`)) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => action(fd));
      }}
      className="grid justify-items-end gap-1"
    >
      <input type="hidden" name="bet_id" value={betId} />
      <input type="hidden" name="expected" value={offer} />
      <button
        className={`btn-ghost whitespace-nowrap text-xs ${diff >= 0 ? "border-win/50 text-win" : ""}`}
        disabled={pending}
        title="Pre-game cash out at today’s line, minus a 5% fee"
      >
        {pending ? "Cashing out…" : `💸 Cash out ${offer}`}
      </button>
      <FormMessage state={state} />
    </form>
  );
}
