"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { createChallenge, placeBet } from "@/app/actions";
import {
  bookPayout,
  describePick,
  formatFair,
  formatPoint,
  formatPrice,
  MARKET_LABEL,
  noVigProbs,
  opponentStake,
  otherPick,
  type MarketKey,
  type Markets,
  type Outcome,
} from "@/lib/odds-math";
import { FormMessage, LocalTime, SubmitButton } from "./ui";
import { TeamLogo } from "./TeamLogo";

type BoardGame = {
  id: string;
  sport: string;
  commence_time: number;
  home: string;
  away: string;
  homeLogo: string | null;
  awayLogo: string | null;
  markets: Markets;
};

/** Logo for a pick: the team picked on moneylines and spreads; none for over/under. */
function pickLogo(game: BoardGame, team: string) {
  return team === game.home ? game.homeLogo : team === game.away ? game.awayLogo : null;
}

type Pick = { game: BoardGame; market: MarketKey; outcome: Outcome; index: number };
type Mode = "book" | "h2h";

/** Fair (no house edge) win probability for one side of a two-way market. */
function fairProb(game: BoardGame, market: MarketKey, index: number) {
  const outs = game.markets[market];
  return outs && outs.length === 2 ? noVigProbs(outs)[index] : null;
}

export function OddsBoard({
  games,
  leagueId,
  balance,
  friends,
}: {
  games: BoardGame[];
  leagueId: number;
  balance: number;
  friends: { id: number; display_name: string }[];
}) {
  const sports = useMemo(() => [...new Set(games.map((g) => g.sport))], [games]);
  const [sport, setSport] = useState<string>("All");
  const [mode, setMode] = useState<Mode>("book");
  const [pick, setPick] = useState<Pick | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const choose = (p: Pick) => setPick(p);

  // On phones the slip is a sheet over the board: hold the page still and let Escape close it.
  useEffect(() => {
    if (!pick || !window.matchMedia("(max-width: 1023px)").matches) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPick(null);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [pick]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  const shown = sport === "All" ? games : games.filter((g) => g.sport === sport);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
      <div className="grid content-start gap-3">
        <div className="grid grid-cols-2 rounded-xl bg-card-2 p-1 text-sm">
          {(["book", "h2h"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`rounded-lg py-2 ${mode === m ? (m === "h2h" ? "bg-win font-semibold text-black" : "bg-brand font-semibold text-white") : "text-muted"}`}
            >
              {m === "book" ? "Bet vs. the book" : "🥊 Head-to-head (no house edge)"}
            </button>
          ))}
        </div>
        {mode === "h2h" && (
          <p className="rounded-xl border border-win/40 bg-win/10 px-3 py-2 text-sm">
            <b className="text-win">House edge removed.</b> These are DraftKings’ lines with the book’s cut taken
            out, so a −110 / −110 line is <b>EVEN</b> money. Your rival takes the other side and the winner takes the pot.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {["All", ...sports].map((s) => (
            <button
              key={s}
              onClick={() => setSport(s)}
              className={`rounded-full px-3 py-1 text-sm ${s === sport ? "bg-brand text-white" : "bg-card-2 text-muted hover:text-foreground"}`}
            >
              {s}
            </button>
          ))}
        </div>
        {shown.length === 0 && <p className="card p-6 text-muted">No upcoming games right now.</p>}
        {shown.map((g) => (
          <GameRow key={g.id} game={g} mode={mode} selected={pick} onPick={choose} />
        ))}
      </div>
      {/* Phones: tap outside the sheet to close it. */}
      {pick && (
        <button
          type="button"
          aria-label="Close bet slip"
          onClick={() => setPick(null)}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[1px] lg:hidden"
        />
      )}
      <div
        role={pick ? "dialog" : undefined}
        aria-modal={pick ? true : undefined}
        aria-label={pick ? (mode === "book" ? "Bet slip" : "Challenge slip") : undefined}
        className={
          pick
            ? // Phones: a sheet that slides up from the bottom. Desktop: the sticky sidebar.
              "sheet-up fixed inset-x-0 bottom-0 z-50 max-h-[88dvh] overflow-y-auto rounded-t-2xl border-t border-line bg-card pb-[env(safe-area-inset-bottom)] shadow-2xl lg:z-auto lg:max-h-none lg:overflow-visible lg:rounded-none lg:border-0 lg:bg-transparent lg:pb-0 lg:shadow-none lg:sticky lg:top-20 lg:self-start"
            : "hidden lg:sticky lg:top-20 lg:block lg:self-start"
        }
      >
        {pick && <div aria-hidden className="mx-auto mt-2 h-1 w-10 rounded-full bg-muted/40 lg:hidden" />}
        <Slip
          pick={pick}
          mode={mode}
          leagueId={leagueId}
          balance={balance}
          friends={friends}
          onClear={() => setPick(null)}
          onDone={setToast}
        />
      </div>

      {/* Phones: the sheet closes after placing, so confirm it here. */}
      {toast && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-20 z-50 rounded-xl border border-win/40 bg-card px-4 py-3 text-sm text-win shadow-xl lg:hidden"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

function GameRow({
  game,
  mode,
  selected,
  onPick,
}: {
  game: BoardGame;
  mode: Mode;
  selected: Pick | null;
  onPick: (p: Pick) => void;
}) {
  const cols: MarketKey[] = ["spreads", "totals", "h2h"];
  const teams = [game.away, game.home];
  return (
    <div className="card p-3">
      <div className="mb-2 flex items-center justify-between text-xs text-muted">
        <span className="rounded bg-card-2 px-1.5 py-0.5 font-semibold">{game.sport}</span>
        <LocalTime t={game.commence_time} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_repeat(3,62px)] items-center gap-1.5 text-sm sm:grid-cols-[minmax(0,1fr)_repeat(3,88px)]">
        <div />
        {cols.map((m) => (
          <div key={m} className="text-center text-[11px] uppercase tracking-wide text-muted">{MARKET_LABEL[m]}</div>
        ))}
        {teams.map((team, row) => (
          <Row key={team}>
            <div className="flex min-w-0 items-center gap-1.5 truncate font-semibold" title={team}>
              <TeamLogo src={row === 0 ? game.awayLogo : game.homeLogo} className="size-6" />
              <span className="sm:hidden">{team.split(" ").at(-1)}</span>
              <span className="hidden sm:inline">{team}</span>
              {row === 1 && (
                <span className="text-xs font-normal text-muted" title="Home team">
                  <span className="sm:hidden">H</span>
                  <span className="hidden sm:inline">(home)</span>
                </span>
              )}
            </div>
            {cols.map((m) => {
              const outs = game.markets[m];
              // Totals: row 0 = Over, row 1 = Under. Others: match the team name.
              const index = outs
                ? m === "totals"
                  ? outs.findIndex((o) => o.name === (row === 0 ? "Over" : "Under"))
                  : outs.findIndex((o) => o.name === team)
                : -1;
              const o = index >= 0 ? outs![index] : undefined;
              if (!o) return <div key={m} className="rounded-lg bg-card-2/50 py-2 text-center text-muted">–</div>;
              const fair = mode === "h2h" ? fairProb(game, m, index) : null;
              const isSel =
                selected?.game.id === game.id && selected.market === m && selected.outcome.name === o.name;
              return (
                <button
                  key={m}
                  onClick={() => onPick({ game, market: m, outcome: o, index })}
                  title={fair != null ? `DraftKings ${formatPrice(o.price)} · fair ${formatFair(fair)}` : undefined}
                  className={`tabular rounded-lg border py-1.5 text-center leading-tight transition ${
                    isSel ? "border-win bg-win/15" : "border-line bg-card-2 hover:border-brand"
                  }`}
                >
                  {m !== "h2h" && (
                    <div className="text-xs text-muted">
                      {m === "totals" ? (row === 0 ? "O " : "U ") : ""}
                      {formatPoint(m, o.point)}
                    </div>
                  )}
                  <div className={`font-semibold ${fair != null ? "text-win" : ""}`}>
                    {fair != null ? formatFair(fair) : formatPrice(o.price)}
                  </div>
                </button>
              );
            })}
          </Row>
        ))}
      </div>
    </div>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

function Slip({
  pick,
  mode,
  leagueId,
  balance,
  friends,
  onClear,
  onDone,
}: {
  pick: Pick | null;
  mode: Mode;
  leagueId: number;
  balance: number;
  friends: { id: number; display_name: string }[];
  onClear: () => void;
  /** Called with the confirmation after a bet or challenge goes through. */
  onDone: (message: string) => void;
}) {
  const [stake, setStake] = useState("100");
  const [opponent, setOpponent] = useState("");
  const [betState, betAction] = useActionState(placeBet, undefined);
  const [chState, chAction] = useActionState(createChallenge, undefined);
  const state = mode === "book" ? betState : chState;

  useEffect(() => {
    const ok = betState?.ok ?? chState?.ok;
    if (ok) {
      onClear();
      onDone(ok);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [betState, chState]);

  const n = Math.max(0, Math.floor(Number(stake) || 0));
  const fair = pick ? fairProb(pick.game, pick.market, pick.index) : null;
  const theirStake = fair != null ? opponentStake(Math.max(1, n), fair) : 0;
  const bookWin = pick ? bookPayout(n, pick.outcome.price) - n : 0;

  return (
    <div className="grid gap-3 p-4 lg:rounded-2xl lg:border lg:border-line lg:bg-card">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">{mode === "book" ? "Bet slip" : "Challenge slip 🥊"}</h2>
        <span className="tabular text-sm text-gold">{balance.toLocaleString()} 🪙 available</span>
      </div>

      {!pick ? (
        <p className="py-4 text-center text-sm text-muted">
          Tap a line to add it to your slip.
          <span className="mt-2 block text-xs">
            {mode === "book"
              ? "You get paid at DraftKings odds, house edge included."
              : "No house edge: you and your rival bet at fair odds and the winner takes the whole pot. Your tokens aren’t taken until someone accepts."}
          </span>
        </p>
      ) : (
        <form action={mode === "book" ? betAction : chAction} className="grid gap-3">
          <input type="hidden" name="league_id" value={leagueId} />
          <input type="hidden" name="game_id" value={pick.game.id} />
          <input type="hidden" name="market" value={pick.market} />
          <input type="hidden" name="selection" value={pick.outcome.name} />

          <div className="rounded-lg border border-line bg-card-2 p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 font-semibold">
                  <TeamLogo src={pickLogo(pick.game, pick.outcome.name)} className="size-6" />
                  {describePick(pick.market, pick.outcome.name, pick.outcome.point)}
                </div>
                <div className="text-xs text-muted">{pick.game.away} @ {pick.game.home}</div>
              </div>
              <button type="button" onClick={onClear} className="text-muted hover:text-foreground" aria-label="Remove pick">✕</button>
            </div>
            <div className="mt-1 text-xs text-muted">
              {mode === "book" || fair == null ? (
                <>DraftKings {formatPrice(pick.outcome.price)}</>
              ) : (
                <>
                  <b className="text-win">Fair {formatFair(fair)}</b> ({(fair * 100).toFixed(1)}% to win) · DraftKings{" "}
                  {formatPrice(pick.outcome.price)}
                </>
              )}
            </div>
          </div>

          <label className="grid gap-1 text-sm">
            <span className="text-muted">Your stake (tokens)</span>
            <input name="stake" type="number" min={1} max={balance} step={1} value={stake} onChange={(e) => setStake(e.target.value)} required />
          </label>
          <div className="flex gap-1.5">
            {[50, 100, 250].map((v) => (
              <button key={v} type="button" className="btn-ghost flex-1 px-0" onClick={() => setStake(String(v))}>{v}</button>
            ))}
            <button type="button" className="btn-ghost flex-1 px-0" onClick={() => setStake(String(balance))}>Max</button>
          </div>

          {mode === "h2h" && (
            <label className="grid gap-1 text-sm">
              <span className="text-muted">Opponent</span>
              <select name="opponent_id" value={opponent} onChange={(e) => setOpponent(e.target.value)}>
                <option value="">Open to anyone in the rivalry</option>
                {friends.map((f) => (
                  <option key={f.id} value={f.id}>{f.display_name}</option>
                ))}
              </select>
            </label>
          )}

          <div className="grid gap-1 rounded-lg bg-background/60 p-3 text-sm tabular">
            {mode === "book" ? (
              <>
                <Line label="To win" value={`${bookWin.toLocaleString()} 🪙`} accent />
                <Line label="Total payout" value={`${bookPayout(n, pick.outcome.price).toLocaleString()} 🪙`} />
              </>
            ) : fair != null ? (
              <>
                <Line label="They take" value={otherPick(pick.market, pick.outcome.name, pick.outcome.point ?? null, pick.game.home, pick.game.away)} />
                <Line label="They risk" value={`${theirStake.toLocaleString()} 🪙`} />
                <Line label="You win" value={`${theirStake.toLocaleString()} 🪙`} accent />
                <div className="mt-1 border-t border-line pt-2 text-xs text-muted">
                  Same {n.toLocaleString()} vs. the book would win only{" "}
                  <b className="text-foreground">{bookWin.toLocaleString()}</b>
                  {theirStake > bookWin ? (
                    <> · head-to-head pays <b className="text-win">+{(theirStake - bookWin).toLocaleString()} more</b></>
                  ) : null}
                </div>
              </>
            ) : (
              <p className="text-loss">This line can’t be used for a head-to-head.</p>
            )}
          </div>

          <SubmitButton pendingText="Locking in…">
            {mode === "book" ? "Place bet" : "Send challenge"}
          </SubmitButton>
          {mode === "h2h" && (
            <p className="-mt-1 text-center text-xs text-muted">Nothing leaves your balance until it’s accepted.</p>
          )}
        </form>
      )}
      {/* Errors show with the pick; a past "Locked in" only shows on the empty slip (desktop). */}
      {(state?.error || !pick) && <FormMessage state={state} />}
    </div>
  );
}

function Line({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="text-muted">{label}</span>
      <span className={`text-right font-semibold ${accent ? "text-win" : ""}`}>{value}</span>
    </div>
  );
}
