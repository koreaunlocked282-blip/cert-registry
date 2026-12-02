"use client";

import { SUPPORTED_CHAIN_ID, SUPPORTED_CHAIN_NAME } from "@/lib/chain";
import { Notice } from "@/components/ui/notice";

type Props = {
  hasWallet: boolean;
  account: string | undefined;
  chainId: number | undefined;
  connecting: boolean;
  error: string | null;
  onConnect: () => void;
  onSwitch: () => void;
};

/** Connect and network status for an injected wallet. Reads public account data only. */
export function WalletPanel({ hasWallet, account, chainId, connecting, error, onConnect, onSwitch }: Props) {
  if (!hasWallet) {
    return (
      <Notice tone="warn">
        No browser wallet was detected. Install a browser wallet extension, then reload this page. Read-only
        verification works without a wallet.
      </Notice>
    );
  }
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-4">
      {!account ? (
        <button
          type="button"
          onClick={onConnect}
          disabled={connecting}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {connecting ? "Waiting for wallet..." : "Connect wallet"}
        </button>
      ) : (
        <p className="text-sm text-slate-700">
          Connected: <code className="break-all">{account}</code>
        </p>
      )}
      {account && chainId !== SUPPORTED_CHAIN_ID && (
        <div className="flex flex-wrap items-center gap-3">
          <Notice tone="warn">
            Your wallet is on the wrong network. Switch to {SUPPORTED_CHAIN_NAME} to continue.
          </Notice>
          <button
            type="button"
            onClick={onSwitch}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            Switch network
          </button>
        </div>
      )}
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}
