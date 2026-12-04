/**
 * Decorative illustration of the verification idea: a document is turned into a grid of blocks,
 * a scan passes over it, and a seal appears. It shows no text, hashes, or numbers, so it cannot be
 * read as real registry data.
 */
const CELLS = Array.from({ length: 24 }, (_, i) => i);

export function HeroVisual() {
  return (
    <div aria-hidden="true" className="relative mx-auto aspect-[4/3] w-full max-w-md select-none">
      <div className="absolute inset-0 rounded-[2rem] bg-gradient-to-br from-sky-200/50 via-white to-violet-200/50 blur-2xl" />

      <div className="animate-float absolute inset-x-6 top-6 bottom-10 rounded-3xl border border-white/80 bg-white/90 p-6 shadow-[0_30px_60px_-30px_rgb(11_29_58/0.35)] backdrop-blur">
        <div className="flex items-center justify-between">
          <div className="h-2.5 w-24 rounded-full bg-navy-100" />
          <div className="h-6 w-6 rounded-full bg-gradient-to-br from-navy-700 to-violet-500" />
        </div>
        <div className="mt-5 space-y-2.5">
          <div className="h-2 w-5/6 rounded-full bg-slate-200" />
          <div className="h-2 w-2/3 rounded-full bg-slate-200" />
          <div className="h-2 w-3/4 rounded-full bg-slate-200" />
        </div>

        <div className="mt-6 grid grid-cols-6 gap-1.5">
          {CELLS.map((i) => (
            <span
              key={i}
              className="aspect-square rounded-[4px]"
              style={{
                background:
                  i % 5 === 0 ? "#2563eb" : i % 3 === 0 ? "#7c5cf6" : i % 4 === 1 ? "#93c5fd" : "#dbe7f7",
                opacity: i % 7 === 0 ? 0.55 : 1,
              }}
            />
          ))}
        </div>

        <div className="pointer-events-none absolute inset-x-6 top-6 bottom-10 overflow-hidden rounded-3xl">
          <div className="animate-scan absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-transparent via-sky-400/25 to-transparent" />
        </div>
      </div>

      <div className="absolute -bottom-1 right-2 flex items-center gap-3 rounded-2xl border border-white/80 bg-white px-4 py-3 shadow-[0_18px_40px_-18px_rgb(11_29_58/0.4)]">
        <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-navy-700 to-violet-500 text-white">
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 2.5 16 5v4.5c0 3.6-2.5 6.4-6 8-3.5-1.6-6-4.4-6-8V5l6-2.5Z" />
          </svg>
        </span>
        <div className="leading-tight">
          <div className="text-xs font-semibold text-navy-900">Fingerprint, not file</div>
          <div className="text-[0.7rem] text-slate-500">Only the fingerprint is checked, never the file</div>
        </div>
      </div>
    </div>
  );
}
