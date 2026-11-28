"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/** Notification bell with an unread badge. Re-checks every minute while the tab is visible. */
export function Bell({ initialCount }: { initialCount: number }) {
  const path = usePathname();
  const onPage = path === "/notifications";
  const [count, setCount] = useState(initialCount);
  // A fresh server render (navigation) brings a fresh count; adopt it.
  const [seen, setSeen] = useState(initialCount);
  if (seen !== initialCount) {
    setSeen(initialCount);
    setCount(initialCount);
  }

  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/notifications/count", { cache: "no-store" });
        if (res.ok) setCount((await res.json()).count);
      } catch {}
    };
    const t = setInterval(check, 60_000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  const shown = onPage ? 0 : count;
  return (
    <Link
      href="/notifications"
      aria-label={shown ? `Notifications, ${shown} unread` : "Notifications"}
      aria-current={onPage ? "page" : undefined}
      className={`relative grid size-9 place-items-center rounded-full transition hover:bg-card-2 ${onPage ? "bg-card-2" : ""}`}
    >
      <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
      {shown > 0 && (
        <span className="absolute -right-0.5 -top-0.5 grid min-w-5 place-items-center rounded-full bg-loss px-1 text-[11px] font-bold leading-5 text-white tabular">
          {shown > 99 ? "99+" : shown}
        </span>
      )}
    </Link>
  );
}
