"use client";

import { useEffect, useState } from "react";
import { isAddress } from "viem";
import { createReadClient } from "@/lib/clients";
import { frontendConfig } from "@/lib/config";
import { gateWrite, type GateInput } from "@/lib/guards";
import { buildAddressWrite } from "@/lib/writes";
import { readIsIssuer, sameAddress } from "@/lib/registry";
import { getRegistryLogs } from "@/lib/registry-logs";
import { useWallet } from "@/hooks/use-wallet";
import { useAdminAddress } from "@/hooks/use-chain-role";
import { useRegistryWrite } from "@/hooks/use-registry-write";
import { WalletPanel } from "@/components/wallet/wallet-panel";
import { TxStatus } from "@/components/tx/tx-status";
import { Notice } from "@/components/ui/notice";
import { ConfigNotice } from "@/components/ui/config-notice";

const readClient = createReadClient(frontendConfig);

type LogLike = { blockNumber?: bigint | null; logIndex?: number | null; args: unknown };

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
  };
  const gate = gateWrite(gateInput);
  const tx = useRegistryWrite(gateInput, wallet.provider);

  const [addInput, setAddInput] = useState("");
  const [removeInput, setRemoveInput] = useState("");
  const [checkInput, setCheckInput] = useState("");
  const [checkResult, setCheckResult] = useState<string | null>(null);
  const [issuers, setIssuers] = useState<string[] | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Build the current approved-issuer list from the Added and Removed event history, in order.
  useEffect(() => {
    if (frontendConfig.state !== "ready" || frontendConfig.deployBlock === undefined) return;
    let cancelled = false;
    const deployBlock = frontendConfig.deployBlock;
    (async () => {
      try {
        const [added, removed] = await Promise.all([
          getRegistryLogs(readClient, frontendConfig.contractAddress, "IssuerAdded", deployBlock),
          getRegistryLogs(readClient, frontendConfig.contractAddress, "IssuerRemoved", deployBlock),
        ]);
        const events = [
          ...(added as LogLike[]).map((l) => ({ kind: "add" as const, l })),
          ...(removed as LogLike[]).map((l) => ({ kind: "remove" as const, l })),
        ].sort((a, b) =>
          a.l.blockNumber === b.l.blockNumber
            ? Number((a.l.logIndex ?? 0) - (b.l.logIndex ?? 0))
            : Number((a.l.blockNumber ?? 0n) - (b.l.blockNumber ?? 0n)),
        );
        const active = new Set<string>();
        for (const e of events) {
          const who = String((e.l.args as { issuer?: string }).issuer ?? "").toLowerCase();
          if (!who) continue;
          if (e.kind === "add") active.add(who);
          else active.delete(who);
        }
        if (!cancelled) setIssuers([...active]);
      } catch {
        if (!cancelled) setIssuers(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function checkAddress() {
    setCheckResult(null);
    if (frontendConfig.state !== "ready") return;
    const value = checkInput.trim();
    if (!isAddress(value)) return setCheckResult("Enter a valid 0x address.");
    try {
      const ok = await readIsIssuer(readClient, frontendConfig.contractAddress, value);
      setCheckResult(ok ? "This address is an approved issuer." : "This address is not an approved issuer.");
    } catch {
      setCheckResult("Could not check this address on-chain. Try again.");
    }
  }

  async function run(action: string, fn: "addIssuer" | "removeIssuer", value: string) {
    const built = buildAddressWrite(fn, value.trim());
    if (!built.ok) return setFormError(built.message);
    setFormError(null);
    await tx.send(action, built.write);
  }

  const disabledReason = gate.allowed ? null : gate.message;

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
      {formError && <Notice tone="error">{formError}</Notice>}

      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold">Approve an issuer</h2>
        <input
          value={addInput}
          onChange={(e) => setAddInput(e.target.value)}
          placeholder="0x... issuer address"
          aria-label="Issuer address to approve"
          className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
        />
        <button
          type="button"
          disabled={!gate.allowed}
          onClick={() => void run("Approve issuer", "addIssuer", addInput)}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          Approve issuer
        </button>
      </section>

      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold">Remove an issuer</h2>
        <input
          value={removeInput}
          onChange={(e) => setRemoveInput(e.target.value)}
          placeholder="0x... issuer address"
          aria-label="Issuer address to remove"
          className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
        />
        <button
          type="button"
          disabled={!gate.allowed}
          onClick={() => void run("Remove issuer", "removeIssuer", removeInput)}
          className="rounded-md border border-red-300 px-4 py-2 text-sm font-medium text-red-800 disabled:opacity-40"
        >
          Remove issuer
        </button>
      </section>

      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold">Check an address</h2>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={checkInput}
            onChange={(e) => setCheckInput(e.target.value)}
            placeholder="0x... address"
            aria-label="Address to check"
            className="flex-1 rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
          />
          <button type="button" onClick={() => void checkAddress()} className="rounded-md border border-slate-300 px-4 py-2 text-sm">
            Check on-chain
          </button>
        </div>
        {checkResult && <p className="text-sm">{checkResult}</p>}
      </section>

      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold">Current approved issuers</h2>
        {issuers === null && <p className="text-sm text-slate-600">Not available yet. The list needs a deployed contract.</p>}
        {issuers && issuers.length === 0 && <p className="text-sm text-slate-600">No approved issuers.</p>}
        {issuers && issuers.length > 0 && (
          <ul className="space-y-1 font-mono text-sm break-all">
            {issuers.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
