// Season settings inputs, shared by "Start a rivalry" and the owner's settings page.

import { BET_LEAD_OPTIONS } from "@/lib/leagues";

const LENGTHS: { days: number; label: string }[] = [
  { days: 1, label: "1 day" },
  { days: 2, label: "2 days" },
  { days: 3, label: "3 days" },
  { days: 4, label: "4 days" },
  { days: 5, label: "5 days" },
  { days: 7, label: "1 week" },
  { days: 10, label: "10 days" },
  { days: 14, label: "2 weeks" },
  { days: 21, label: "3 weeks" },
  { days: 28, label: "4 weeks" },
];

export function SeasonFields({
  start,
  minStart,
  maxStart,
  periodDays = 7,
  periods = 10,
  bankroll = 1000,
  refill = null,
  betLead = null,
  maxPeriods,
  minPeriods = 1,
  lockedExceptLength = false,
}: {
  start: string;
  minStart: string;
  maxStart: string;
  periodDays?: number;
  periods?: number;
  bankroll?: number;
  /** Tokens for each new challenge after the first; null = same as bankroll. */
  refill?: number | null;
  /** Days before each challenge that betting opens; -1 any time, null automatic. */
  betLead?: number | null;
  maxPeriods: number;
  minPeriods?: number;
  /** A season in progress: only its length and the tokens for later challenges can change. */
  lockedExceptLength?: boolean;
}) {
  const locked = lockedExceptLength;
  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-sm text-muted">
        Season starts (12:00 AM Eastern)
        <input name="start" type="date" defaultValue={start} min={minStart} max={maxStart} required disabled={locked} />
      </label>
      <label className="grid gap-1 text-sm text-muted">
        Each challenge lasts
        <select name="period_days" defaultValue={periodDays} disabled={locked}>
          {LENGTHS.map((l) => (
            <option key={l.days} value={l.days}>{l.label}</option>
          ))}
        </select>
        <span className="text-xs">Most tokens when a challenge ends wins it 👑</span>
      </label>
      <label className="grid gap-1 text-sm text-muted">
        Challenges in the season
        <input name="periods" type="number" defaultValue={periods} min={minPeriods} max={maxPeriods} step={1} required />
        <span className="text-xs">Net winnings across all of them decide the season 🏆</span>
      </label>
      <label className="grid gap-1 text-sm text-muted">
        Starting tokens (everyone, first challenge)
        <input name="bankroll" type="number" defaultValue={bankroll} min={100} max={1000000} step={100} required disabled={locked} />
      </label>
      <label className="grid gap-1 text-sm text-muted">
        {locked ? "Tokens handed out from the next challenge on" : "Tokens handed out at the start of each new challenge"}
        <input
          name="refill"
          type="number"
          defaultValue={refill ?? ""}
          placeholder={`Same as starting tokens (${bankroll.toLocaleString()})`}
          min={100}
          max={1000000}
          step={100}
        />
        <span className="text-xs">
          Balances reset to this each new challenge. Leave blank to match the starting tokens.
          {locked && " The current challenge keeps what it started with."}
        </span>
      </label>
      <label className="grid gap-1 text-sm text-muted">
        Betting opens
        <select name="bet_lead" defaultValue={betLead === null ? "" : String(betLead)}>
          {BET_LEAD_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <span className="text-xs">
          Each bet counts toward the challenge its game is played in, so weeks stay separate. Opening early just lets
          players get their picks in ahead of time.
        </span>
      </label>
    </div>
  );
}
