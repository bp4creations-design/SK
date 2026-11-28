import "server-only";
import { headers } from "next/headers";

/**
 * Sends email through Resend's HTTP API (https://resend.com), so there's no SDK to install.
 * Without RESEND_API_KEY in local dev, the email is printed to the server console instead,
 * so you can click the link from the terminal.
 */
export function emailConfigured() {
  return !!process.env.RESEND_API_KEY || process.env.NODE_ENV !== "production";
}

export async function sendEmail(msg: { to: string; subject: string; text: string; html: string }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    if (process.env.NODE_ENV === "production") throw new Error("Email isn't set up (RESEND_API_KEY is missing).");
    console.log(`\n[mail] To: ${msg.to}\n[mail] Subject: ${msg.subject}\n${msg.text}\n`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || "NXTPIXS <onboarding@resend.dev>",
      to: [msg.to],
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
    }),
  });
  if (!res.ok) {
    // Log the status only: the response can echo addresses back.
    console.error(`[mail] Resend rejected the email (${res.status})`);
    throw new Error("Couldn't send the email. Try again in a minute.");
  }
}

/**
 * Absolute URL for links in emails. Never built from the request's Host header in
 * production, since a forged Host would put someone else's site in a reset link.
 */
export async function appUrl(path: string) {
  let base = process.env.APP_URL?.replace(/\/+$/, "");
  if (!base && process.env.VERCEL_PROJECT_PRODUCTION_URL) base = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  if (!base) {
    if (process.env.NODE_ENV === "production") throw new Error("APP_URL isn't set, so email links can't be built.");
    const h = await headers();
    base = `http://${h.get("host")}`;
  }
  return base + path;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** A plain, single-button email that reads fine in any client. */
export function buttonEmail(opts: { heading: string; body: string; button: string; url: string; footer: string }) {
  const text = `${opts.heading}\n\n${opts.body}\n\n${opts.button}: ${opts.url}\n\n${opts.footer}`;
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#111">
  <h2 style="margin:0 0 12px">${esc(opts.heading)}</h2>
  <p style="margin:0 0 20px;line-height:1.5">${esc(opts.body)}</p>
  <p style="margin:0 0 20px"><a href="${esc(opts.url)}" style="display:inline-block;background:#2563eb;color:#fff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600">${esc(opts.button)}</a></p>
  <p style="margin:0 0 8px;font-size:13px;color:#555;word-break:break-all">Or open this link: ${esc(opts.url)}</p>
  <p style="margin:16px 0 0;font-size:13px;color:#555">${esc(opts.footer)}</p>
</div>`;
  return { text, html };
}
