import type { HashProgress } from "@/lib/hash";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Shows the real hashing phases. Reading reports measured bytes. The digest step is indeterminate
 * because WebCrypto does not report progress, so no percentage is shown for it.
 */
export function HashProgressBar({ progress }: { progress: HashProgress }) {
  if (progress.phase === "reading") {
    const pct =
      progress.total === 0 ? 100 : Math.min(100, Math.round((progress.loaded / progress.total) * 100));
    return (
      <div className="panel space-y-3 text-sm" aria-live="polite">
        <div
          role="progressbar"
          aria-label="Reading the file in your browser"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          className="space-y-2"
        >
          <div className="flex justify-between font-semibold text-navy-900">
            <span>Reading the file in your browser</span>
            <span className="tabular-nums">{pct}%</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-navy-100">
            <div className="h-full rounded-full bg-gradient-to-r from-navy-700 via-sky-500 to-violet-500 transition-[width] duration-300 ease-out" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <p className="text-xs text-slate-500">
          {formatBytes(progress.loaded)} of {formatBytes(progress.total)}
        </p>
      </div>
    );
  }
  return (
    <div className="panel space-y-3 text-sm" aria-live="polite">
      <div role="progressbar" aria-label="Computing the SHA-256 fingerprint" aria-busy="true" className="space-y-2">
        <p className="font-semibold text-navy-900">Computing the SHA-256 fingerprint</p>
        <div className="h-2.5 overflow-hidden rounded-full bg-navy-100">
          <div className="indeterminate-bar h-full w-1/3 rounded-full bg-gradient-to-r from-navy-700 via-sky-500 to-violet-500" />
        </div>
      </div>
      <p className="text-xs text-slate-500">
        {formatBytes(progress.total)} · the file stays on this device
      </p>
    </div>
  );
}
