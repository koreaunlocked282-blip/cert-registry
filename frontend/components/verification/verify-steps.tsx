import { VERIFY_STEPS, stepIndex, type VerifyStepId } from "@/lib/verify-steps";

/**
 * Four-step progress for the verification flow. Completed steps are marked, the current step is
 * announced to assistive technology, and upcoming steps are muted.
 */
export function VerifySteps({ current }: { current: VerifyStepId }) {
  const currentIdx = stepIndex(current);
  return (
    <nav aria-label="Verification progress">
      <ol className="grid gap-3 sm:grid-cols-4">
        {VERIFY_STEPS.map((step, i) => {
          const done = i < currentIdx;
          const active = i === currentIdx;
          return (
            <li
              key={step.id}
              aria-current={active ? "step" : undefined}
              className={`relative overflow-hidden rounded-2xl border p-4 text-sm transition-all duration-300 ${
                active
                  ? "border-sky-300 bg-white shadow-[0_18px_36px_-22px_rgb(11_29_58/0.45)] ring-1 ring-sky-200"
                  : done
                    ? "border-emerald-200 bg-emerald-50/60"
                    : "border-slate-200 bg-white/60 text-slate-500"
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-navy-700 via-sky-500 to-violet-500"
                />
              )}
              <div className="flex items-center gap-2.5 font-semibold text-navy-900">
                <span
                  aria-hidden="true"
                  className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                    done
                      ? "bg-emerald-600 text-white"
                      : active
                        ? "bg-gradient-to-br from-navy-700 to-violet-500 text-white"
                        : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {done ? "✓" : i + 1}
                </span>
                <span>{step.label}</span>
              </div>
              <p className="mt-2 pl-9 text-xs leading-relaxed text-slate-600">{step.detail}</p>
              <span className="sr-only">{done ? " (done)" : active ? " (current step)" : " (not started)"}</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
