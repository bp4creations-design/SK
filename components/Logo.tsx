/**
 * NXTPIXS brand: the ticket-and-rising-arrow mark plus the NXT / PIXS wordmark.
 * Vector so it stays sharp at any size. `id` keeps each copy's gradients separate on a page.
 */
export function LogoMark({ size = 32, id = "m" }: { size?: number; id?: string }) {
  const g = `nxp-${id}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0">
      <defs>
        <linearGradient id={`${g}-ticket`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#2563eb" />
          <stop offset="1" stopColor="#3b82f6" />
        </linearGradient>
        <linearGradient id={`${g}-edge`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#22d3ee" />
          <stop offset="1" stopColor="#34d399" />
        </linearGradient>
      </defs>
      <g transform="rotate(-45 32 32)">
        {/* Back edge, offset up-right like the print misregistration in the logo */}
        <path
          transform="translate(1.6 -2.2)"
          d="M10 22h44v7a3 3 0 0 0 0 6v7H10v-7a3 3 0 0 0 0-6z"
          fill="none"
          stroke={`url(#${g}-edge)`}
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
        {/* Ticket body with notches and perforations */}
        <path d="M10 22h44v7a3 3 0 0 0 0 6v7H10v-7a3 3 0 0 0 0-6z" fill={`url(#${g}-ticket)`} />
        <path d="M19 24v16M45 24v16" stroke="#0b1120" strokeWidth="1.6" strokeDasharray="2.4 2.2" opacity=".55" />
      </g>
      {/* Rising arrow, cut out of the ticket with a dark outline */}
      <g strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path d="M7 57 25 39l7 6 16-18" stroke="#0b1120" strokeWidth="9" />
        <path d="M7 57 25 39l7 6 16-18" stroke="#fff" strokeWidth="4.2" />
      </g>
      <path d="M59 8 55.5 25.5 41.5 15.5Z" fill="#fff" stroke="#0b1120" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

/** NXT in white, PIXS in the blue-to-cyan gradient, heavy italic. */
export function Wordmark({ className = "text-lg" }: { className?: string }) {
  return (
    <span className={`font-black italic leading-none tracking-tight ${className}`}>
      <span className="text-white">NXT</span>
      <span className="text-brand-gradient pr-[0.08em]">PIXS</span>
    </span>
  );
}

/** Mark + wordmark, with the "SPORTS & FANTASY" line for big placements. */
export function LogoLockup({ size = "md", id = "lockup" }: { size?: "sm" | "md" | "lg"; id?: string }) {
  if (size === "sm") {
    return (
      <span className="inline-flex items-center gap-1.5">
        <LogoMark size={26} id={id} />
        <Wordmark className="text-xl" />
      </span>
    );
  }
  const big = size === "lg";
  return (
    <div className="inline-flex items-center gap-3">
      <LogoMark size={big ? 76 : 56} id={id} />
      <div className="grid gap-1.5">
        <Wordmark className={big ? "text-5xl sm:text-6xl" : "text-4xl"} />
        <span className={`pl-1 font-semibold uppercase tracking-[0.35em] text-muted ${big ? "text-xs sm:text-sm" : "text-[10px]"}`}>
          Sports &amp; Fantasy
        </span>
      </div>
    </div>
  );
}
