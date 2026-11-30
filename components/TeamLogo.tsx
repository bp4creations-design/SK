/** A team's logo next to its name; nothing when we don't have one. Decorative, so no alt text. */
export function TeamLogo({ src, className = "size-5" }: { src: string | null | undefined; className?: string }) {
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" loading="lazy" decoding="async" className={`inline-block shrink-0 object-contain ${className}`} />;
}
