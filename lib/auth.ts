import "server-only";
import crypto from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { one, run } from "./db";

const COOKIE = "bb_session";
const SESSION_DAYS = 30;

export type User = { id: number; username: string; display_name: string; avatar: string | null };

export function hashPassword(pw: string) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export function verifyPassword(pw: string, stored: string) {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = crypto.scryptSync(pw, Buffer.from(saltHex, "hex"), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

export async function startSession(userId: number) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = Date.now() + SESSION_DAYS * 86400_000;
  await run("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)", token, userId, expires);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expires),
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await run("DELETE FROM sessions WHERE token = ?", token);
  jar.delete(COOKIE);
}

/** The signed-in user, looked up once per request. */
export const getUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const u = await one<User>(
    `SELECT u.id, u.username, u.display_name, u.avatar FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > ?`,
    token,
    Date.now(),
  );
  return u ?? null;
});

export async function requireUser(): Promise<User> {
  const u = await getUser();
  if (!u) redirect("/login");
  return u;
}

// ------------------------------------------------------------------ one-time email links

export type TokenKind = "verify" | "reset";

export const TOKEN_TTL: Record<TokenKind, number> = {
  verify: 24 * 3600_000,
  reset: 3600_000,
};

const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

/** Makes a single-use link token; only its hash is stored. Older unused ones of the same kind stop working. */
export async function createAuthToken(userId: number, kind: TokenKind, email: string) {
  const raw = crypto.randomBytes(32).toString("base64url");
  const now = Date.now();
  await run(
    "UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND kind = ? AND used_at IS NULL",
    now, userId, kind,
  );
  await run(
    `INSERT INTO auth_tokens (token_hash, user_id, kind, email, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)`,
    sha256(raw), userId, kind, email, now, now + TOKEN_TTL[kind],
  );
  return raw;
}

/** The token's row if it's live, without using it up. */
export function peekAuthToken(raw: string, kind: TokenKind) {
  return one<{ user_id: number; email: string }>(
    "SELECT user_id, email FROM auth_tokens WHERE token_hash = ? AND kind = ? AND used_at IS NULL AND expires_at > ?",
    sha256(raw), kind, Date.now(),
  );
}

/** Uses a token up; returns its row only for the one caller that got it. */
export async function consumeAuthToken(raw: string, kind: TokenKind) {
  const now = Date.now();
  return one<{ user_id: number; email: string }>(
    `UPDATE auth_tokens SET used_at = ?
     WHERE token_hash = ? AND kind = ? AND used_at IS NULL AND expires_at > ?
     RETURNING user_id, email`,
    now, sha256(raw), kind, now,
  );
}

/** Whether a link of this kind went to this user in the last `ms` (to stop email floods). */
export async function sentRecently(userId: number, kind: TokenKind, ms: number) {
  return !!(await one(
    "SELECT 1 FROM auth_tokens WHERE user_id = ? AND kind = ? AND created_at > ?",
    userId, kind, Date.now() - ms,
  ));
}

/** Logs a user out everywhere (after a password reset). */
export async function endAllSessions(userId: number) {
  await run("DELETE FROM sessions WHERE user_id = ?", userId);
}

export type VerifyResult = "verified" | "invalid" | "taken" | "changed";

/** Marks the email in a verify link as confirmed, if it's still the account's email and nobody else verified it first. */
export async function verifyEmailToken(raw: string): Promise<VerifyResult> {
  const t = await peekAuthToken(raw, "verify");
  if (!t) return "invalid";
  const u = await one<{ email: string | null }>("SELECT email FROM users WHERE id = ?", t.user_id);
  if (!u?.email || u.email.toLowerCase() !== t.email.toLowerCase()) return "changed";
  const other = await one(
    "SELECT 1 FROM users WHERE lower(email) = lower(?) AND email_verified_at IS NOT NULL AND id <> ?",
    t.email, t.user_id,
  );
  if (other) return "taken";
  if (!(await consumeAuthToken(raw, "verify"))) return "invalid";
  try {
    await run("UPDATE users SET email_verified_at = ? WHERE id = ? AND email = ?", Date.now(), t.user_id, u.email);
  } catch (e) {
    // Another account verified the same address a moment earlier (unique index).
    if ((e as { code?: string }).code === "23505") return "taken";
    throw e;
  }
  return "verified";
}
