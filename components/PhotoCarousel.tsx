"use client";

import { useRef, useState } from "react";

/**
 * A post's photos. One photo shows as-is; several become an Instagram-style strip you swipe
 * side to side, with a "2/4" counter, dots, and arrow buttons on bigger screens.
 */
export function PhotoCarousel({ images, alt = "Post photo" }: { images: string[]; alt?: string }) {
  const strip = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);

  if (images.length === 0) return null;
  if (images.length === 1) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={images[0]} alt={alt} loading="lazy" className="mt-3 max-h-[520px] w-full bg-black object-contain" />
    );
  }

  const go = (i: number) => {
    const el = strip.current;
    if (!el) return;
    const to = Math.max(0, Math.min(images.length - 1, i));
    el.scrollTo({ left: to * el.clientWidth, behavior: "smooth" });
  };

  return (
    <div className="group relative mt-3" role="region" aria-roledescription="carousel" aria-label={`${images.length} photos`}>
      <div
        ref={strip}
        onScroll={(e) => {
          const el = e.currentTarget;
          setIndex(Math.round(el.scrollLeft / el.clientWidth));
        }}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain bg-black [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {images.map((src, i) => (
          <div
            key={src + i}
            className="aspect-[4/5] max-h-[560px] w-full shrink-0 snap-center snap-always"
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${images.length}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={`${alt} ${i + 1}`} loading={i === 0 ? "eager" : "lazy"} className="size-full object-contain" />
          </div>
        ))}
      </div>

      <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-black/65 px-2 py-0.5 text-xs font-semibold text-white tabular">
        {index + 1}/{images.length}
      </span>

      {/* Arrows: shown on hover with a mouse; on phones you swipe. */}
      {index > 0 && (
        <button
          type="button"
          onClick={() => go(index - 1)}
          aria-label="Previous photo"
          className="absolute left-2 top-1/2 hidden size-8 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-lg text-black shadow opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 sm:grid"
        >
          ‹
        </button>
      )}
      {index < images.length - 1 && (
        <button
          type="button"
          onClick={() => go(index + 1)}
          aria-label="Next photo"
          className="absolute right-2 top-1/2 hidden size-8 -translate-y-1/2 place-items-center rounded-full bg-white/85 text-lg text-black shadow opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100 sm:grid"
        >
          ›
        </button>
      )}

      <div className="flex justify-center gap-1.5 py-2" aria-hidden>
        {images.map((_, i) => (
          <span key={i} className={`size-1.5 rounded-full transition ${i === index ? "bg-brand" : "bg-muted/40"}`} />
        ))}
      </div>
    </div>
  );
}
