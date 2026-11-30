"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  consumeAuthToken,
  createAuthToken,
  endAllSessions,
  endSession,
  hashPassword,
  requireUser,
  sentRecently,
  startSession,
  verifyPassword,
} from "@/lib/auth";
import { appUrl, buttonEmail, sendEmail } from "@/lib/mail";
import { all, one, run, tx } from "@/lib/db";
import {
  BET_LEAD_OPTIONS,
  bettingOpensAt,
  challengeIndexAt,
  challengeTokens,
  credit,
  currentSeason,
  debit,
  ensureWallet,
  getLeague,
  isMember,
  lengthAdj,
  liveChallenge,
  inPlayCount,
  members,
  podium,
  periodKey,
  periodName,
  SEASON_LIMITS,
  seasonEndKey,
  seasonHasAction,
  seasonState,
  type League,
} from "@/lib/leagues";
import { getGame, mockFinishNow, syncGames } from "@/lib/odds";
import {
  bookPayout,
  cashOutOffer,
  describePick,
  noVigProbs,
  opponentStake,
  otherPick,
  type MarketKey,
} from "@/lib/odds-math";
import {
  createLeagueTeam,
  ensureTeamInvite,
  ensureTeamOwner,
  isMod,
  isTeamMember,
  roleIn,
  TEAM_SLUG,
  teamJoinable,
  teamVisible,
} from "@/lib/teams";
import { notify, notifyRivalry, type NotificationType } from "@/lib/notify";
import { saveImage } from "@/lib/uploads";
import { MAX_POST_PHOTOS } from "@/lib/posts";
import { BIO_MAX, FAV_TEAM_MAX, FAVORITE_SPORTS, MAX_FAVORITE_SPORTS } from "@/lib/sports";
import { addDays, dayKey, daysBetween, isDayKey, shortDate } from "@/lib/week";

export type FormState = { error?: string; ok?: string } | undefined;

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const int = (fd: FormData, k: string) => {
  const v = str(fd, k);
  return /^[-+]?\d+$/.test(v) && Math.abs(Number(v)) <= 2_000_000_000 ? Number(v) : NaN;
};

/** Thrown inside a transaction to roll it back with a message for the user. */
class UserError extends Error {}

// ------------------------------------------------------------------ auth

export async function signup(_: FormState, fd: FormData): Promise<FormState> {
  const username = str(fd, "username").toLowerCase();
  const displayName = str(fd, "display_name") || username;
  const password = String(fd.get("password") ?? "");
  const email = normEmail(str(fd, "email"));
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    return { error: "Username must be 3–20 letters, numbers or underscores." };
  }
  if (!email) return { error: "Enter a valid email. It’s how you reset your password." };
  if (displayName.length > 40) return { error: "Display name is too long." };
  if (password.length < 8) return { error: "Password must be at least 8 characters." };
  const created = await one<{ id: number }>(
    `INSERT INTO users (username, display_name, password_hash, email, created_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (username) DO NOTHING RETURNING id`,
    username, displayName, hashPassword(password), email, Date.now(),
  );
  if (!created) return { error: "That username is taken." };
  await startSession(created.id);
  try {
    await sendVerifyEmail(created.id, email);
  } catch (e) {
    // The account still works; they can resend from settings.
    console.error("[mail] verification email failed", (e as Error).message);
  }
  redirect(safeNext(str(fd, "next")));
}

export async function login(_: FormState, fd: FormData): Promise<FormState> {
  const username = str(fd, "username").toLowerCase();
  const password = String(fd.get("password") ?? "");
  const u = await one<{ id: number; password_hash: string }>(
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

// ------------------------------------------------------------------ email + password reset

const EMAIL_MAX = 254;
/** Lowercased email, or "" if it doesn't look like one. */
function normEmail(raw: string) {
  const e = raw.trim().toLowerCase();
  return e.length <= EMAIL_MAX && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : "";
}

/** Don't send the same kind of email to one account more than once a minute. */
const RESEND_GAP = 60_000;

async function sendVerifyEmail(userId: number, email: string) {
  const token = await createAuthToken(userId, "verify", email);
  const url = await appUrl(`/verify/${token}`);
  await sendEmail({
    to: email,
    subject: "Confirm your email for NXTPIXS",
    ...buttonEmail({
      heading: "Confirm your email",
      body: "Tap the button to confirm this is your email. You’ll need it if you ever forget your password.",
      button: "Confirm email",
      url,
      footer: "This link works for 24 hours. If you didn’t sign up for NXTPIXS, ignore this email.",
    }),
  });
}

/** Sets or changes the account's email and sends a link to confirm it. */
export async function updateEmail(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const email = normEmail(str(fd, "email"));
  if (!email) return { error: "Enter a valid email." };
  const cur = await one<{ email: string | null; email_verified_at: number | null }>(
    "SELECT email, email_verified_at FROM users WHERE id = ?", user.id,
  );
  if (cur?.email === email && cur.email_verified_at) return { ok: "That email is already confirmed." };
  if (await one("SELECT 1 FROM users WHERE lower(email) = ? AND email_verified_at IS NOT NULL AND id <> ?", email, user.id)) {
    return { error: "That email is already confirmed on another account." };
  }
  if (await sentRecently(user.id, "verify", RESEND_GAP)) {
    return { error: "We just sent a link. Give it a minute before trying again." };
  }
  if (cur?.email !== email) {
    await run("UPDATE users SET email = ?, email_verified_at = NULL WHERE id = ?", email, user.id);
  }
  try {
    await sendVerifyEmail(user.id, email);
  } catch (e) {
    return { error: (e as Error).message };
  }
  revalidatePath("/settings/profile");
  return { ok: `Sent a confirmation link to ${email}. It works for 24 hours.` };
}

/**
 * Starts a password reset by username or email. The answer is the same whether or not
 * an account matched, so this can't be used to find out who has an account.
 */
export async function requestPasswordReset(_: FormState, fd: FormData): Promise<FormState> {
  const who = str(fd, "who").toLowerCase();
  if (!who) return { error: "Enter your username or email." };
  const done = { ok: "If that matches an account with a confirmed email, a reset link is on its way. It works for 1 hour." };
  const u = await one<{ id: number; email: string }>(
    `SELECT id, email FROM users WHERE (username = ? OR lower(email) = ?) AND email_verified_at IS NOT NULL
     ORDER BY (username = ?) DESC LIMIT 1`,
    who, who, who,
  );
  if (!u || (await sentRecently(u.id, "reset", RESEND_GAP))) return done;
  try {
    const token = await createAuthToken(u.id, "reset", u.email);
    const url = await appUrl(`/reset/${token}`);
    await sendEmail({
      to: u.email,
      subject: "Reset your NXTPIXS password",
      ...buttonEmail({
        heading: "Reset your password",
        body: "Someone (hopefully you) asked to reset the password for your NXTPIXS account. Tap the button to pick a new one.",
        button: "Reset password",
        url,
        footer: "This link works for 1 hour and only once. If you didn’t ask for this, ignore this email and your password stays the same.",
      }),
    });
  } catch (e) {
    console.error("[mail] reset email failed", (e as Error).message);
    return { error: "Couldn’t send the email right now. Try again in a minute." };
  }
  return done;
}

/** Sets a new password from a reset link, logs out every other device, and signs in here. */
export async function resetPassword(_: FormState, fd: FormData): Promise<FormState> {
  const token = str(fd, "token");
  const password = String(fd.get("password") ?? "");
  if (password.length < 8) return { error: "Password must be at least 8 characters." };
  if (password !== String(fd.get("confirm") ?? "")) return { error: "The passwords don’t match." };
  const t = await consumeAuthToken(token, "reset");
  if (!t) return { error: "This reset link has expired or was already used. Ask for a new one." };
  await tx(async () => {
    await run("UPDATE users SET password_hash = ? WHERE id = ?", hashPassword(password), t.user_id);
    await endAllSessions(t.user_id);
  });
  await startSession(t.user_id);
  redirect("/");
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
  if (odds !== null && (Number.isNaN(odds) || Math.abs(odds) < 100 || Math.abs(odds) > 1_000_000)) {
    return { error: "Odds should look like -110 or +250." };
  }
  const num = (k: string) => {
    const v = str(fd, k).replace(/[$,]/g, "");
    return v ? Number(v) : null;
  };
  const stake = num("stake");
  const payout = num("payout");
  const ok = (n: number | null) => n === null || (Number.isFinite(n) && n >= 0 && n < 1e12);
  if (!ok(stake) || !ok(payout)) return { error: "Stake and payout must be numbers." };
  const teamId = str(fd, "team_id") ? int(fd, "team_id") : null;
  if (teamId !== null && (Number.isNaN(teamId) || !(await isTeamMember(teamId, user.id)))) {
    return { error: "Join that team to post in it." };
  }
  const files = fd.getAll("images").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_POST_PHOTOS) return { error: `Up to ${MAX_POST_PHOTOS} photos per post.` };
  let images: string[];
  try {
    images = (await Promise.all(files.map((f) => saveImage(f)))).filter((u): u is string => !!u);
  } catch (e) {
    return { error: (e as Error).message };
  }
  await run(
    `INSERT INTO posts (user_id, body, pick, odds, stake, payout, image, images, team_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    user.id, body, pick, odds, stake, payout, images[0] ?? null, images.length ? JSON.stringify(images) : null,
    teamId, Date.now(),
  );
  revalidateFeeds();
  return { ok: "Posted!" };
}

export async function toggleLike(fd: FormData) {
  const user = await requireUser();
  const postId = int(fd, "post_id");
  if (Number.isNaN(postId)) return;
  const removed = await run("DELETE FROM post_likes WHERE post_id = ? AND user_id = ?", postId, user.id);
  if (!removed.changes) {
    const added = await run(
      `INSERT INTO post_likes (post_id, user_id, created_at) SELECT p.id, ?, ? ${VISIBLE_POST}
       ON CONFLICT DO NOTHING`,
      user.id, Date.now(), postId, user.id,
    );
    if (added.changes) await notifyPostAuthor(postId, user.id, "like", "gave your post 🔥");
  }
  revalidateFeeds();
}

/** `FROM … WHERE` for a post the user may see (params: post id, user id). */
const VISIBLE_POST = `FROM posts p LEFT JOIN teams t ON t.id = p.team_id
  WHERE p.id = ? AND (t.id IS NULL OR ${teamVisible("t")})`;

async function notifyPostAuthor(postId: number, actorId: number, type: NotificationType, what: string) {
  const p = await one<{ user_id: number; username: string; body: string }>(
    "SELECT p.user_id, u.username, p.body FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?",
    postId,
  );
  if (!p) return;
  const snippet = p.body.length > 50 ? `${p.body.slice(0, 50)}…` : p.body;
  await notify(p.user_id, type, `${what}: “${snippet}”`, { actorId, link: `/p/${postId}` });
}

/** 🔥 on a comment, or take it back. Only on comments of posts you can see. */
export async function toggleCommentLike(fd: FormData) {
  const user = await requireUser();
  const commentId = int(fd, "comment_id");
  if (Number.isNaN(commentId)) return;
  const removed = await run("DELETE FROM comment_likes WHERE comment_id = ? AND user_id = ?", commentId, user.id);
  if (!removed.changes) {
    const c = await one<{ id: number; post_id: number; user_id: number; body: string }>(
      "SELECT id, post_id, user_id, body FROM comments WHERE id = ?",
      commentId,
    );
    if (!c || !(await one(`SELECT 1 ${VISIBLE_POST}`, c.post_id, user.id))) return;
    const added = await run(
      "INSERT INTO comment_likes (comment_id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
      c.id, user.id, Date.now(),
    );
    if (added.changes) {
      const snippet = c.body.length > 50 ? `${c.body.slice(0, 50)}…` : c.body;
      await notify(c.user_id, "comment_like", `gave your comment 🔥: “${snippet}”`, { actorId: user.id, link: `/p/${c.post_id}` });
    }
  }
  revalidateFeeds();
}

export async function toggleRepost(fd: FormData) {
  const user = await requireUser();
  const postId = int(fd, "post_id");
  if (Number.isNaN(postId)) return;
  const removed = await run("DELETE FROM reposts WHERE post_id = ? AND user_id = ?", postId, user.id);
  if (!removed.changes) {
    const added = await run(
      `INSERT INTO reposts (post_id, user_id, created_at) SELECT p.id, ?, ? ${VISIBLE_POST}
       ON CONFLICT DO NOTHING`,
      user.id, Date.now(), postId, user.id,
    );
    if (added.changes) await notifyPostAuthor(postId, user.id, "repost", "reposted your post");
  }
  revalidateFeeds();
}

// ------------------------------------------------------------------ profile

export async function updateProfile(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const displayName = str(fd, "display_name");
  const bio = str(fd, "bio").replace(/\s*\n\s*/g, " ");
  const favTeam = str(fd, "fav_team");
  const picked = fd.getAll("fav_sports").map(String);
  const known = new Set<string>(FAVORITE_SPORTS.map((s) => s.key));
  const sports = [...new Set(picked)].filter((k) => known.has(k));

  if (!displayName) return { error: "Display name can’t be empty." };
  if (displayName.length > 40) return { error: "Display name is too long (40 max)." };
  if (bio.length > BIO_MAX) return { error: `Bio is too long (${BIO_MAX} characters max).` };
  if (favTeam.length > FAV_TEAM_MAX) return { error: `Favorite team is too long (${FAV_TEAM_MAX} max).` };
  if (sports.length > MAX_FAVORITE_SPORTS) return { error: `Pick up to ${MAX_FAVORITE_SPORTS} favorite sports.` };

  // Photo: keep, replace with an upload, or remove.
  let avatar: string | null | undefined;
  if (str(fd, "remove_avatar") === "1") avatar = null;
  try {
    const uploaded = await saveImage(fd.get("avatar"));
    if (uploaded) avatar = uploaded;
  } catch (e) {
    return { error: (e as Error).message };
  }

  await run(
    `UPDATE users SET display_name = ?, bio = ?, fav_team = ?, fav_sports = ?,
       avatar = CASE WHEN ? THEN ? ELSE avatar END
     WHERE id = ?`,
    displayName, bio || null, favTeam || null, sports.join(",") || null,
    avatar !== undefined, avatar ?? null, user.id,
  );
  revalidateFeeds();
  return { ok: "Profile saved." };
}

// ------------------------------------------------------------------ follows & teams

export async function toggleFollow(fd: FormData) {
  const user = await requireUser();
  const target = int(fd, "user_id");
  if (Number.isNaN(target) || target === user.id) return;
  const removed = await run("DELETE FROM follows WHERE follower_id = ? AND followee_id = ?", user.id, target);
  if (!removed.changes) {
    const added = await run(
      `INSERT INTO follows (follower_id, followee_id, created_at) SELECT ?, id, ? FROM users WHERE id = ?
       ON CONFLICT DO NOTHING`,
      user.id, Date.now(), target,
    );
    if (added.changes) {
      await notify(target, "follow", "started following you", { actorId: user.id, link: `/u/${user.username}` });
    }
  }
  revalidateFeeds();
}

export async function toggleTeam(fd: FormData) {
  const user = await requireUser();
  const teamId = int(fd, "team_id");
  if (Number.isNaN(teamId)) return;
  await tx(async () => {
    const left = await run("DELETE FROM team_members WHERE team_id = ? AND user_id = ?", teamId, user.id);
    if (left.changes) {
      await ensureTeamOwner(teamId);
      return;
    }
    // Public teams are open to all; a private rivalry sub to that rivalry's members.
    // Other private teams need the invite link (joinTeamByCode).
    await run(
      `INSERT INTO team_members (team_id, user_id, joined_at, role) SELECT t.id, ?, ?, 'member' FROM teams t
       WHERE t.id = ? AND ${teamJoinable("t")}
       ON CONFLICT DO NOTHING`,
      user.id, Date.now(), teamId, user.id,
    );
    await ensureTeamOwner(teamId);
  });
  revalidateFeeds();
}

export async function joinTeamByCode(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const code = str(fd, "code").toUpperCase();
  const team = await one<{ id: number; slug: string }>("SELECT id, slug FROM teams WHERE invite_code = ?", code);
  if (!team) return { error: "That invite link isn’t valid anymore." };
  await run(
    `INSERT INTO team_members (team_id, user_id, joined_at, role) VALUES (?, ?, ?, 'member')
     ON CONFLICT DO NOTHING`,
    team.id, user.id, Date.now(),
  );
  revalidateFeeds();
  redirect(`/teams/${team.slug}`);
}

export async function createTeam(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const slug = str(fd, "slug").toLowerCase().replace(/^t\//, "");
  const name = str(fd, "name") || slug;
  const description = str(fd, "description").slice(0, 300);
  const isPrivate = str(fd, "privacy") === "private" ? 1 : 0;
  if (!TEAM_SLUG.test(slug)) return { error: "Team handle must be 3–21 letters, numbers or underscores." };
  if (slug === "join") return { error: "t/join is reserved. Try another handle." };
  if (name.length > 50) return { error: "Team name is too long (50 max)." };
  const created = await tx(async () => {
    const team = await one<{ id: number }>(
      `INSERT INTO teams (slug, name, description, created_by, is_private, created_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (slug) DO NOTHING RETURNING id`,
      slug, name, description, user.id, isPrivate, Date.now(),
    );
    if (team) {
      await run(
        "INSERT INTO team_members (team_id, user_id, joined_at, role) VALUES (?, ?, ?, 'owner')",
        team.id, user.id, Date.now(),
      );
      if (isPrivate) await ensureTeamInvite(team.id);
    }
    return team;
  });
  if (!created) return { error: `t/${slug} is taken. Try another handle.` };
  revalidateFeeds();
  redirect(`/teams/${slug}`);
}

// ------------------------------------------------------------------ team moderation

/** The team's id and the signed-in user, if they moderate it. */
async function requireMod(fd: FormData) {
  const user = await requireUser();
  const teamId = int(fd, "team_id");
  if (Number.isNaN(teamId)) return null;
  const role = await roleIn(teamId, user.id);
  return isMod(role) ? { user, teamId, role: role! } : null;
}

export async function setTeamPrivacy(fd: FormData) {
  const mod = await requireMod(fd);
  if (!mod) return;
  const isPrivate = str(fd, "privacy") === "private" ? 1 : 0;
  await run("UPDATE teams SET is_private = ? WHERE id = ?", isPrivate, mod.teamId);
  if (isPrivate) await ensureTeamInvite(mod.teamId);
  revalidateFeeds();
}

/** Owners and mods can make members mods; only the owner can take mod away. */
export async function setTeamRole(fd: FormData) {
  const mod = await requireMod(fd);
  if (!mod) return;
  const target = int(fd, "user_id");
  const role = str(fd, "role");
  if (Number.isNaN(target) || target === mod.user.id) return;
  const slug = (await one<{ slug: string }>("SELECT slug FROM teams WHERE id = ?", mod.teamId))?.slug;
  if (role === "mod") {
    const r = await run("UPDATE team_members SET role = 'mod' WHERE team_id = ? AND user_id = ? AND role = 'member'", mod.teamId, target);
    if (r.changes) {
      await notify(target, "team_role", `made you a 🛡️ moderator of t/${slug}`, { actorId: mod.user.id, link: `/teams/${slug}` });
    }
  } else if (role === "member" && mod.role === "owner") {
    await run("UPDATE team_members SET role = 'member' WHERE team_id = ? AND user_id = ? AND role = 'mod'", mod.teamId, target);
  }
  revalidateFeeds();
}

/** Owners can hand the team to another member; they become a mod. */
export async function transferTeam(fd: FormData) {
  const mod = await requireMod(fd);
  if (!mod || mod.role !== "owner") return;
  const target = int(fd, "user_id");
  if (Number.isNaN(target) || target === mod.user.id) return;
  await tx(async () => {
    const moved = await run("UPDATE team_members SET role = 'owner' WHERE team_id = ? AND user_id = ?", mod.teamId, target);
    if (moved.changes) {
      await run("UPDATE team_members SET role = 'mod' WHERE team_id = ? AND user_id = ?", mod.teamId, mod.user.id);
      const slug = (await one<{ slug: string }>("SELECT slug FROM teams WHERE id = ?", mod.teamId))?.slug;
      await notify(target, "team_role", `made you the 👑 owner of t/${slug}`, { actorId: mod.user.id, link: `/teams/${slug}` });
    }
  });
  revalidateFeeds();
}

/** Leaves a Team Rivalry. Blocked while you still have tokens riding on games there. */
/**
 * Takes someone out of a rivalry: calls off their open challenges (refunding any that held
 * tokens under the old rule), declines ones sent to them, hands ownership on if needed, and
 * removes them from the rivalry's team sub. Callers check nothing is in play first.
 */
async function removeFromLeague(leagueId: number, userId: number) {
  await tx(async () => {
    const mine = await all<{ id: number; week: string; challenger_stake: number; escrowed: number }>(
      `UPDATE challenges SET status = 'cancelled', settled_at = ?
       WHERE league_id = ? AND challenger_id = ? AND status = 'open'
       RETURNING id, week, challenger_stake, escrowed`,
      Date.now(), leagueId, userId,
    );
    for (const c of mine) if (c.escrowed) await credit(leagueId, userId, c.week, c.challenger_stake);
    const toMe = await all<{ challenger_id: number; week: string; challenger_stake: number; escrowed: number }>(
      `UPDATE challenges SET status = 'declined', settled_at = ?
       WHERE league_id = ? AND opponent_id = ? AND status = 'open'
       RETURNING challenger_id, week, challenger_stake, escrowed`,
      Date.now(), leagueId, userId,
    );
    for (const c of toMe) if (c.escrowed) await credit(leagueId, c.challenger_id, c.week, c.challenger_stake);
    await run("DELETE FROM league_members WHERE league_id = ? AND user_id = ?", leagueId, userId);
    // If the owner leaves, the longest-standing member takes over the rivalry's settings.
    await run(
      `UPDATE leagues SET owner_id = (
         SELECT user_id FROM league_members WHERE league_id = ? ORDER BY joined_at, user_id LIMIT 1)
       WHERE id = ? AND owner_id = ? AND EXISTS (SELECT 1 FROM league_members WHERE league_id = ?)`,
      leagueId, leagueId, userId, leagueId,
    );
    // Leaving the rivalry also leaves its team sub (handing it on if they owned it).
    const sub = await one<{ id: number }>("SELECT id FROM teams WHERE league_id = ?", leagueId);
    if (sub) {
      await run("DELETE FROM team_members WHERE user_id = ? AND team_id = ?", userId, sub.id);
      await ensureTeamOwner(sub.id);
    }
  });
}

/** Adds someone to a rivalry and its team sub. Returns false if they were already in. */
async function addToLeague(league: { id: number; name: string; owner_id: number }, userId: number) {
  return tx(async () => {
    const joined = await run(
      "INSERT INTO league_members (league_id, user_id, joined_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
      league.id, userId, Date.now(),
    );
    await run("DELETE FROM league_requests WHERE league_id = ? AND user_id = ?", league.id, userId);
    // Joining the rivalry also joins its team sub (created now if it's an older rivalry).
    const slug = await createLeagueTeam(league);
    if (joined.changes) {
      await run(
        `INSERT INTO team_members (team_id, user_id, joined_at, role) SELECT id, ?, ?, 'member' FROM teams WHERE slug = ?
         ON CONFLICT DO NOTHING`,
        userId, Date.now(), slug,
      );
    }
    return joined.changes > 0;
  });
}

export async function leaveLeague(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const leagueId = int(fd, "league_id");
  if (Number.isNaN(leagueId)) return { error: "Rivalry not found." };
  if ((await inPlayCount(leagueId, user.id)) > 0) {
    return { error: "You still have bets or accepted challenges in play here. You can leave once they settle." };
  }
  await removeFromLeague(leagueId, user.id);
  revalidateFeeds();
  redirect("/rivalry");
}

/** Posts show up on the feed and on profiles, so refresh every page. */
function revalidateFeeds() {
  revalidatePath("/", "layout");
}

export async function addComment(fd: FormData) {
  const user = await requireUser();
  const postId = int(fd, "post_id");
  const body = str(fd, "body").slice(0, 500);
  if (!body || Number.isNaN(postId)) return;
  const added = await run(
    `INSERT INTO comments (post_id, user_id, body, created_at) SELECT p.id, ?, ?, ? ${VISIBLE_POST}`,
    user.id, body, Date.now(), postId, user.id,
  );
  if (added.changes) {
    await notifyPostAuthor(postId, user.id, "comment", `commented “${body.length > 60 ? `${body.slice(0, 60)}…` : body}” on your post`);
  }
  revalidateFeeds();
}

/** Authors can delete their own posts; a team's owner and mods can remove posts in that team. */
export async function deletePost(fd: FormData) {
  const user = await requireUser();
  const postId = int(fd, "post_id");
  if (Number.isNaN(postId)) return;
  await run(
    `DELETE FROM posts p WHERE p.id = ? AND (p.user_id = ? OR EXISTS (
       SELECT 1 FROM team_members m WHERE m.team_id = p.team_id AND m.user_id = ? AND m.role IN ('owner','mod')))`,
    postId, user.id, user.id,
  );
  revalidateFeeds();
  // Deleted from the post's own page: that page is gone, so go back to the feed.
  if (str(fd, "from") === "post") redirect("/");
}

// ------------------------------------------------------------------ team rivalry (fantasy leagues)

function inviteCode() {
  // No 0/O/1/I so codes are easy to read out loud.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.randomBytes(6), (b) => alphabet[b % alphabet.length]).join("");
}

type SeasonForm = {
  startKey: string; periodDays: number; periods: number; bankroll: number; refill: number | null; betLead: number | null;
};

/** "Betting opens" choice: null = automatic, -1 = any time, else days before each challenge. */
function parseBetLead(fd: FormData): number | null | { error: string } {
  const v = str(fd, "bet_lead");
  if (!BET_LEAD_OPTIONS.some((o) => o.value === v)) return { error: "Pick when betting opens." };
  return v === "" ? null : Number(v);
}

/** Tokens for each new challenge after the first. Blank = same as the starting tokens (null). */
function parseRefill(fd: FormData): number | null | { error: string } {
  if (!str(fd, "refill")) return null;
  const refill = int(fd, "refill");
  const L = SEASON_LIMITS;
  if (!(refill >= L.minBankroll && refill <= L.maxBankroll)) {
    return { error: `Tokens for each new challenge must be between ${L.minBankroll} and ${L.maxBankroll.toLocaleString()}, or blank to match the starting tokens.` };
  }
  return refill;
}

/**
 * Reads season settings from a form. Start dates can't be in the past, before
 * `earliest` (the previous season's end), or too far ahead.
 */
function parseSeasonForm(fd: FormData, earliest?: string): SeasonForm | { error: string } {
  const today = dayKey();
  const startKey = str(fd, "start") || today;
  const periodDays = int(fd, "period_days");
  const periods = int(fd, "periods");
  const bankroll = int(fd, "bankroll");
  const L = SEASON_LIMITS;
  if (!isDayKey(startKey)) return { error: "Pick a start date." };
  if (startKey < today) return { error: "The season can’t start in the past." };
  if (earliest && startKey < earliest) {
    return { error: `The last season runs through ${shortDate(addDays(earliest, -1))}, so start on ${shortDate(earliest)} or later.` };
  }
  if (daysBetween(today, startKey) > L.maxLeadDays) return { error: `Start within ${L.maxLeadDays} days from today.` };
  if (!L.periodDays.includes(periodDays)) return { error: "Pick how long each challenge lasts." };
  if (!(periods >= 1 && periods <= L.maxPeriods)) return { error: `A season is 1 to ${L.maxPeriods} challenges.` };
  if (!(bankroll >= L.minBankroll && bankroll <= L.maxBankroll)) {
    return { error: `Starting tokens must be between ${L.minBankroll} and ${L.maxBankroll.toLocaleString()}.` };
  }
  const refill = parseRefill(fd);
  if (typeof refill === "object" && refill !== null) return refill;
  const betLead = parseBetLead(fd);
  if (typeof betLead === "object" && betLead !== null) return betLead;
  return { startKey, periodDays, periods, bankroll, refill: refill === bankroll ? null : refill, betLead };
}

async function insertSeason(leagueId: number, number: number, f: SeasonForm) {
  await run(
    `INSERT INTO seasons (league_id, number, start_key, period_days, periods, bankroll, refill, bet_lead_days, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    leagueId, number, f.startKey, f.periodDays, f.periods, f.bankroll, f.refill, f.betLead, Date.now(),
  );
  await run("UPDATE leagues SET weekly_bankroll = ? WHERE id = ?", f.bankroll, leagueId);
}

function describeSeason(f: SeasonForm) {
  const tokens = f.refill === null
    ? `${f.bankroll.toLocaleString()} tokens each`
    : `${f.bankroll.toLocaleString()} tokens to start, then ${f.refill.toLocaleString()} each new challenge`;
  return `${f.periods} × ${lengthAdj(f.periodDays)} challenges starting ${shortDate(f.startKey)}, ${tokens}`;
}

/** Loads a rivalry the current user owns. */
async function ownedLeague(fd: FormData): Promise<{ league: League; userId: number }> {
  const user = await requireUser();
  const league = await getLeague(int(fd, "league_id"));
  if (!league || !(await isMember(league.id, user.id))) throw new UserError("Rivalry not found.");
  if (league.owner_id !== user.id) throw new UserError("Only the rivalry’s owner can change its settings.");
  return { league, userId: user.id };
}

/**
 * Owner edits. Before a season starts, everything about it can change. Once it's
 * running, only its length (never shorter than the challenge in progress) and the
 * tokens handed out for later challenges can, so nobody's tokens change mid-challenge.
 */
export async function updateRivalrySettings(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const { league, userId } = await ownedLeague(fd);
    const name = str(fd, "name");
    if (!name || name.length > 50) return { error: "Give the rivalry a name (50 characters max)." };
    const season = await currentSeason(league);
    const state = seasonState(season);
    let changed: string | null = null;

    // Once anyone has a bet or head-to-head in, dates, length and starting tokens are locked
    // (moving them would leave those bets filed under the wrong challenge).
    const locked = state.status === "active" || (state.status === "upcoming" && (await seasonHasAction(season)));

    if (state.status === "upcoming" && !locked) {
      const prev = await one<{ start_key: string; period_days: number; periods: number }>(
        "SELECT start_key, period_days, periods FROM seasons WHERE league_id = ? AND number = ?",
        league.id, season.number - 1,
      );
      const f = parseSeasonForm(fd, prev ? seasonEndKey(prev) : undefined);
      if ("error" in f) return f;
      const same = f.startKey === season.start_key && f.periodDays === season.period_days &&
        f.periods === season.periods && f.bankroll === season.bankroll && f.refill === season.refill &&
        f.betLead === season.bet_lead_days;
      if (!same) {
        await run(
          `UPDATE seasons SET start_key = ?, period_days = ?, periods = ?, bankroll = ?, refill = ?,
             refill_next = NULL, refill_next_from = NULL, bet_lead_days = ? WHERE id = ?`,
          f.startKey, f.periodDays, f.periods, f.bankroll, f.refill, f.betLead, season.id,
        );
        await run("UPDATE leagues SET weekly_bankroll = ? WHERE id = ?", f.bankroll, league.id);
        changed = `updated Season ${season.number}: ${describeSeason(f)}`;
      }
    } else if (locked) {
      const periods = int(fd, "periods");
      const min = state.index + 1;
      if (!(periods >= min && periods <= SEASON_LIMITS.maxPeriods)) {
        return {
          error: `This season is on ${periodName(season, state.index)}, so it can be ${min} to ${SEASON_LIMITS.maxPeriods} challenges long.`,
        };
      }
      const refill = parseRefill(fd);
      if (typeof refill === "object" && refill !== null) return refill;
      const changes: string[] = [];
      if (periods !== season.periods) {
        await run("UPDATE seasons SET periods = ? WHERE id = ?", periods, season.id);
        changes.push(periods === min
          ? `set Season ${season.number} to end after ${periodName(season, state.index)} (the current challenge)`
          : `changed Season ${season.number} to ${periods} challenges`);
      }
      // A new amount starts with the next challenge; the current one keeps what it started with.
      const next = refill ?? season.bankroll;
      if (next !== challengeTokens(season, state.index + 1)) {
        await run(
          "UPDATE seasons SET refill = ?, refill_next = ?, refill_next_from = ? WHERE id = ?",
          state.index >= 1 ? challengeTokens(season, state.index) : next, next, state.index + 1, season.id,
        );
        if (periods > min) {
          changes.push(`set new challenges to start with ${next.toLocaleString()} tokens, from ${periodName(season, state.index + 1)} on`);
        }
      }
      // When betting opens only affects bets placed from now on, so it can change anytime.
      const betLead = parseBetLead(fd);
      if (typeof betLead === "object" && betLead !== null) return betLead;
      if (betLead !== season.bet_lead_days) {
        await run("UPDATE seasons SET bet_lead_days = ? WHERE id = ?", betLead, season.id);
        changes.push(`changed when betting opens: ${BET_LEAD_OPTIONS.find((o) => o.value === (betLead === null ? "" : String(betLead)))!.label.toLowerCase()}`);
      }
      changed = changes.join(" and ") || null;
    }

    if (name !== league.name) {
      await run("UPDATE leagues SET name = ? WHERE id = ?", name, league.id);
    }
    // Public / private. Going public lets everyone who asked straight in.
    const privacy = str(fd, "privacy");
    let privacyChanged = false;
    if (privacy === "public" || privacy === "private") {
      const isPrivate = privacy === "private" ? 1 : 0;
      if (isPrivate !== league.is_private) {
        await run("UPDATE leagues SET is_private = ? WHERE id = ?", isPrivate, league.id);
        privacyChanged = true;
        if (!isPrivate) {
          const waiting = await all<{ user_id: number }>("SELECT user_id FROM league_requests WHERE league_id = ?", league.id);
          for (const w of waiting) {
            if (await addToLeague({ ...league, name }, w.user_id)) {
              await notify(w.user_id, "rivalry_member", `made ${name} public, so you’re in!`, { actorId: userId, link: `/rivalry/${league.id}` });
            }
          }
        }
      }
    }
    if (changed) {
      await notifyRivalry(league.id, userId, "rivalry_season", `${changed} in ${name}`, {
        actorId: userId,
        link: `/rivalry/${league.id}`,
      });
    }
    revalidateFeeds();
    return { ok: changed || privacyChanged || name !== league.name ? "Saved." : "Nothing changed." };
  } catch (e) {
    return userMessage(e);
  }
}

/**
 * Owner ends the rivalry (its current season) right now. Only once nothing is in play, so no
 * payout is lost; unaccepted challenges are called off. The top three get a congrats, and
 * everyone else hears the final standings are in.
 */
export async function endRivalryNow(_: FormState, fd: FormData): Promise<FormState> {
  let leagueId: number;
  try {
    const { league } = await ownedLeague(fd);
    leagueId = league.id;
    const season = await currentSeason(league);
    const state = seasonState(season);
    if (state.status === "over") throw new UserError("It’s already over.");
    const end = seasonEndKey(season);
    const inPlay = (await one<{ n: number }>(
      `SELECT ((SELECT COUNT(*) FROM bets WHERE league_id = ? AND week >= ? AND week < ? AND status = 'pending')
        + (SELECT COUNT(*) FROM challenges WHERE league_id = ? AND week >= ? AND week < ? AND status = 'accepted'))::int AS n`,
      league.id, season.start_key, end, league.id, season.start_key, end,
    ))!.n;
    if (inPlay > 0) {
      throw new UserError(
        `${inPlay} bet${inPlay === 1 ? " is" : "s are"} still in play. You can end it once ${inPlay === 1 ? "it settles" : "they settle"}, so nobody loses a payout.`,
      );
    }

    const now = Date.now();
    await tx(async () => {
      // Call off head-to-heads nobody accepted (refunding any from before stakes were held at accept).
      const open = await all<{ challenger_id: number; week: string; challenger_stake: number; escrowed: number }>(
        `UPDATE challenges SET status = 'cancelled', settled_at = ?
         WHERE league_id = ? AND week >= ? AND week < ? AND status = 'open'
         RETURNING challenger_id, week, challenger_stake, escrowed`,
        now, league.id, season.start_key, end,
      );
      for (const c of open) if (c.escrowed) await credit(league.id, c.challenger_id, c.week, c.challenger_stake);
      // Over from now; the season stops after the challenge in progress.
      const ended = await run(
        "UPDATE seasons SET periods = ?, ended_at = ? WHERE id = ? AND ended_at IS NULL",
        state.status === "upcoming" ? 1 : state.index + 1, now, season.id,
      );
      if (ended.changes !== 1) throw new UserError("It’s already over.");
    });

    const final = await currentSeason(league);
    const top = await podium(league, final, seasonState(final, now));
    const link = `/rivalry/${league.id}`;
    for (const t of top) {
      const net = `${t.net >= 0 ? "+" : "−"}${Math.abs(t.net).toLocaleString()} tokens`;
      const text =
        t.place === 1 ? `🏆 You won ${league.name}! Final: ${net}. Congrats, champ.`
        : t.place === 2 ? `🥈 2nd place in ${league.name} (${net}). Nicely done.`
        : `🥉 3rd place in ${league.name} (${net}). You made the podium!`;
      await notify(t.id, "rivalry_result", text, { link });
    }
    const onPodium = new Set(top.map((t) => t.id));
    for (const m of await members(league.id)) {
      if (!onPodium.has(m.id)) await notify(m.id, "rivalry_result", `🏁 ${league.name} is over. Final standings are in.`, { link });
    }
    revalidateFeeds();
  } catch (e) {
    return userMessage(e);
  }
  redirect(`/rivalry/${leagueId}`);
}

/** After a season ends, the owner starts the next one with fresh settings. */
export async function startNextSeason(_: FormState, fd: FormData): Promise<FormState> {
  let leagueId: number;
  try {
    const { league, userId } = await ownedLeague(fd);
    leagueId = league.id;
    const season = await currentSeason(league);
    if (seasonState(season).status !== "over") {
      throw new UserError("The current season is still going. Shorten it in the settings if you want it to end sooner.");
    }
    const f = parseSeasonForm(fd, seasonEndKey(season));
    if ("error" in f) return f;
    await tx(() => insertSeason(league.id, season.number + 1, f));
    await notifyRivalry(league.id, userId, "rivalry_season", `started Season ${season.number + 1} of ${league.name}: ${describeSeason(f)}`, {
      actorId: userId,
      link: `/rivalry/${league.id}`,
    });
    revalidateFeeds();
  } catch (e) {
    return userMessage(e);
  }
  redirect(`/rivalry/${leagueId}`);
}

export async function createLeague(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const name = str(fd, "name");
  if (!name || name.length > 50) return { error: "Give the rivalry a name (50 characters max)." };
  const season = parseSeasonForm(fd);
  if ("error" in season) return season;
  const bankroll = season.bankroll;
  const isPrivate = str(fd, "privacy") === "private" ? 1 : 0;
  const id = await tx(async () => {
    let league: { id: number } | undefined;
    while (!league) {
      league = await one<{ id: number }>(
        `INSERT INTO leagues (name, invite_code, owner_id, weekly_bankroll, is_private, created_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (invite_code) DO NOTHING RETURNING id`,
        name, inviteCode(), user.id, bankroll, isPrivate, Date.now(),
      );
    }
    await run(
      "INSERT INTO league_members (league_id, user_id, joined_at) VALUES (?, ?, ?)",
      league.id, user.id, Date.now(),
    );
    await insertSeason(league.id, 1, season);
    // Every rivalry gets its own members-only team sub.
    await createLeagueTeam({ id: league.id, name, owner_id: user.id });
    return league.id;
  });
  revalidateFeeds();
  redirect(`/rivalry/${id}`);
}

export async function joinLeague(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const code = str(fd, "code").toUpperCase();
  const league = await one<{ id: number; name: string; owner_id: number; is_private: number }>(
    "SELECT id, name, owner_id, is_private FROM leagues WHERE invite_code = ?",
    code,
  );
  if (!league) return { error: "No rivalry with that invite code." };
  if (await isMember(league.id, user.id)) redirect(`/rivalry/${league.id}`);

  if (league.is_private) {
    const asked = await run(
      "INSERT INTO league_requests (league_id, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING",
      league.id, user.id, Date.now(),
    );
    if (asked.changes) {
      await notify(league.owner_id, "rivalry_request", `asked to join ${league.name}`, {
        actorId: user.id,
        link: `/rivalry/${league.id}/settings#requests`,
      });
    }
    revalidateFeeds();
    return { ok: `Request sent. ${league.name} is private, so the owner has to approve you. You’ll get a notification.` };
  }

  if (await addToLeague(league, user.id)) {
    await notifyRivalry(league.id, user.id, "rivalry_join", `joined ${league.name}`, {
      actorId: user.id,
      link: `/rivalry/${league.id}`,
    });
  }
  revalidateFeeds();
  redirect(`/rivalry/${league.id}`);
}

/** Owner approves or turns down a request to join a private rivalry. */
export async function respondJoinRequest(fd: FormData) {
  let owned: Awaited<ReturnType<typeof ownedLeague>>;
  try {
    owned = await ownedLeague(fd);
  } catch (e) {
    if (e instanceof UserError) return; // not the owner (or not found): nothing to do
    throw e;
  }
  const { league, userId: ownerId } = owned;
  const target = int(fd, "user_id");
  if (Number.isNaN(target)) return;
  const request = await one("SELECT 1 FROM league_requests WHERE league_id = ? AND user_id = ?", league.id, target);
  if (!request) return;
  const link = `/rivalry/${league.id}`;
  if (str(fd, "action") === "approve") {
    if (await addToLeague(league, target)) {
      await notify(target, "rivalry_member", `approved your request. You’re in ${league.name}!`, { actorId: ownerId, link });
      await notifyRivalry(league.id, target, "rivalry_join", `joined ${league.name}`, { actorId: target, link });
    }
  } else {
    await run("DELETE FROM league_requests WHERE league_id = ? AND user_id = ?", league.id, target);
    await notify(target, "rivalry_member", `didn’t approve your request to join ${league.name}`, { actorId: ownerId, link: "/rivalry" });
  }
  revalidateFeeds();
}

/** Owner removes a member (not themselves), once nothing of theirs is in play. */
export async function removeMember(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const { league, userId: ownerId } = await ownedLeague(fd);
    const target = int(fd, "user_id");
    if (Number.isNaN(target) || target === ownerId) throw new UserError("You can’t remove yourself. Leave the rivalry instead.");
    if (!(await isMember(league.id, target))) throw new UserError("They’re not in this rivalry anymore.");
    const n = await inPlayCount(league.id, target);
    if (n > 0) {
      throw new UserError(`They have ${n} bet${n === 1 ? "" : "s"} in play. You can remove them once ${n === 1 ? "it settles" : "those settle"}.`);
    }
    await removeFromLeague(league.id, target);
    await notify(target, "rivalry_member", `removed you from ${league.name}`, { actorId: ownerId, link: "/rivalry" });
    revalidateFeeds();
    return { ok: "Removed." };
  } catch (e) {
    return userMessage(e);
  }
}

// ------------------------------------------------------------------ betting

async function loadBetContext(fd: FormData) {
  const user = await requireUser();
  await syncGames();
  const league = await getLeague(int(fd, "league_id"));
  if (!league || !(await isMember(league.id, user.id))) throw new UserError("You're not in this rivalry.");
  const game = await getGame(str(fd, "game_id"));
  if (!game) throw new UserError("Game not found.");
  if (game.commence_time <= Date.now() || game.completed) {
    throw new UserError("That game has started. Betting is closed.");
  }
  // A bet counts toward the challenge its game starts in, once that challenge is open for betting.
  const { season, state } = await liveChallenge(league);
  if (state.status === "over") {
    throw new UserError("This season is over. Betting opens again when the owner starts the next season.");
  }
  const ci = challengeIndexAt(season, game.commence_time);
  if (ci === null) throw new UserError("That game isn’t during this season, so it can’t count.");
  if (bettingOpensAt(season, ci) > Date.now()) {
    throw new UserError(`Betting on ${periodName(season, ci)} games hasn’t opened yet.`);
  }
  const week = periodKey(season, ci);
  const market = str(fd, "market") as MarketKey;
  const outcomes = game.markets[market];
  const selection = str(fd, "selection");
  const idx = outcomes?.findIndex((o) => o.name === selection) ?? -1;
  if (!outcomes || idx < 0) throw new UserError("That line isn't available anymore.");
  const stake = int(fd, "stake");
  if (!(stake >= 1)) throw new UserError("Enter a whole number of tokens.");
  return { user, league, game, market, outcomes, idx, outcome: outcomes[idx], stake, week, bankroll: challengeTokens(season, ci) };
}

function userMessage(e: unknown): FormState {
  if (e instanceof UserError) return { error: e.message };
  console.error(e);
  return { error: "Something went wrong. Try again." };
}

export async function placeBet(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const { user, league, game, market, outcome, stake, week, bankroll } = await loadBetContext(fd);
    await tx(async () => {
      await ensureWallet(league.id, user.id, week, bankroll);
      if (!(await debit(league.id, user.id, week, stake))) throw new UserError("Not enough tokens for this challenge.");
      await run(
        `INSERT INTO bets (league_id, user_id, week, game_id, market, selection, point, price, stake, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        league.id, user.id, week, game.id, market, outcome.name, outcome.point ?? null,
        outcome.price, stake, Date.now(),
      );
    });
    revalidatePath(`/rivalry/${league.id}`, "layout");
    return {
      ok: `Locked in ${describePick(market, outcome.name, outcome.point)} for ${stake} tokens. Pays ${bookPayout(stake, outcome.price)} if it hits.`,
    };
  } catch (e) {
    return userMessage(e);
  }
}

/**
 * Pre-game cash out of a bet against the book. The server prices it from the current
 * line; if that's lower than the offer the user saw, nothing happens and they see the new price.
 */
export async function cashOutBet(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const user = await requireUser();
    await syncGames();
    const betId = int(fd, "bet_id");
    const expected = int(fd, "expected");
    const b = await one<{
      id: number; league_id: number; user_id: number; week: string; game_id: string; status: string;
      market: MarketKey; selection: string; point: number | null; price: number; stake: number;
    }>("SELECT * FROM bets WHERE id = ?", betId);
    if (!b || b.user_id !== user.id) throw new UserError("Bet not found.");
    if (b.status !== "pending") throw new UserError("This bet is already settled.");
    const game = await getGame(b.game_id);
    if (!game || game.commence_time <= Date.now() || game.completed) {
      throw new UserError("🔒 The game has started, so this bet is locked in until it settles.");
    }
    const offer = cashOutOffer(b, game.markets);
    if (offer === null) throw new UserError("Cash out isn’t available: that exact line is off the board right now.");
    if (!Number.isNaN(expected) && offer < expected) {
      throw new UserError(`The line moved. The offer is now ${offer} tokens. Tap again to take it.`);
    }
    await tx(async () => {
      const claimed = await run(
        "UPDATE bets SET status = 'cashed', payout = ?, settled_at = ? WHERE id = ? AND status = 'pending'",
        offer, Date.now(), b.id,
      );
      if (claimed.changes !== 1) throw new UserError("This bet is already settled.");
      await credit(b.league_id, b.user_id, b.week, offer);
    });
    revalidatePath(`/rivalry/${b.league_id}`, "layout");
    const diff = offer - b.stake;
    return { ok: `Cashed out for ${offer} tokens (${diff >= 0 ? "+" : "−"}${Math.abs(diff)}).` };
  } catch (e) {
    return userMessage(e);
  }
}

export async function createChallenge(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const { user, league, game, market, outcomes, idx, outcome, stake, week, bankroll } = await loadBetContext(fd);
    if (outcomes.length !== 2) throw new UserError("Head-to-head needs a two-sided line.");
    const opponentRaw = str(fd, "opponent_id");
    const opponentId = opponentRaw ? Number(opponentRaw) : null;
    if (opponentId !== null) {
      if (opponentId === user.id) throw new UserError("You can't challenge yourself.");
      if (!Number.isInteger(opponentId) || !(await isMember(league.id, opponentId))) {
        throw new UserError("That person isn't in this rivalry.");
      }
    }
    const fair = noVigProbs(outcomes)[idx];
    const oppStake = opponentStake(stake, fair);
    // Tokens stay in the challenger's balance until someone accepts; just check they have enough now.
    if ((await ensureWallet(league.id, user.id, week, bankroll)) < stake) throw new UserError("Not enough tokens for this challenge.");
    await run(
      `INSERT INTO challenges (league_id, week, game_id, market, selection, point, fair_prob,
         challenger_id, opponent_id, challenger_stake, opponent_stake, escrowed, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      league.id, week, game.id, market, outcome.name, outcome.point ?? null, fair,
      user.id, opponentId, stake, oppStake, Date.now(),
    );
    const theirSide = otherPick(market, outcome.name, outcome.point ?? null, game.home, game.away);
    const offer = `${theirSide} for ${oppStake} tokens (they risk ${stake}) in ${league.name}, ${game.away} @ ${game.home}`;
    const link = `/rivalry/${league.id}`;
    if (opponentId !== null) {
      await notify(opponentId, "challenge_offer", `challenged you 🥊: take ${offer}`, { actorId: user.id, link });
    } else {
      await notifyRivalry(league.id, user.id, "challenge_open", `posted an open challenge 🥊: take ${offer}`, {
        actorId: user.id,
        link,
      });
    }
    revalidatePath(`/rivalry/${league.id}`, "layout");
    return {
      ok: `Challenge sent: you take ${describePick(market, outcome.name, outcome.point)} for ${stake}, they risk ${oppStake}. Winner takes ${stake + oppStake}. Your tokens stay put until it’s accepted.`,
    };
  } catch (e) {
    return userMessage(e);
  }
}

export async function respondChallenge(fd: FormData) {
  const user = await requireUser();
  await syncGames();
  const id = int(fd, "challenge_id");
  const action = str(fd, "action");
  if (Number.isNaN(id)) return;
  const c = await one<{
    id: number; league_id: number; week: string; game_id: string; status: string; escrowed: number;
    challenger_id: number; opponent_id: number | null; challenger_stake: number; opponent_stake: number;
    market: MarketKey; selection: string; point: number | null;
  }>("SELECT * FROM challenges WHERE id = ?", id);
  if (!c || c.status !== "open") return;
  const league = await getLeague(c.league_id);
  if (!league || !(await isMember(league.id, user.id))) return;
  const game = await getGame(c.game_id);
  const live = await liveChallenge(league);
  const ci = challengeIndexAt(live.season, game?.commence_time ?? 0);

  let challengerShort = false;
  let outcome: "accepted" | "cancelled" | "declined" | null = null;
  try {
    await tx(async () => {
      if (action === "accept") {
        if (user.id === c.challenger_id) return;
        if (c.opponent_id !== null && c.opponent_id !== user.id) return;
        if (!game || game.commence_time <= Date.now()) return;
        // Head-to-heads count toward the challenge their game is in, which must still be this season's.
        if (live.state.status === "over" || ci === null || periodKey(live.season, ci) !== c.week) return;
        // Both stakes come out together, only now that the bet is on.
        if (!c.escrowed) {
          await ensureWallet(league.id, c.challenger_id, c.week, challengeTokens(live.season, ci));
          if (!(await debit(league.id, c.challenger_id, c.week, c.challenger_stake))) {
            challengerShort = true;
            throw new UserError("Challenger no longer has enough tokens.");
          }
        }
        await ensureWallet(league.id, user.id, c.week, challengeTokens(live.season, ci));
        if (!(await debit(league.id, user.id, c.week, c.opponent_stake))) {
          throw new UserError("You don't have enough tokens for this one.");
        }
        const claimed = await run(
          "UPDATE challenges SET status = 'accepted', opponent_id = ?, escrowed = 1 WHERE id = ? AND status = 'open'",
          user.id, c.id,
        );
        // Someone else got there first: roll back both debits.
        if (claimed.changes !== 1) throw new UserError("Challenge already taken.");
        outcome = "accepted";
      } else if (
        (action === "cancel" && user.id === c.challenger_id) ||
        (action === "decline" && user.id === c.opponent_id)
      ) {
        const claimed = await run(
          "UPDATE challenges SET status = ?, settled_at = ? WHERE id = ? AND status = 'open'",
          action === "cancel" ? "cancelled" : "declined", Date.now(), c.id,
        );
        // Only older challenges had their stake taken up front.
        if (claimed.changes === 1 && c.escrowed) {
          await credit(c.league_id, c.challenger_id, c.week, c.challenger_stake);
        }
        if (claimed.changes === 1) outcome = action === "cancel" ? "cancelled" : "declined";
      }
    });
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
  }

  const pick = describePick(c.market, c.selection, c.point);
  const link = `/rivalry/${c.league_id}`;
  if (challengerShort) {
    // The challenger spent the tokens elsewhere, so this challenge can't happen.
    const voided = await run(
      "UPDATE challenges SET status = 'void', settled_at = ? WHERE id = ? AND status = 'open'",
      Date.now(), c.id,
    );
    if (voided.changes) {
      await notify(
        c.challenger_id, "challenge_void",
        `tried to accept your ${pick} challenge, but you no longer had ${c.challenger_stake} tokens, so it was voided`,
        { actorId: user.id, link },
      );
    }
  } else if (outcome === "accepted") {
    await notify(
      c.challenger_id, "challenge_accepted",
      `accepted your ${pick} challenge. 🔒 Locked in: ${c.challenger_stake + c.opponent_stake}-token pot`,
      { actorId: user.id, link },
    );
  } else if (outcome === "declined") {
    await notify(c.challenger_id, "challenge_declined", `declined your ${pick} challenge`, { actorId: user.id, link });
  } else if (outcome === "cancelled" && c.opponent_id !== null) {
    await notify(c.opponent_id, "challenge_cancelled", `called off their ${pick} challenge to you`, { actorId: user.id, link });
  }
  revalidatePath(`/rivalry/${c.league_id}`, "layout");
}

/** Shares a settled in-app win to the public feed as a verified post. */
export async function shareWin(fd: FormData) {
  const user = await requireUser();
  const kind = str(fd, "kind");
  const id = int(fd, "id");
  if (Number.isNaN(id)) return;
  let post: { body: string; pick: string; odds: number | null; stake: number; payout: number } | null = null;

  if (kind === "bet") {
    const b = await one<{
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
    const c = await one<{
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
  await run(
    `INSERT INTO posts (user_id, body, pick, odds, stake, payout, verified, bet_ref, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?) ON CONFLICT (bet_ref) DO NOTHING`,
    user.id, post.body, post.pick, post.odds, post.stake, post.payout, `${kind}:${id}`, Date.now(),
  );
  revalidateFeeds();
  redirect("/");
}

/** Sample-data mode: finish a game immediately so you can watch bets settle. */
export async function simulateFinish(fd: FormData) {
  await requireUser();
  await mockFinishNow(str(fd, "game_id"));
  const leagueId = int(fd, "league_id");
  if (!Number.isNaN(leagueId)) revalidatePath(`/rivalry/${leagueId}`, "layout");
}
