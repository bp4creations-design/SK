import { syncGames } from "@/lib/odds";

/**
 * Refreshes odds and settles finished bets even when nobody has the site open.
 * Vercel Cron calls this with `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  await syncGames();
  return Response.json({ ok: true, at: new Date().toISOString() });
}
