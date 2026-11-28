// Season settings inputs, shared by "Start a rivalry" and the owner's settings page.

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
  maxPeriods: number;
  minPeriods?: number;
  /** A season in progress: only the number of challenges can change. */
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
        Tokens each player starts every challenge with
        <input name="bankroll" type="number" defaultValue={bankroll} min={100} max={1000000} step={100} required disabled={locked} />
      </label>
    </div>
  );
}
