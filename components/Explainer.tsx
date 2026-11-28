/** "What is this?" card for people who haven't joined anything here yet. */
export function Explainer({
  title,
  intro,
  points,
  next,
}: {
  title: string;
  intro: string;
  points: { icon: string; title: string; text: string }[];
  /** What to do now, e.g. "Join one below or start your own." */
  next: React.ReactNode;
}) {
  return (
    <section className="card relative overflow-hidden p-5 sm:p-6">
      <div aria-hidden className="absolute inset-x-0 top-0 h-1 bg-brand-gradient" />
      <h2 className="text-xl font-black tracking-tight">{title}</h2>
      <p className="mt-1 text-muted">{intro}</p>
      {/* Two across when there's room; one column while the page's sidebar squeezes it (md). */}
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
        {points.map((p) => (
          <li key={p.title} className="flex gap-3 rounded-xl border border-line bg-card-2/60 p-3">
            <span className="text-2xl leading-none" aria-hidden>{p.icon}</span>
            <div className="min-w-0">
              <div className="font-semibold">{p.title}</div>
              <div className="text-sm text-muted">{p.text}</div>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm font-semibold text-brand">{next}</p>
    </section>
  );
}
