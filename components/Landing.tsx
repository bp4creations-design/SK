import Link from "next/link";
import { LogoLockup } from "./Logo";

/**
 * Signed-out front page: logo hero with the login/signup card (`children`), then a
 * showcase of what you can do. On phones the card comes right after the headline, so
 * returning users don't have to scroll to log in.
 */
export function Landing({ children, cta }: { children: React.ReactNode; cta: { href: string; label: string } }) {
  return (
    <div className="relative">
      {/* Soft brand glow behind the hero */}
      <div aria-hidden className="landing-glow pointer-events-none absolute inset-x-0 -top-6 -z-10 h-[560px]" />

      <section className="grid items-center gap-8 pt-2 md:grid-cols-[1.15fr_0.85fr] md:gap-12 md:pt-10">
        <div className="grid gap-5">
          <LogoLockup size="lg" id="hero" />
          <h1 className="text-3xl font-black leading-[1.05] tracking-tight sm:text-5xl">
            Post the picks that hit.
            <br />
            <span className="text-brand-gradient">Beat your friends for the crown.</span>
          </h1>
          <p className="max-w-xl text-muted sm:text-lg">
            Show off the slips that cashed, then prove it against your crew in free-to-play rivalries on live lines.
            Same tokens for everyone. Most at the buzzer wins. No real money, just bragging rights.
          </p>
          <ul className="hidden flex-wrap gap-2 text-sm sm:flex">
            {["🔥 Wins feed", "⚔️ Team Rivalries", "🥊 Head-to-head", "👑 Weekly crowns", "🏆 Season champs"].map((t) => (
              <li key={t} className="rounded-full border border-line bg-card/70 px-3 py-1 text-foreground/90">{t}</li>
            ))}
          </ul>
        </div>
        <div className="relative">
          <div aria-hidden className="absolute -inset-px -z-10 rounded-2xl bg-brand-gradient opacity-40 blur-md" />
          {children}
        </div>
      </section>

      <section className="mt-16 grid gap-4 md:mt-24 md:grid-cols-3">
        <Feature
          step="01"
          title="Flex the slip"
          text="Post your winners with the screenshot. Friends hit it with 🔥, repost it, and talk trash in the comments."
        >
          <MockPost />
        </Feature>
        <Feature
          step="02"
          title="Run the rivalry"
          text="Start a league with your crew. Everyone gets the same tokens each week to bet real lines. Top stack takes the crown."
        >
          <MockBoard />
        </Feature>
        <Feature
          step="03"
          title="Call them out"
          text="Challenge a friend head-to-head on any game. No house edge: fair odds, winner takes the whole pot."
        >
          <MockH2H />
        </Feature>
      </section>

      <section className="mt-12 grid gap-1 rounded-2xl border border-line bg-card/60 p-6 text-center md:mt-16">
        <p className="text-xl font-black tracking-tight sm:text-2xl">
          Think you know ball? <span className="text-brand-gradient">Prove it.</span>
        </p>
        <p className="text-sm text-muted">Free to play. Seasons run as long as your league wants. Bragging rights last forever.</p>
        <Link href={cta.href} className="btn bg-brand-gradient mx-auto mt-3 px-6 py-2.5">{cta.label}</Link>
      </section>
    </div>
  );
}

function Feature({ step, title, text, children }: { step: string; title: string; text: string; children: React.ReactNode }) {
  return (
    <article className="card grid content-start gap-4 p-5 transition hover:-translate-y-0.5 hover:border-brand/60">
      <div className="pointer-events-none select-none" aria-hidden>{children}</div>
      <div>
        <div className="text-xs font-bold tracking-[0.25em] text-brand">{step}</div>
        <h2 className="mt-1 text-lg font-bold">{title}</h2>
        <p className="mt-1 text-sm text-muted">{text}</p>
      </div>
    </article>
  );
}

/** Illustrations only: made-up people and picks. */
function MockPost() {
  return (
    <div className="rounded-xl border border-line bg-background/60 p-3 text-sm">
      <div className="flex items-center gap-2">
        <div className="grid size-7 place-items-center rounded-full bg-[#2563eb] text-xs font-bold">J</div>
        <div className="leading-tight">
          <div className="font-semibold">Jay</div>
          <div className="text-xs text-muted">@jaybuckets · 2h</div>
        </div>
      </div>
      <p className="mt-2">Told y’all. Parlay cashed 💰</p>
      <div className="mt-2 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-win/30 bg-win/30 text-xs">
        <Cell label="Odds" value="+265" />
        <Cell label="Risked" value="$40" />
        <Cell label="Paid" value="$146" win />
      </div>
      <div className="mt-2 flex gap-4 text-xs text-muted">
        <span className="text-gold">🔥 24</span>
        <span>↻ 5</span>
        <span>💬 8</span>
      </div>
    </div>
  );
}

function Cell({ label, value, win }: { label: string; value: string; win?: boolean }) {
  return (
    <div className="bg-card-2 px-2 py-1.5">
      <div className="text-[10px] uppercase tracking-wide text-muted">{label}</div>
      <div className={`tabular font-semibold ${win ? "text-win" : ""}`}>{value}</div>
    </div>
  );
}

function MockBoard() {
  const rows: [string, string, number, number, boolean?][] = [
    ["👑", "Mia", 1840, 840],
    ["2", "Dre", 1310, 310],
    ["3", "You", 1120, 120, true],
    ["4", "Sam", 640, -360],
  ];
  return (
    <div className="rounded-xl border border-line bg-background/60 text-sm">
      <div className="flex justify-between border-b border-line px-3 py-2 text-xs text-muted">
        <span className="font-semibold text-foreground">Week 3 of 10</span>
        <span>ends Sun night</span>
      </div>
      <ul className="tabular">
        {rows.map(([rank, name, tokens, diff, me]) => (
          <li key={name} className={`flex items-center gap-2 px-3 py-1.5 ${me ? "bg-brand/15" : ""}`}>
            <span className="w-5 text-muted">{rank}</span>
            <span className="flex-1 font-semibold">{name}</span>
            <span>{tokens.toLocaleString()}</span>
            <span className={`w-12 text-right text-xs ${diff > 0 ? "text-win" : "text-loss"}`}>
              {diff > 0 ? "+" : "−"}{Math.abs(diff)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function MockH2H() {
  return (
    <div className="rounded-xl border border-line bg-background/60 p-3 text-sm">
      <div className="text-xs text-muted">Bills @ Chiefs · Sun 4:25 PM</div>
      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <div className="rounded-lg bg-card-2 px-2 py-1.5">
          <div className="font-semibold">You</div>
          <div className="text-xs">Chiefs ML</div>
          <div className="tabular text-[11px] text-muted">risks 220</div>
        </div>
        <div className="text-center text-[11px] text-muted">
          vs
          <br />
          <span className="tabular font-semibold text-gold">380</span>
        </div>
        <div className="rounded-lg bg-card-2 px-2 py-1.5">
          <div className="font-semibold">Dre</div>
          <div className="text-xs">Bills ML</div>
          <div className="tabular text-[11px] text-muted">risks 160</div>
        </div>
      </div>
      <div className="mt-2 text-xs text-win">No house edge · winner takes 380 🪙</div>
    </div>
  );
}
