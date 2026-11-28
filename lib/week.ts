// Weeks run Monday 12:00 AM through Sunday night, US Eastern time, so Sunday
// and Monday Night games land in the week you'd expect. Key = the Monday's date.

const TZ = "America/New_York";
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function easternParts(t: number) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date(t));
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return {
    y: Number(get("year")),
    m: Number(get("month")),
    d: Number(get("day")),
    weekday: get("weekday"),
    hour: Number(get("hour")),
  };
}

export function weekKey(t: number = Date.now()) {
  const { y, m, d, weekday } = easternParts(t);
  const monday = Date.UTC(y, m - 1, d - DAYS.indexOf(weekday));
  return new Date(monday).toISOString().slice(0, 10);
}

export function weekLabel(key: string) {
  const d = new Date(key + "T00:00:00Z");
  return "Week of " + d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** Server components render once per request, so reading the clock once there is fine. */
export function requestNow() {
  return Date.now();
}

/** The instant the week ends: the next Monday at 12:00 AM Eastern. */
export function weekEnds(key: string) {
  const nextMondayUtc = Date.parse(key + "T00:00:00Z") + 7 * 86400_000;
  // Midnight Eastern is 04:00 UTC in daylight time and 05:00 UTC in standard time.
  for (const h of [4, 5]) {
    const t = nextMondayUtc + h * 3600_000;
    if (easternParts(t).hour === 0) return t;
  }
  return nextMondayUtc + 5 * 3600_000;
}
