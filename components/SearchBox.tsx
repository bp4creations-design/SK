"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

/** Search field that updates results as you type (the URL keeps ?q= so Back and sharing work). */
export function SearchBox({ initial }: { initial: string }) {
  const [q, setQ] = useState(initial);
  const router = useRouter();
  const path = usePathname();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      const v = q.trim();
      router.replace(v ? `${path}?q=${encodeURIComponent(v)}` : path, { scroll: false });
    }, 250);
    return () => clearTimeout(t);
  }, [q, path, router]);

  return (
    <form
      role="search"
      action={path}
      onSubmit={(e) => {
        e.preventDefault();
        const v = q.trim();
        router.replace(v ? `${path}?q=${encodeURIComponent(v)}` : path, { scroll: false });
      }}
      className="relative"
    >
      <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted">
        <SearchIcon />
      </span>
      <input
        name="q"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search people and teams"
        aria-label="Search people and teams"
        autoFocus
        autoComplete="off"
        enterKeyHint="search"
        maxLength={50}
        className="w-full rounded-full! py-2.5! pl-10! pr-4!"
      />
    </form>
  );
}

export function SearchIcon({ className = "size-[18px]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className={className} aria-hidden>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}
