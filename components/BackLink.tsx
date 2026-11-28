"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

/** "← Back" to wherever you came from (keeping your feed scroll), or the feed if you landed here directly. */
export function BackLink() {
  const router = useRouter();
  return (
    <Link
      href="/"
      onClick={(e) => {
        if (window.history.length > 1) {
          e.preventDefault();
          router.back();
        }
      }}
      className="w-fit text-sm text-muted hover:text-foreground"
    >
      ← Back
    </Link>
  );
}
