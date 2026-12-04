"use client";

import { txExplorerUrl } from "@/lib/chain";
import type { TxState } from "@/lib/tx-state";
import { Notice } from "@/components/ui/notice";

/** Shows where a transaction is. A link appears only once a real transaction hash exists. */
export function TxStatus({ state, onReset }: { state: TxState; onReset: () => void }) {
  if (state.phase === "idle") return null;

  if (state.phase === "awaiting-wallet") {
    return (
      <Notice>
        <span aria-hidden="true" className="spinner mr-2 inline-block align-[-2px] text-sky-700" />
        Confirm &ldquo;{state.action}&rdquo; in your wallet. Nothing is sent until you approve.
      </Notice>
    );
  }
  if (state.phase === "pending") {
    return (
      <Notice>
        <span aria-hidden="true" className="spinner mr-2 inline-block align-[-2px] text-sky-700" />
        {state.statusUnknown
          ? `“${state.action}” was sent, but its result could not be checked yet. Open the link to see the status. It may still succeed or fail.`
          : `“${state.action}” was submitted and is waiting for confirmation.`}{" "}
        <a className="underline" href={txExplorerUrl(state.hash)} target="_blank" rel="noopener noreferrer">
          View on Sepolia Etherscan
        </a>
      </Notice>
    );
  }
  if (state.phase === "success") {
    return (
      <div className="space-y-2">
        <Notice tone="good">
          &ldquo;{state.action}&rdquo; is confirmed on Sepolia.{" "}
          <a className="underline" href={txExplorerUrl(state.hash)} target="_blank" rel="noopener noreferrer">
            View transaction
          </a>
        </Notice>
        <button type="button" onClick={onReset} className="text-sm underline">
          Dismiss
        </button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <Notice tone="error">{state.message}</Notice>
      <button type="button" onClick={onReset} className="text-sm underline">
        Dismiss
      </button>
    </div>
  );
}
