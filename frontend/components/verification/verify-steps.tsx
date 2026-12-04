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
              className={`rounded-lg border p-3 text-sm transition-colors ${
                active
                  ? "border-sky-500 bg-sky-50"
                  : done
                    ? "border-emerald-200 bg-emerald-50/50"
                    : "border-slate-200 bg-white text-slate-500"
              }`}
            >
              <div className="flex items-center gap-2 font-medium text-slate-900">
                <span
                  aria-hidden="true"
                  className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-xs ${
                    done
                      ? "bg-emerald-600 text-white"
                      : active
                        ? "bg-sky-600 text-white"
                        : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {done ? "✓" : i + 1}
                </span>
                <span>{step.label}</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{step.detail}</p>
              <span className="sr-only">{done ? " (done)" : active ? " (current step)" : " (not started)"}</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
