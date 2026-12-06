"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isAddress } from "viem";
import { SUPPORTED_CHAIN_ID, addressExplorerUrl } from "@/lib/chain";
import { createReadClient } from "@/lib/clients";
import { frontendConfig } from "@/lib/config";
import { gateWrite, type GateInput } from "@/lib/guards";
import { buildAddressWrite, type RegistryWrite } from "@/lib/writes";
import { readIsIssuer, sameAddress } from "@/lib/registry";
import { getRegistryLogs } from "@/lib/registry-logs";
import {
  issuerCountText,
  planIssuerChange,
  replayIssuerEvents,
  verifyIssuerState,
  type IssuerChangeKind,
  type IssuerEvent,
  type IssuerPlan,
} from "@/lib/issuer-admin";
import { isBusy } from "@/lib/tx-state";
import { useWallet } from "@/hooks/use-wallet";
import { useAdminAddress } from "@/hooks/use-chain-role";
import { useRegistryWrite } from "@/hooks/use-registry-write";
import { WalletPanel } from "@/components/wallet/wallet-panel";
import { TxStatus } from "@/components/tx/tx-status";
import { Notice } from "@/components/ui/notice";
import { ConfigNotice } from "@/components/ui/config-notice";
import { TxHistory, type HistoryRow, type HistoryStatus } from "@/components/history/tx-history";

const readClient = createReadClient(frontendConfig);

type ReadyPlan = Extract<IssuerPlan, { ok: true }>;
type IssuersState = { status: "loading" | "ready" | "error"; loaded: boolean; list: string[]; message: string | null };

/** Reads isIssuer(address). undefined means the read failed, which is never treated as "not an issuer". */
async function readOnChain(address: `0x${string}`): Promise<boolean | undefined> {
  if (frontendConfig.state !== "ready") return undefined;
  try {
    return await readIsIssuer(readClient, frontendConfig.contractAddress, address);
  } catch {
    return undefined;
  }
}

const ISSUER_LIST_ERROR = "Could not load the approved issuers from Sepolia. Try again.";

/** Rebuilds the approved set from the Added and Removed logs, in chain order. Read-only. Throws on failure. */
async function fetchIssuerList(): Promise<string[]> {
  if (frontendConfig.state !== "ready" || frontendConfig.deployBlock === undefined) {
    throw new Error("not configured");
  }
  const deployBlock = frontendConfig.deployBlock;
  const [added, removed] = await Promise.all([
    getRegistryLogs(readClient, frontendConfig.contractAddress, "IssuerAdded", deployBlock),
    getRegistryLogs(readClient, frontendConfig.contractAddress, "IssuerRemoved", deployBlock),
  ]);
  const events: IssuerEvent[] = [
    ...added.map((l) => toIssuerEvent("add", l)),
    ...removed.map((l) => toIssuerEvent("remove", l)),
  ];
  return replayIssuerEvents(events);
}

function toIssuerEvent(kind: "add" | "remove", log: unknown): IssuerEvent {
  const l = log as { args?: { issuer?: string }; blockNumber?: bigint | null; logIndex?: number | null };
  return {
    kind,
    issuer: String(l.args?.issuer ?? ""),
    blockNumber: l.blockNumber ?? 0n,
    logIndex: l.logIndex ?? 0,
  };
}

export function AdminPanel() {
  const wallet = useWallet();
  const { admin, error: adminError } = useAdminAddress();
  const isAdmin = sameAddress(wallet.account, admin);

  const gateInput: GateInput = {
    config: frontendConfig,
    account: wallet.account,
    chainId: wallet.chainId,
    requiredAccount: admin,
    isIssuer: undefined,
    role: "admin",
    roleError: adminError !== null,
  };
  const gate = gateWrite(gateInput);
  const tx = useRegistryWrite(gateInput, wallet.provider);
  const busy = isBusy(tx.state);

  const [addInput, setAddInput] = useState("");
  const [removeInput, setRemoveInput] = useState("");
  const [checkInput, setCheckInput] = useState("");
  const [checkResult, setCheckResult] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  // The change waiting for explicit confirmation. Nothing is sent until the admin confirms it.
  const [pending, setPending] = useState<ReadyPlan | null>(null);
  // The change that was sent, kept so its result can be checked on-chain after confirmation.
  const lastPlanRef = useRef<ReadyPlan | null>(null);
  const [verifyMessage, setVerifyMessage] = useState<string | null>(null);
  const [issuers, setIssuers] = useState<IssuersState>({ status: "loading", loaded: false, list: [], message: null });
  const [historyStatus, setHistoryStatus] = useState<HistoryStatus>("idle");
  const [historyRows, setHistoryRows] = useState<HistoryRow[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const canReadChain = frontendConfig.state === "ready" && frontendConfig.deployBlock !== undefined;

  // Mount-time load. The async read runs inside the effect; state is set only after it finishes.
  useEffect(() => {
    if (!canReadChain) return;
    let cancelled = false;
    (async () => {
      try {
        const list = await fetchIssuerList();
        if (!cancelled) setIssuers({ status: "ready", loaded: true, list, message: null });
      } catch {
        if (!cancelled) setIssuers((prev) => ({ status: "error", loaded: prev.loaded, list: prev.list, message: ISSUER_LIST_ERROR }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [canReadChain]);

  /** Refresh button and post-transaction reload. Marks the list as loading first. */
  const loadIssuers = useCallback(async () => {
    setIssuers((prev) => ({ status: "loading", loaded: prev.loaded, list: prev.list, message: null }));
    try {
      const list = await fetchIssuerList();
      setIssuers({ status: "ready", loaded: true, list, message: null });
    } catch {
      setIssuers((prev) => ({ status: "error", loaded: prev.loaded, list: prev.list, message: ISSUER_LIST_ERROR }));
    }
  }, []);

  // After a confirmed transaction, read the contract's actual state for that address and reload the list.
  // A failed transaction clears the pending check, so a later success can never be checked against the wrong change.
  useEffect(() => {
    const plan = lastPlanRef.current;
    if (!plan) return;
    if (tx.state.phase === "failed") {
      lastPlanRef.current = null;
      return;
    }
    if (tx.state.phase !== "success") return;
    lastPlanRef.current = null;
    void (async () => {
      const onChain = await readOnChain(plan.address);
      const verdict = verifyIssuerState(plan, onChain);
      setVerifyMessage(
        verdict.ok
          ? `Confirmed on-chain: ${plan.address} is ${plan.expectIssuer ? "an approved issuer" : "no longer an approved issuer"}.`
          : verdict.message,
      );
      await loadIssuers();
    })();
  }, [tx.state, loadIssuers]);

  /** Validates a proposed change and reads its current on-chain status. Sends nothing. */
  async function reviewChange(kind: IssuerChangeKind, input: string) {
    setFormError(null);
    setVerifyMessage(null);
    if (!gate.allowed) {
      setFormError(gate.message);
      return;
    }
    const trimmed = input.trim();
    const pre = buildAddressWrite(kind === "add" ? "addIssuer" : "removeIssuer", trimmed);
    if (!pre.ok) {
      setFormError(pre.message);
      return;
    }
    setReviewing(true);
    const onChain = await readOnChain(pre.write.args[0]);
    setReviewing(false);
    const plan = planIssuerChange(kind, trimmed, onChain);
    if (!plan.ok) {
      setFormError(plan.message);
      return;
    }
    setPending(plan);
  }

  /** Runs only after an explicit click. Re-reads on-chain status first, then sends. */
  async function confirmPending() {
    const current = pending;
    if (!current) return;
    setPending(null);
    setFormError(null);
    setReviewing(true);
    const onChain = await readOnChain(current.address);
    setReviewing(false);
    const recheck = planIssuerChange(current.kind, current.address, onChain);
    if (!recheck.ok) {
      setFormError(recheck.message);
      return;
    }
    const write: RegistryWrite =
      recheck.kind === "add"
        ? { functionName: "addIssuer", args: [recheck.address] }
        : { functionName: "removeIssuer", args: [recheck.address] };
    lastPlanRef.current = recheck;
    await tx.send(recheck.action, write);
  }

  async function checkAddress() {
    setCheckResult(null);
    if (frontendConfig.state !== "ready") return;
    const value = checkInput.trim();
    if (!isAddress(value)) {
      setCheckResult("Enter a valid 0x address.");
      return;
    }
    try {
      const ok = await readIsIssuer(readClient, frontendConfig.contractAddress, value);
      setCheckResult(ok ? "This address is an approved issuer." : "This address is not an approved issuer.");
    } catch {
      setCheckResult("Could not check this address on-chain. Try again.");
    }
  }

  async function loadHistory() {
    if (frontendConfig.state !== "ready" || frontendConfig.deployBlock === undefined) {
      setHistoryStatus("error");
      setHistoryError("The deployment block is not configured, so the history cannot be loaded.");
      return;
    }
    const deployBlock = frontendConfig.deployBlock;
    setHistoryStatus("loading");
    setHistoryError(null);
    try {
      const [added, removed] = await Promise.all([
        getRegistryLogs(readClient, frontendConfig.contractAddress, "IssuerAdded", deployBlock),
        getRegistryLogs(readClient, frontendConfig.contractAddress, "IssuerRemoved", deployBlock),
      ]);
      const toEntry = (kind: "approved" | "removed", l: unknown) => {
        const log = l as {
          args?: { issuer?: string };
          transactionHash?: string | null;
          blockNumber?: bigint | null;
          logIndex?: number | null;
        };
        const block = log.blockNumber ?? 0n;
        return {
          blockNum: block,
          row: {
            key: `${kind}-${log.transactionHash ?? ""}-${log.logIndex ?? ""}`,
            title: kind === "approved" ? "Issuer approved" : "Issuer removed",
            detail: String(log.args?.issuer ?? ""),
            txHash: log.transactionHash ?? "",
            block: block.toString(),
          },
        };
      };
      const entries = [
        ...added.map((l) => toEntry("approved", l)),
        ...removed.map((l) => toEntry("removed", l)),
      ].sort((a, b) => (b.blockNum > a.blockNum ? 1 : b.blockNum < a.blockNum ? -1 : 0));
      setHistoryRows(entries.map((e) => e.row));
      setHistoryStatus("ready");
    } catch {
      setHistoryStatus("error");
      setHistoryError("Could not load the transaction history from Sepolia. Try again.");
    }
  }

  const disabledReason = gate.allowed ? null : gate.message;
  const writesDisabled = !gate.allowed || busy || reviewing;
  const networkText = !wallet.account
    ? "Wallet not connected"
    : wallet.chainId === SUPPORTED_CHAIN_ID
      ? "Sepolia (11155111)"
      : "Wrong network. Switch to Sepolia.";
  // "Not the admin" is only shown when the admin address was read and differs. A failed read is never a "no".
  const roleText = !wallet.account
    ? "No wallet connected"
    : adminError
      ? "Could not verify"
      : admin === undefined
        ? "Checking..."
        : isAdmin
          ? "Registry admin"
          : "Not the admin";
  const lastTxText =
    tx.state.phase === "idle"
      ? "None this session"
      : tx.state.phase === "success"
        ? "Confirmed"
        : tx.state.phase === "failed"
          ? "Failed"
          : "In progress";

  return (
    <div className="space-y-8">
      <ConfigNotice />
      <WalletPanel
        hasWallet={wallet.hasWallet}
        account={wallet.account}
        chainId={wallet.chainId}
        connecting={wallet.connecting}
        error={wallet.error}
        onConnect={() => void wallet.connect()}
        onSwitch={() => void wallet.switchNetwork()}
      />
      {adminError && <Notice tone="error">{adminError}</Notice>}
      {wallet.account && admin && !isAdmin && (
        <Notice tone="warn">The connected wallet is not the registry admin. Admin actions are disabled.</Notice>
      )}
      {/* When the contract is not configured, ConfigNotice already explains it; avoid repeating it. */}
      {disabledReason && frontendConfig.state === "ready" && <Notice tone="warn">{disabledReason}</Notice>}
      <TxStatus state={tx.state} onReset={tx.reset} />
      {verifyMessage && <Notice tone={verifyMessage.startsWith("Confirmed") ? "good" : "error"}>{verifyMessage}</Notice>}
      {formError && <Notice tone="error">{formError}</Notice>}

      <section aria-labelledby="overview-heading" className="space-y-3">
        <h2 id="overview-heading" className="section-title">Overview</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="stat">
            <p className="eyebrow">Connected wallet</p>
            <p className="mt-2 break-all font-mono text-xs text-slate-900">{wallet.account ?? "None"}</p>
          </div>
          <div className="stat">
            <p className="eyebrow">Network</p>
            <p className="mt-2 text-sm font-semibold text-slate-900">{networkText}</p>
          </div>
          <div className="stat">
            <p className="eyebrow">Your role</p>
            <p className="mt-2 text-sm font-semibold text-slate-900">{roleText}</p>
          </div>
          <div className="stat">
            <p className="eyebrow">Approved issuers</p>
            <p className="stat-value mt-2">{issuerCountText(issuers)}</p>
          </div>
          <div className="stat">
            <p className="eyebrow">Last transaction</p>
            <p className="mt-2 text-sm font-semibold text-slate-900">{lastTxText}</p>
          </div>
        </div>
        <p className="text-sm text-slate-600">
          Contract:{" "}
          {frontendConfig.state === "ready" ? (
            <a
              className="font-mono break-all underline"
              href={addressExplorerUrl(frontendConfig.contractAddress)}
              target="_blank"
              rel="noopener noreferrer"
            >
              {frontendConfig.contractAddress}
            </a>
          ) : (
            "not configured"
          )}
        </p>
      </section>

      {pending && (
        <section aria-labelledby="confirm-heading" className="space-y-3 panel">
          <h2 id="confirm-heading" className="section-title">Confirm: {pending.action}</h2>
          <p className="text-sm text-slate-700">Target issuer</p>
          <p className="break-all font-mono text-sm text-slate-900">{pending.address}</p>
          <p className="text-sm text-slate-600">
            Contract:{" "}
            <span className="font-mono break-all">
              {frontendConfig.state === "ready" ? frontendConfig.contractAddress : "not configured"}
            </span>
          </p>
          <p className="text-sm text-slate-600">
            Nothing is sent until you confirm here. Your wallet will then ask you to approve the transaction.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              disabled={writesDisabled}
              onClick={() => void confirmPending()}
              className={pending.kind === "remove" ? "btn-danger" : "btn-primary"}
            >
              {pending.action}
            </button>
            <button type="button" onClick={() => setPending(null)} className="btn-secondary">
              Cancel
            </button>
          </div>
        </section>
      )}

      <section className="space-y-3 panel">
        <h2 className="section-title">Approve an issuer</h2>
        <input
          value={addInput}
          onChange={(e) => setAddInput(e.target.value)}
          placeholder="0x... issuer address"
          aria-label="Issuer address to approve"
          className="field font-mono"
        />
        <button type="button" disabled={writesDisabled} onClick={() => void reviewChange("add", addInput)} className="btn-primary">
          Review approval
        </button>
      </section>

      <section className="space-y-3 panel">
        <h2 className="section-title">Remove an issuer</h2>
        <input
          value={removeInput}
          onChange={(e) => setRemoveInput(e.target.value)}
          placeholder="0x... issuer address"
          aria-label="Issuer address to remove"
          className="field font-mono"
        />
        <button type="button" disabled={writesDisabled} onClick={() => void reviewChange("remove", removeInput)} className="btn-danger">
          Review removal
        </button>
      </section>

      <section className="space-y-3 panel">
        <h2 className="section-title">Check an address</h2>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={checkInput}
            onChange={(e) => setCheckInput(e.target.value)}
            placeholder="0x... address"
            aria-label="Address to check"
            className="flex-1 rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
          />
          <button type="button" onClick={() => void checkAddress()} className="btn-secondary">
            Check on-chain
          </button>
        </div>
        {checkResult && <p className="text-sm">{checkResult}</p>}
      </section>

      <section aria-labelledby="issuers-heading" className="space-y-3 panel">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="issuers-heading" className="section-title">Approved issuers</h2>
          <button
            type="button"
            onClick={() => void loadIssuers()}
            disabled={!canReadChain || issuers.status === "loading"}
            className="btn-secondary"
          >
            {issuers.status === "loading" ? "Refreshing…" : "Refresh from Sepolia"}
          </button>
        </div>
        {!canReadChain && (
          <Notice tone="warn">The contract address or deployment block is not configured, so the issuer list cannot be loaded.</Notice>
        )}
        {canReadChain && issuers.status === "loading" && issuers.list.length === 0 && (
          <p className="text-sm text-slate-600" role="status">Loading approved issuers from Sepolia…</p>
        )}
        {canReadChain && issuers.status === "error" && (
          <Notice tone="error">{issuers.message ?? "Could not load the approved issuers."}</Notice>
        )}
        {canReadChain && issuers.status === "ready" && issuers.list.length === 0 && (
          <p className="text-sm text-slate-600">No issuers are approved yet. Approve one above.</p>
        )}
        {issuers.list.length > 0 && (
          <ul className="divide-y divide-slate-200">
            {issuers.list.map((a) => (
              <li key={a} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="break-all font-mono text-sm text-slate-900">{a}</p>
                  <p className="text-xs text-emerald-800">Approved on-chain</p>
                </div>
                <button
                  type="button"
                  disabled={writesDisabled}
                  onClick={() => {
                    setRemoveInput(a);
                    void reviewChange("remove", a);
                  }}
                  className="btn-danger self-start sm:self-auto"
                  aria-label={`Remove issuer ${a}`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3 panel">
        <h2 className="section-title">Transaction history</h2>
        <TxHistory
          status={historyStatus}
          rows={historyRows}
          error={historyError}
          onLoad={() => void loadHistory()}
          emptyText="No issuers have been approved or removed on Sepolia yet."
        />
      </section>
    </div>
  );
}
