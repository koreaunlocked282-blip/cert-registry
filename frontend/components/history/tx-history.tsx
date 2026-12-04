import { txExplorerUrl } from "@/lib/chain";
import { Notice } from "@/components/ui/notice";

export type HistoryRow = {
  key: string;
  title: string;
  detail: string;
  txHash: string;
  block: string;
};

export type HistoryStatus = "idle" | "loading" | "ready" | "error";

/**
 * Renders registry events read from the chain. Every row comes from a real log, with its real
 * transaction hash and block number. Nothing is stored or invented in the browser.
 */
export function TxHistory({
  status,
  rows,
  error,
  onLoad,
  emptyText,
}: {
  status: HistoryStatus;
  rows: HistoryRow[];
  error: string | null;
  onLoad: () => void;
  emptyText: string;
}) {
  if (status === "idle") {
    return (
      <div className="space-y-3">
        <p className="text-sm text-slate-600">
          Reads the registry events for this wallet directly from Sepolia. Nothing is stored in your browser.
        </p>
        <button type="button" onClick={onLoad} className="btn-secondary">
          Load transaction history
        </button>
      </div>
    );
  }

  if (status === "loading") {
    return (
      <p role="status" className="flex items-center gap-3 text-sm text-slate-700">
        <span aria-hidden="true" className="spinner text-sky-700" />
        Loading transaction history from Sepolia...
      </p>
    );
  }

  if (status === "error") {
    return (
      <div className="space-y-3">
        <Notice tone="error">{error ?? "Could not load the transaction history. Try again."}</Notice>
        <button type="button" onClick={onLoad} className="btn-secondary">
          Try again
        </button>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-8 text-center">
        <p className="font-semibold text-slate-800">No transactions yet</p>
        <p className="max-w-md text-sm text-slate-600">{emptyText}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <button type="button" onClick={onLoad} className="text-sm font-medium text-sky-800 underline-offset-2 hover:underline">
          Refresh
        </button>
      </div>
      <ol className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {rows.map((row) => (
          <li key={row.key} className="flex flex-col gap-1 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="min-w-0 space-y-0.5">
              <p className="font-semibold text-slate-900">{row.title}</p>
              <p className="break-all font-mono text-xs text-slate-600">{row.detail}</p>
            </div>
            <div className="flex shrink-0 items-center gap-3 text-xs text-slate-500">
              <span className="tabular-nums">Block {row.block}</span>
              {row.txHash && (
                <a
                  className="font-medium text-sky-800 underline-offset-2 hover:underline"
                  href={txExplorerUrl(row.txHash)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View transaction
                </a>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
