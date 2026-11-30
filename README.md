# NXTPIXS

A social app for sports bettors: post your winning slips to a feed, and run free-to-play
token leagues with friends using live DraftKings lines. No real money. Tokens have no cash value.

## Run it

```powershell
npm install
npm run dev
```

Open http://localhost:3000, sign up, join or create a Team, and start a Team Rivalry to share the invite link.

With no API key it runs on **sample games and odds**, and each pending bet gets a
**⏩ Sim final** button so you can watch bets settle right away.

## Live DraftKings odds

DraftKings has no public API, so live lines come from [The Odds API](https://the-odds-api.com),
filtered to the `draftkings` bookmaker.

1. Get a free key (500 requests/month).
2. Copy `.env.example` to `.env.local` and set `ODDS_API_KEY`.
3. Restart `npm run dev`.

Quota use is automatic. One odds refresh costs 3 credits per sport. The app reads the
credits left (the API reports it on every call), always keeps 40 back, and spreads the rest
evenly until the 1st of next month, never refreshing more often than every 15 minutes.
On the free 500-credit plan that works out to roughly every 6 hours with one sport, or every
12 hours with two. A paid plan makes refreshes as frequent as every 15 minutes.

Final scores come from ESPN’s public scoreboard, which is free, so settling bets never uses
Odds API credits. Games with a bet or head-to-head on them are checked every few minutes once
they should be about over. The Odds API scores endpoint (2 credits, using the 40 kept back) is
only a fallback for games ESPN hasn’t settled 30 minutes later.

Refreshes happen when someone loads a page or when `/api/cron/sync` is called.

## How the game works

| | |
|---|---|
| **Team Rivalry** | The fantasy side: private leagues joined by invite link. Each rivalry sets a token amount (default 1,000). Every member starts each week (Mon 12 AM ET to Sun night) with exactly that. |
| **Bet vs. the book** | Moneyline, spread and total at the DraftKings price. A win pays standard American-odds payouts in tokens. Lines lock at kickoff. |
| **Head-to-head** | Challenge one friend, or leave it open to anyone in the rivalry. The house edge is removed: the two DK prices are normalized to fair win probabilities, and the opponent's stake is set so neither side has an edge (`yourStake × (1−p) / p`). On a −110/−110 spread that's an even-money bet. Winner takes the pot; a push refunds both. Unaccepted challenges are refunded at kickoff. |
| **Weekly crown** | Whoever holds the most tokens when the week ends wins it. Crowns are tallied all season on the rivalry page. |
| **Teams** | Public, subreddit-style communities (`t/handle`). Anyone can create, join or leave one, and post into teams they've joined. |
| **Following** | Follow other users from their profile. The feed's Following tab shows people you follow plus posts in your teams. |
| **Profiles** | `/u/username`: follower counts, rivalry record, and Posts, Reposts, Likes and Teams tabs. |
| **Feed** | Post real-life wins (pick, odds, stake, payout, slip screenshot), give 🔥 and comment. In-app wins can be shared with one click and get an "In-app win" badge. |

## Code map

- `lib/odds.ts`: Odds API sync, sample-data generator, grading and settlement
- `lib/odds-math.ts`: odds conversion, house-edge removal, head-to-head stake math
- `lib/leagues.ts`: weekly wallets, standings, past winners
- `lib/week.ts`: week boundaries (US Eastern)
- `app/actions.ts`: every write (auth, posts, bets, challenges)
- `components/OddsBoard.tsx`: betting board and bet slip
- `lib/db.ts`: Postgres access and the schema (tables are created automatically on startup)
- `data/`: local dev database and uploads (gitignored)

The database is Postgres everywhere. With no `DATABASE_URL`, local dev uses PGlite, an embedded
Postgres saved in `data/pglite`, so there's nothing to install. With `DATABASE_URL` set, it uses
that server (Supabase).

## Deploying (Vercel + Supabase)

1. **Supabase:** create a project. Then collect:
   - **DATABASE_URL:** Connect → "Transaction pooler" connection string (port 6543), with your database password in it.
   - **SUPABASE_URL** and **SUPABASE_SERVICE_ROLE_KEY:** Project Settings → API. The service role key is a secret.
2. **Vercel:** import the GitHub repo and add these environment variables before deploying:
   `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` (any long random
   string), and optionally `ODDS_API_KEY` and `ODDS_SPORTS`.
3. Deploy. Tables and the `slips` storage bucket are created automatically on first use.

Row Level Security is turned on for every table, so Supabase's public REST API can't read
anything. The app connects as the database owner, which isn't affected.

Odds refresh and bets settle whenever someone loads a page. `vercel.json` also schedules
`/api/cron/sync` once a day, which is the most often Vercel's free plan allows. For more
frequent settling, have Supabase Cron call that URL every 10 minutes with the header
`Authorization: Bearer <CRON_SECRET>`.

## Before a public launch

- Keep tokens strictly free with no purchase, cash-out or prizes of value. Real-value prizes can
  bring sweepstakes and gambling laws into play, so get legal advice before adding any.
- Check The Odds API's terms for your use, and don't use DraftKings logos or branding.
- Add rate limiting, password reset, content reporting/moderation for the feed, and an 18+/21+ age gate.
