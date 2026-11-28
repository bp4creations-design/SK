"use client";

import { useState } from "react";
import { BET_LEAD_OPTIONS, CHALLENGE_LENGTHS } from "@/lib/season-options";

// Season setup for "Start a rivalry" and the owner's settings page. Starts with one simple
// choice (one-time challenge or a season), shows only what that needs, and keeps tokens and
// betting timing under "More options". Field names match what the server actions read.

const DAY = 86400_000;
const addDays = (key: string, n: number) => new Date(Date.parse(key + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
const label = (key: string) =>
  new Date(key + "T00:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const lengthWord = (d: number) => (d === 1 ? "daily" : d === 7 ? "weekly" : d % 7 === 0 ? `${d / 7}-week` : `${d}-day`);
const range = (start: string, days: number) => {
  const last = addDays(start, days - 1);
  return start === last ? label(start) : `${label(start)} – ${label(last)}`;
};

type Mode = "once" | "season";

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
  running,
}: {
  start: string;
  minStart: string;
  maxStart: string;
  periodDays?: number;
  periods?: number;
  bankroll?: number;
  /** Tokens for each new challenge after the first; null = same as the starting tokens. */
  refill?: number | null;
  /** Days before each challenge that betting opens; -1 any time, null automatic. */
  betLead?: number | null;
  maxPeriods: number;
  /** The season is underway: its start, length and starting tokens are fixed; `index` is the live challenge. */
  running?: { index: number };
}) {
  const [mode, setMode] = useState<Mode>(periods === 1 ? "once" : "season");
  const [startKey, setStartKey] = useState(start);
  const [days, setDays] = useState(periodDays);
  const [count, setCount] = useState(periods > 1 ? periods : 10);
  const [tokens, setTokens] = useState(bankroll);

  const n = mode === "once" ? 1 : Math.max(1, count || 1);
  const minCount = running ? Math.max(2, running.index + 1) : 2;

  const summary =
    mode === "once"
      ? `One challenge: ${range(startKey, days)}. Most tokens at the end wins.`
      : `${n} ${lengthWord(days)} challenges, ${label(startKey)} – ${label(addDays(startKey, n * days - 1))}. A crown 👑 for each one, and the most total winnings takes the season 🏆.`;

  return (
    <div className="grid gap-4">
      {/* Changing type mid-season is only safe while still on the first challenge. */}
      {(!running || running.index === 0) && (
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm text-muted">What kind of rivalry?</legend>
          <div className="grid grid-cols-2 gap-2">
            <ModeCard checked={mode === "once"} onPick={() => { setMode("once"); if (!running) setDays(1); }} icon="🎯" title="One-time" text="A single challenge. Doesn’t repeat." />
            <ModeCard checked={mode === "season"} onPick={() => setMode("season")} icon="📅" title="Season" text="Back-to-back challenges, with a champ." />
          </div>
        </fieldset>
      )}

      {running ? (
        <>
          {/* Fixed once it starts: sent along unchanged so nothing moves under anyone. */}
          <input type="hidden" name="start" value={start} />
          <input type="hidden" name="period_days" value={periodDays} />
          <input type="hidden" name="bankroll" value={bankroll} />
          <p className="rounded-lg bg-card-2 px-3 py-2 text-sm text-muted">
            Started {label(start)} · each challenge lasts {CHALLENGE_LENGTHS.find((l) => l.days === periodDays)?.label ?? `${periodDays} days`} ·{" "}
            {bankroll.toLocaleString()} starting tokens. These are locked now that it’s running.
          </p>
        </>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm text-muted">
            {mode === "once" ? "Day it starts" : "Season starts"}
            <input name="start" type="date" value={startKey} min={minStart} max={maxStart} required onChange={(e) => setStartKey(e.target.value || start)} />
          </label>
          <label className="grid gap-1 text-sm text-muted">
            {mode === "once" ? "How long it runs" : "Each challenge lasts"}
            <select name="period_days" value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {CHALLENGE_LENGTHS.map((l) => (
                <option key={l.days} value={l.days}>{l.label}</option>
              ))}
            </select>
          </label>
        </div>
      )}

      {mode === "once" ? (
        <input type="hidden" name="periods" value={1} />
      ) : (
        <label className="grid gap-1 text-sm text-muted">
          Number of challenges in the season
          <input
            name="periods"
            type="number"
            value={count}
            min={minCount}
            max={maxPeriods}
            step={1}
            required
            onChange={(e) => setCount(Number(e.target.value))}
          />
          {running && (
            <span className="text-xs">You’re on challenge {running.index + 1}, so it can’t be shorter than that.</span>
          )}
        </label>
      )}

      <p className="rounded-lg border border-brand/30 bg-brand/10 px-3 py-2 text-sm">
        {running ? `${mode === "once" ? "One challenge" : `${n} challenges`} in total. ` : summary}
      </p>

      <details className="group rounded-lg border border-line px-3 py-2">
        <summary className="cursor-pointer list-none text-sm font-semibold text-muted group-open:mb-3 hover:text-foreground">
          <span className="group-open:hidden">▸</span><span className="hidden group-open:inline">▾</span> More options: tokens and betting
        </summary>
        <div className="grid gap-3">
          {!running && (
            <label className="grid gap-1 text-sm text-muted">
              Tokens everyone starts with
              <input name="bankroll" type="number" value={tokens} min={100} max={1000000} step={100} required onChange={(e) => setTokens(Number(e.target.value))} />
            </label>
          )}
          {mode === "season" ? (
            <label className="grid gap-1 text-sm text-muted">
              Tokens for each new challenge
              <input
                name="refill"
                type="number"
                defaultValue={refill ?? ""}
                placeholder={`Same as the start (${(running ? bankroll : tokens).toLocaleString()})`}
                min={100}
                max={1000000}
                step={100}
              />
              <span className="text-xs">
                Everyone’s balance resets to this when a new challenge begins.{running && " Changes apply from the next challenge."}
              </span>
            </label>
          ) : (
            <input type="hidden" name="refill" value="" />
          )}
          <label className="grid gap-1 text-sm text-muted">
            When betting opens
            <select name="bet_lead" defaultValue={betLead === null ? "" : String(betLead)}>
              {BET_LEAD_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            <span className="text-xs">
              Automatic opens 1-day challenges right away, and longer ones when each starts. Bets always count toward
              the challenge their game is played in.
            </span>
          </label>
        </div>
      </details>
    </div>
  );
}

function ModeCard({ checked, onPick, icon, title, text }: {
  checked: boolean; onPick: () => void; icon: string; title: string; text: string;
}) {
  return (
    <label
      className={`grid cursor-pointer gap-1 rounded-xl border p-3 transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand ${
        checked ? "border-brand bg-brand/15" : "border-line hover:border-muted"
      }`}
    >
      <input type="radio" name="kind" value={title} aria-label={`${title}: ${text}`} checked={checked} onChange={onPick} className="sr-only" />
      <span className="text-xl leading-none" aria-hidden>{icon}</span>
      <span className="font-semibold">{title}</span>
      <span className="text-xs text-muted">{text}</span>
    </label>
  );
}
