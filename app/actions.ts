"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { endSession, hashPassword, requireUser, startSession, verifyPassword } from "@/lib/auth";
import { one, run, tx } from "@/lib/db";
import { debit, ensureWallet, getLeague, isMember } from "@/lib/leagues";
import { getGame, mockFinishNow, syncGames } from "@/lib/odds";
import {
  bookPayout,
  describePick,
  noVigProbs,
  opponentStake,
  otherPick,
  type MarketKey,
} from "@/lib/odds-math";
import { saveImage } from "@/lib/uploads";
import { weekKey } from "@/lib/week";

export type FormState = { error?: string; ok?: string } | undefined;

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const int = (fd: FormData, k: string) => {
  const v = str(fd, k);
  return /^[-+]?\d+$/.test(v) ? Number(v) : NaN;
};

// ------------------------------------------------------------------ auth

export async function signup(_: FormState, fd: FormData): Promise<FormState> {
  const username = str(fd, "username").toLowerCase();
  const displayName = str(fd, "display_name") || username;
  const password = String(fd.get("password") ?? "");
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    return { error: "Username must be 3–20 letters, numbers or underscores." };
  }
  if (displayName.length > 40) return { error: "Display name is too long." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };
  if (one("SELECT 1 FROM users WHERE username = ?", username)) {
    return { error: "That username is taken." };
  }
  const { id } = run(
    "INSERT INTO users (username, display_name, password_hash, created_at) VALUES (?, ?, ?, ?)",
    username, displayName, hashPassword(password), Date.now(),
  );
  await startSession(id);
  redirect(safeNext(str(fd, "next")));
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const username = str(fd, "username").toLowerCase();
  const password = String(fd.get("password") ?? "");
  const u = one<{ id: number; password_hash: string }>(
    "SELECT id, password_hash FROM users WHERE username = ?",
    username,
  );
  if (!u || !verifyPassword(password, u.password_hash)) {
    return { error: "Wrong username or password." };
  }
  await startSession(u.id);
  redirect(safeNext(str(fd, "next")));
}

export async function logout() {
  await endSession();
  redirect("/login");
}

function safeNext(next: string) {
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

// ------------------------------------------------------------------ feed

export async function createPost(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const body = str(fd, "body");
  if (!body) return { error: "Say something about the win." };
  if (body.length > 1000) return { error: "Keep it under 1000 characters." };
  const pick = str(fd, "pick").slice(0, 120) || null;
  const odds = str(fd, "odds") ? int(fd, "odds") : null;
  if (odds !== null && (Number.isNaN(odds) || Math.abs(odds) < 100)) {
    return { error: "Odds should look like -110 or +250." };
  }
  const num = (k: string) => {
    const v = str(fd, k).replace(/[$,]/g, "");
    return v ? Number(v) : null;
  };
  const stake = num("stake");
  const payout = num("payout");
  if ((stake !== null && !(stake >= 0)) || (payout !== null && !(payout >= 0))) {
    return { error: "Stake and payout must be numbers." };
  }
  let image: string | null;
  try {
    image = await saveImage(fd.get("image"));
  } catch (e) {
    return { error: (e as Error).message };
  }
  run(
    `INSERT INTO posts (user_id, body, pick, odds, stake, payout, image, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    user.id, body, pick, odds, stake, payout, image, Date.now(),
  );
  revalidatePath("/");
  return { ok: "Posted!" };
}

export async function toggleLike(fd: FormData) {
  const user = await requireUser();
  const postId = int(fd, "post_id");
  const removed = run("DELETE FROM post_likes WHERE post_id = ? AND user_id = ?", postId, user.id);
  if (!removed.changes && one("SELECT 1 FROM posts WHERE id = ?", postId)) {
    run("INSERT INTO post_likes (post_id, user_id) VALUES (?, ?)", postId, user.id);
  }
  revalidatePath("/");
}

export async function addComment(fd: FormData) {
  const user = await requireUser();
  const postId = int(fd, "post_id");
  const body = str(fd, "body").slice(0, 500);
  if (!body || !one("SELECT 1 FROM posts WHERE id = ?", postId)) return;
  run(
    "INSERT INTO comments (post_id, user_id, body, created_at) VALUES (?, ?, ?, ?)",
    postId, user.id, body, Date.now(),
  );
  revalidatePath("/");
}

export async function deletePost(fd: FormData) {
  const user = await requireUser();
  run("DELETE FROM posts WHERE id = ? AND user_id = ?", int(fd, "post_id"), user.id);
  revalidatePath("/");
}

// ------------------------------------------------------------------ groups

export async function createLeague(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const name = str(fd, "name");
  const bankroll = int(fd, "bankroll");
  if (!name || name.length > 50) return { error: "Give the group a name (50 characters max)." };
  if (!(bankroll >= 100 && bankroll <= 1_000_000)) {
    return { error: "Weekly tokens must be between 100 and 1,000,000." };
  }
  let code = "";
  do {
    code = crypto.randomBytes(4).toString("base64url").replace(/[-_]/g, "").slice(0, 6).toUpperCase();
  } while (code.length < 6 || one("SELECT 1 FROM leagues WHERE invite_code = ?", code));
  const id = tx(() => {
    const { id } = run(
      "INSERT INTO leagues (name, invite_code, owner_id, weekly_bankroll, created_at) VALUES (?, ?, ?, ?, ?)",
      name, code, user.id, bankroll, Date.now(),
    );
    run("INSERT INTO league_members (league_id, user_id, joined_at) VALUES (?, ?, ?)", id, user.id, Date.now());
    return id;
  });
  redirect(`/groups/${id}`);
}

export async function joinLeague(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const code = str(fd, "code").toUpperCase();
  const league = one<{ id: number }>("SELECT id FROM leagues WHERE invite_code = ?", code);
  if (!league) return { error: "No group with that invite code." };
  run(
    "INSERT OR IGNORE INTO league_members (league_id, user_id, joined_at) VALUES (?, ?, ?)",
    league.id, user.id, Date.now(),
  );
  redirect(`/groups/${league.id}`);
}

// ------------------------------------------------------------------ betting

async function loadBetContext(fd: FormData) {
  const user = await requireUser();
  await syncGames();
  const league = getLeague(int(fd, "league_id"));
  if (!league || !isMember(league.id, user.id)) throw new Error("You're not in this group.");
  const game = getGame(str(fd, "game_id"));
  if (!game) throw new Error("Game not found.");
  if (game.commence_time <= Date.now() || game.completed) {
    throw new Error("That game has started. Betting is closed.");
  }
  const market = str(fd, "market") as MarketKey;
  const outcomes = game.markets[market];
  const selection = str(fd, "selection");
  const idx = outcomes?.findIndex((o) => o.name === selection) ?? -1;
  if (!outcomes || idx < 0) throw new Error("That line isn't available anymore.");
  const stake = int(fd, "stake");
  if (!(stake >= 1)) throw new Error("Enter a whole number of tokens.");
  return { user, league, game, market, outcomes, idx, outcome: outcomes[idx], stake };
}

export async function placeBet(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const { user, league, game, market, outcome, stake } = await loadBetContext(fd);
    const week = weekKey();
    tx(() => {
      ensureWallet(league, user.id, week);
      if (!debit(league.id, user.id, week, stake)) throw new Error("Not enough tokens this week.");
      run(
        `INSERT INTO bets (league_id, user_id, week, game_id, market, selection, point, price, stake, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        league.id, user.id, week, game.id, market, outcome.name, outcome.point ?? null,
        outcome.price, stake, Date.now(),
      );
    });
    revalidatePath(`/groups/${league.id}`, "layout");
    return {
      ok: `Locked in ${describePick(market, outcome.name, outcome.point)} for ${stake} tokens. Pays ${bookPayout(stake, outcome.price)} if it hits.`,
    };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function createChallenge(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const { user, league, game, market, outcomes, idx, outcome, stake } = await loadBetContext(fd);
    if (outcomes.length !== 2) throw new Error("Head-to-head needs a two-sided line.");
    const opponentRaw = str(fd, "opponent_id");
    const opponentId = opponentRaw ? Number(opponentRaw) : null;
    if (opponentId !== null) {
      if (opponentId === user.id) throw new Error("You can't challenge yourself.");
      if (!isMember(league.id, opponentId)) throw new Error("That person isn't in this group.");
    }
    const fair = noVigProbs(outcomes)[idx];
    const oppStake = opponentStake(stake, fair);
    const week = weekKey();
    tx(() => {
      ensureWallet(league, user.id, week);
      if (!debit(league.id, user.id, week, stake)) throw new Error("Not enough tokens this week.");
      run(
        `INSERT INTO challenges (league_id, week, game_id, market, selection, point, fair_prob,
           challenger_id, opponent_id, challenger_stake, opponent_stake, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        league.id, week, game.id, market, outcome.name, outcome.point ?? null, fair,
        user.id, opponentId, stake, oppStake, Date.now(),
      );
    });
    revalidatePath(`/groups/${league.id}`, "layout");
    return {
      ok: `Challenge sent: you take ${describePick(market, outcome.name, outcome.point)} for ${stake}, they risk ${oppStake}. Winner takes ${stake + oppStake}.`,
    };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function respondChallenge(fd: FormData) {
  const user = await requireUser();
  await syncGames();
  const id = int(fd, "challenge_id");
  const action = str(fd, "action");
  const c = one<{
    id: number; league_id: number; week: string; game_id: string; status: string;
    challenger_id: number; opponent_id: number | null; challenger_stake: number; opponent_stake: number;
  }>("SELECT * FROM challenges WHERE id = ?", id);
  if (!c || c.status !== "open") return;
  const league = getLeague(c.league_id);
  if (!league || !isMember(league.id, user.id)) return;
  const game = getGame(c.game_id);

  tx(() => {
    if (action === "accept") {
      if (user.id === c.challenger_id) return;
      if (c.opponent_id !== null && c.opponent_id !== user.id) return;
      if (!game || game.commence_time <= Date.now()) return;
      ensureWallet(league, user.id, c.week);
      if (!debit(league.id, user.id, c.week, c.opponent_stake)) return;
      run(
        "UPDATE challenges SET status = 'accepted', opponent_id = ? WHERE id = ? AND status = 'open'",
        user.id, c.id,
      );
    } else if (
      (action === "cancel" && user.id === c.challenger_id) ||
      (action === "decline" && user.id === c.opponent_id)
    ) {
      run(
        "UPDATE challenges SET status = ?, settled_at = ? WHERE id = ?",
        action === "cancel" ? "cancelled" : "declined", Date.now(), c.id,
      );
      run(
        "UPDATE wallets SET balance = balance + ? WHERE league_id = ? AND user_id = ? AND week = ?",
        c.challenger_stake, c.league_id, c.challenger_id, c.week,
      );
    }
  });
  revalidatePath(`/groups/${c.league_id}`, "layout");
}

/** Shares a settled in-app win to the public feed as a verified post. */
export async function shareWin(fd: FormData) {
  const user = await requireUser();
  const kind = str(fd, "kind");
  const id = int(fd, "id");
  let post: { body: string; pick: string; odds: number | null; stake: number; payout: number } | null = null;

  if (kind === "bet") {
    const b = one<{
      market: MarketKey; selection: string; point: number | null; price: number; stake: number;
      payout: number; league: string; home: string; away: string;
    }>(
      `SELECT b.*, l.name AS league, g.home, g.away FROM bets b
       JOIN leagues l ON l.id = b.league_id JOIN games g ON g.id = b.game_id
       WHERE b.id = ? AND b.user_id = ? AND b.status = 'won'`,
      id, user.id,
    );
    if (b) {
      post = {
        body: `Cashed in ${b.league}: ${b.away} @ ${b.home}. 💰`,
        pick: describePick(b.market, b.selection, b.point),
        odds: b.price, stake: b.stake, payout: b.payout,
      };
    }
  } else if (kind === "challenge") {
    const c = one<{
      market: MarketKey; selection: string; point: number | null; challenger_id: number;
      challenger_stake: number; opponent_stake: number; league: string;
      challenger: string; opponent: string; home: string; away: string;
    }>(
      `SELECT c.*, l.name AS league, uc.display_name AS challenger, uo.display_name AS opponent,
              g.home, g.away
       FROM challenges c JOIN leagues l ON l.id = c.league_id JOIN games g ON g.id = c.game_id
       JOIN users uc ON uc.id = c.challenger_id JOIN users uo ON uo.id = c.opponent_id
       WHERE c.id = ? AND c.winner_id = ? AND c.status = 'settled'`,
      id, user.id,
    );
    if (c) {
      const iAmChallenger = c.challenger_id === user.id;
      const rival = iAmChallenger ? c.opponent : c.challenger;
      const myStake = iAmChallenger ? c.challenger_stake : c.opponent_stake;
      post = {
        body: `Beat ${rival} head-to-head in ${c.league} (${c.away} @ ${c.home}). 🥊`,
        pick: iAmChallenger
          ? describePick(c.market, c.selection, c.point)
          : otherPick(c.market, c.selection, c.point, c.home, c.away),
        odds: null, stake: myStake, payout: c.challenger_stake + c.opponent_stake,
      };
    }
  }
  if (!post) return;
  run(
    `INSERT OR IGNORE INTO posts (user_id, body, pick, odds, stake, payout, verified, bet_ref, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    user.id, post.body, post.pick, post.odds, post.stake, post.payout, `${kind}:${id}`, Date.now(),
  );
  revalidatePath("/");
  redirect("/");
}

/** Sample-data mode: finish a game immediately so you can watch bets settle. */
export async function simulateFinish(fd: FormData) {
  await requireUser();
  mockFinishNow(str(fd, "game_id"));
  const leagueId = int(fd, "league_id");
  if (leagueId) revalidatePath(`/groups/${leagueId}`, "layout");
}
