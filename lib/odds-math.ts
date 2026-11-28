// Pure helpers, safe to import from client components.

export type MarketKey = "h2h" | "spreads" | "totals";
export type Outcome = { name: string; price: number; point?: number };
export type Markets = Partial<Record<MarketKey, Outcome[]>>;

export const MARKET_LABEL: Record<MarketKey, string> = {
  h2h: "Moneyline",
  spreads: "Spread",
  totals: "Total",
};

export function americanToDecimal(price: number) {
  return price > 0 ? 1 + price / 100 : 1 + 100 / Math.abs(price);
}

export function formatPrice(price: number) {
  return price > 0 ? `+${price}` : `${price}`;
}

export function formatPoint(market: MarketKey, point?: number | null) {
  if (point == null) return "";
  if (market === "totals") return `${point}`;
  return point > 0 ? `+${point}` : `${point}`;
}

/** Book payout (stake included) for a stake at American odds. */
export function bookPayout(stake: number, price: number) {
  return Math.round(stake * americanToDecimal(price));
}

/** Win probability for each side of a two-way market with the bookmaker's margin removed. */
export function noVigProbs(outcomes: Outcome[]) {
  const implied = outcomes.map((o) => 1 / americanToDecimal(o.price));
  const sum = implied.reduce((a, b) => a + b, 0);
  return implied.map((q) => q / sum);
}

/**
 * A fair win probability as American odds with no house edge.
 * Returns null for a coin flip, shown as "EVEN".
 */
export function fairAmerican(p: number): number | null {
  if (Math.abs(p - 0.5) < 0.005) return null;
  const raw = p > 0.5 ? (-100 * p) / (1 - p) : (100 * (1 - p)) / p;
  return Math.round(raw);
}

export function formatFair(p: number) {
  const a = fairAmerican(p);
  return a === null ? "EVEN" : formatPrice(a);
}

/**
 * Head-to-head: the challenger risks `stake` on a side with fair probability p.
 * The opponent risks enough that neither side has an edge: stake * (1 - p) / p.
 */
export function opponentStake(stake: number, fairProb: number) {
  return Math.max(1, Math.round((stake * (1 - fairProb)) / fairProb));
}

export function describePick(
  market: MarketKey,
  selection: string,
  point: number | null | undefined,
) {
  if (market === "h2h") return `${selection} ML`;
  if (market === "totals") return `${selection} ${point}`;
  return `${selection} ${formatPoint(market, point)}`;
}

/** Fee taken off every cash out so an unchanged line isn't a free way out of a bet. */
export const CASH_OUT_FEE = 0.05;

/**
 * Pre-game cash out for a bet against the book: what the bet is worth at today's price,
 * stake × (odds you got ÷ odds now), minus the fee. Spreads and totals need the exact
 * same line (e.g. still −3.5) to still be on the board. Null when there's no offer.
 */
export function cashOutOffer(
  bet: { market: MarketKey; selection: string; point: number | null; price: number; stake: number },
  markets: Markets,
): number | null {
  const now = markets[bet.market]?.find(
    (o) => o.name === bet.selection && (bet.market === "h2h" || o.point === bet.point),
  );
  if (!now) return null;
  const value = (bet.stake * americanToDecimal(bet.price)) / americanToDecimal(now.price) * (1 - CASH_OUT_FEE);
  // Never more than the bet would pay if it won, never zero.
  return Math.max(1, Math.min(Math.floor(value), bookPayout(bet.stake, bet.price) - 1));
}

/** Describes the side the opponent gets in a head-to-head. */
export function otherPick(
  market: MarketKey,
  selection: string,
  point: number | null,
  home: string,
  away: string,
) {
  if (market === "totals") return describePick(market, selection === "Over" ? "Under" : "Over", point);
  const team = selection === home ? away : home;
  return describePick(market, team, point == null ? null : -point);
}

/** The other side of a two-way market. */
export function oppositeSide(
  outcomes: Outcome[],
  selection: string,
): Outcome | undefined {
  return outcomes.find((o) => o.name !== selection);
}
