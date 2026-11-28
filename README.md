# BetBuddies

A social app for sports bettors: post your winning slips to a feed, and run free-to-play
token leagues with friends using live DraftKings lines. No real money. Tokens have no cash value.

## Run it

```powershell
npm install
npm run dev
```

Open http://localhost:3000, sign up, create a group and share the invite link.

With no API key it runs on **sample games and odds**, and each pending bet gets a
**⏩ Sim final** button so you can watch bets settle right away.

## Live DraftKings odds

DraftKings has no public API, so live lines come from [The Odds API](https://the-odds-api.com),
filtered to the `draftkings` bookmaker.

1. Get a free key (500 requests/month).
2. Copy `.env.example` to `.env.local` and set `ODDS_API_KEY`.
3. Restart `npm run dev`.

Quota use: each sport costs 3 requests per odds refresh, and odds refresh at most every
10 minutes, only when someone loads a page. Scores are pulled only for started games that
have bets riding on them. Limit the sports with `ODDS_SPORTS` if you're on the free tier.

## How the game works

| | |
|---|---|
| **Weekly bankroll** | Each group sets a token amount (default 1,000). Every member starts each week (Mon 12 AM ET to Sun night) with exactly that. |
| **Bet vs. the book** | Moneyline, spread and total at the DraftKings price. A win pays standard American-odds payouts in tokens. Lines lock at kickoff. |
| **Head-to-head** | Challenge one friend, or leave it open to anyone in the group. The house edge is removed: the two DK prices are normalized to fair win probabilities, and the opponent's stake is set so neither side has an edge (`yourStake × (1−p) / p`). On a −110/−110 spread that's an even-money bet. Winner takes the pot; a push refunds both. Unaccepted challenges are refunded at kickoff. |
| **Weekly crown** | Whoever holds the most tokens when the week ends wins it. Crowns are tallied all season on the group page. |
| **Feed** | Post real-life wins (pick, odds, stake, payout, slip screenshot), give 🔥 and comment. In-app wins can be shared with one click and get an "In-app win" badge. |

## Code map

- `lib/odds.ts`: Odds API sync, sample-data generator, grading and settlement
- `lib/odds-math.ts`: odds conversion, house-edge removal, head-to-head stake math
- `lib/leagues.ts`: weekly wallets, standings, past winners
- `lib/week.ts`: week boundaries (US Eastern)
- `app/actions.ts`: every write (auth, posts, bets, challenges)
- `components/OddsBoard.tsx`: betting board and bet slip
- `data/`: SQLite database and uploaded screenshots (gitignored)

Storage is SQLite via Node's built-in `node:sqlite` (Node 22.13+), so there are no native modules to install.

## Deploying

SQLite and the uploads folder need a persistent disk. Hosts like Railway, Fly.io or Render
with a volume work as-is. Serverless hosts (e.g. Vercel) need Postgres and object storage instead.

## Before a public launch

- Keep tokens strictly free with no purchase, cash-out or prizes of value. Real-value prizes can
  bring sweepstakes and gambling laws into play, so get legal advice before adding any.
- Check The Odds API's terms for your use, and don't use DraftKings logos or branding.
- Add rate limiting, password reset, content reporting/moderation for the feed, and an 18+/21+ age gate.
