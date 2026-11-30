import "server-only";
import { getMeta, setMeta } from "./db";
import { ESPN_PATH, normTeam } from "./odds";

/**
 * Team logos from ESPN's public team lists (free, no key). Each sport's list is fetched at
 * most once a week and kept in the database, so pages never wait on ESPN. Logos are served
 * small through ESPN's image resizer. If ESPN can't be reached, names simply show without logos.
 */

const TTL = 7 * 86400_000;
type Cached = { at: number; logos: Record<string, string> };
export type LogoMap = Record<string, Record<string, string>>; // sport_key -> team name (normalized) -> url

type EspnTeams = {
  sports?: { leagues?: { teams?: { team: { displayName: string; logos?: { href: string; rel?: string[] }[] } }[] }[] }[];
};

/** ESPN logo at a small size; the dark-background version suits the app. */
function small(href: string) {
  try {
    const path = new URL(href).pathname; // /i/teamlogos/nfl/500/ari.png
    return `https://a.espncdn.com/combiner/i?img=${encodeURIComponent(path)}&h=64&w=64`;
  } catch {
    return href;
  }
}

async function fetchLogos(sport_key: string): Promise<Record<string, string>> {
  const res = await fetch(
    `https://site.api.espn.com/apis/site/v2/sports/${ESPN_PATH[sport_key]}/teams?limit=1000`,
    { cache: "no-store", signal: AbortSignal.timeout(8000) },
  );
  if (!res.ok) throw new Error(`ESPN teams ${res.status}`);
  const data = (await res.json()) as EspnTeams;
  const out: Record<string, string> = {};
  for (const { team } of data.sports?.[0]?.leagues?.[0]?.teams ?? []) {
    const logo = team.logos?.find((l) => l.rel?.includes("dark")) ?? team.logos?.[0];
    if (logo?.href) out[normTeam(team.displayName)] = small(logo.href);
  }
  return out;
}

async function logosFor(sport_key: string): Promise<Record<string, string>> {
  if (!ESPN_PATH[sport_key]) return {};
  const key = `team_logos:${sport_key}`;
  let cached: Cached | null = null;
  try {
    const raw = await getMeta(key);
    cached = raw ? (JSON.parse(raw) as Cached) : null;
  } catch {}
  if (cached && Date.now() - cached.at < TTL) return cached.logos;
  try {
    const logos = await fetchLogos(sport_key);
    if (Object.keys(logos).length) await setMeta(key, JSON.stringify({ at: Date.now(), logos }));
    return logos;
  } catch (e) {
    console.warn(`[logos] ${sport_key}:`, (e as Error).message);
    return cached?.logos ?? {};
  }
}

/** Logos for every sport in the list. */
export async function teamLogos(sportKeys: Iterable<string>): Promise<LogoMap> {
  const keys = [...new Set(sportKeys)];
  const maps = await Promise.all(keys.map(logosFor));
  return Object.fromEntries(keys.map((k, i) => [k, maps[i]]));
}

export function logoFor(map: LogoMap, sport_key: string, team: string): string | null {
  return map[sport_key]?.[normTeam(team)] ?? null;
}
