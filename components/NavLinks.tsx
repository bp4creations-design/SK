"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = (username: string) => [
  { href: "/", label: "Feed", icon: "🏠", match: (p: string) => p === "/" },
  { href: "/teams", label: "Teams", icon: "👥", match: (p: string) => p.startsWith("/teams") },
  { href: "/rivalry", label: "Team Rivalry", short: "Rivalry", icon: "⚔️", match: (p: string) => p.startsWith("/rivalry") || p.startsWith("/join") },
  { href: `/u/${username}`, label: "Profile", icon: "👤", match: (p: string) => p === `/u/${username}` },
];

/** Top-bar links (tablet and up). */
export function TopNav({ username }: { username: string }) {
  const path = usePathname();
  return (
    <div className="hidden items-center gap-5 sm:flex">
      {LINKS(username).map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={l.match(path) ? "page" : undefined}
          className={`whitespace-nowrap text-sm ${l.match(path) ? "font-semibold text-foreground" : "text-muted hover:text-foreground"}`}
        >
          {l.label}
        </Link>
      ))}
    </div>
  );
}

/** Bottom tab bar (phones). */
export function BottomNav({ username }: { username: string }) {
  const path = usePathname();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
    >
      {LINKS(username).map((l) => {
        const active = l.match(path);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${active ? "font-semibold text-gold" : "text-muted"}`}
          >
            <span className={`text-lg leading-none ${active ? "" : "grayscale"}`} aria-hidden>{l.icon}</span>
            {l.short ?? l.label}
          </Link>
        );
      })}
    </nav>
  );
}
