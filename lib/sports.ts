// Sports people can pick as favorites on their profile. Safe to import from client code.

export const FAVORITE_SPORTS = [
  { key: "nfl", label: "NFL", icon: "🏈" },
  { key: "ncaaf", label: "College FB", icon: "🏈" },
  { key: "nba", label: "NBA", icon: "🏀" },
  { key: "ncaab", label: "College BB", icon: "🏀" },
  { key: "mlb", label: "MLB", icon: "⚾" },
  { key: "nhl", label: "NHL", icon: "🏒" },
  { key: "soccer", label: "Soccer", icon: "⚽" },
  { key: "mma", label: "UFC / MMA", icon: "🥊" },
  { key: "boxing", label: "Boxing", icon: "🥊" },
  { key: "tennis", label: "Tennis", icon: "🎾" },
  { key: "golf", label: "Golf", icon: "⛳" },
  { key: "f1", label: "F1 / Racing", icon: "🏎️" },
  { key: "wnba", label: "WNBA", icon: "🏀" },
  { key: "esports", label: "Esports", icon: "🎮" },
] as const;

export const MAX_FAVORITE_SPORTS = 3;
export const BIO_MAX = 160;
export const FAV_TEAM_MAX = 40;

const BY_KEY = new Map<string, (typeof FAVORITE_SPORTS)[number]>(FAVORITE_SPORTS.map((s) => [s.key, s]));

/** Parses the stored comma list into known sports, in the order the user picked them. */
export function parseFavSports(value: string | null | undefined) {
  if (!value) return [];
  return value
    .split(",")
    .map((k) => BY_KEY.get(k.trim()))
    .filter((s): s is (typeof FAVORITE_SPORTS)[number] => !!s)
    .slice(0, MAX_FAVORITE_SPORTS);
}
