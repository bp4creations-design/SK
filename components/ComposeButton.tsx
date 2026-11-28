"use client";

import { useRef, useState } from "react";

/**
 * Floating "+" in the bottom-right corner (above the phone tab bar) that opens
 * the new-post form in a popup. Escape, the ✕, or a click outside closes it.
 */
export function ComposeButton({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Bumped on every open so the form starts fresh (no leftover "Posted!" or error).
  const [opens, setOpens] = useState(0);

  function open() {
    setOpens((n) => n + 1);
    ref.current?.showModal();
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="New post"
        title="New post"
        className="fixed bottom-20 right-4 z-30 grid size-14 place-items-center rounded-full bg-brand text-3xl font-light leading-none text-white shadow-lg shadow-black/40 transition hover:scale-105 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:bottom-8 sm:right-8"
      >
        <span aria-hidden className="-mt-0.5">+</span>
      </button>
      <dialog
        ref={ref}
        aria-labelledby="compose-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="m-auto w-[min(36rem,calc(100vw-2rem))] rounded-2xl border border-line bg-card p-0 text-foreground shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm"
      >
        <div className="grid gap-3 p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <h2 id="compose-title" className="font-bold">Post a win 🏆</h2>
            <button
              type="button"
              onClick={() => ref.current?.close()}
              aria-label="Close"
              className="grid size-8 place-items-center rounded-full text-muted hover:bg-card-2 hover:text-foreground"
            >
              ✕
            </button>
          </div>
          <div key={opens}>{opens > 0 && children}</div>
        </div>
      </dialog>
    </>
  );
}
