"use client";

import { useState } from "react";
import { createReadClient } from "@/lib/clients";
import { frontendConfig } from "@/lib/config";
import { gateWrite, type GateInput } from "@/lib/guards";
import { buildHashWrite } from "@/lib/writes";
import { hashFile, type Fingerprint } from "@/lib/hash";
import { getRegistryLogs } from "@/lib/registry-logs";
import { useWallet } from "@/hooks/use-wallet";
import { useIsIssuer } from "@/hooks/use-chain-role";
import { useRegistryWrite } from "@/hooks/use-registry-write";
import { WalletPanel } from "@/components/wallet/wallet-panel";
import { TxStatus } from "@/components/tx/tx-status";
import { Notice } from "@/components/ui/notice";
import { ConfigNotice } from "@/components/ui/config-notice";

const readClient = createReadClient(frontendConfig);

type Mine = { fingerprint: string; txHash: string; block: string }[];

export function IssuerPanel() {
  const wallet = useWallet();
  const account = wallet.account as `0x${string}` | undefined;
  const { isIssuer, error: roleError } = useIsIssuer(account);

  const gateInput: GateInput = {
    config: frontendConfig,
    account: wallet.account,
    chainId: wallet.chainId,
    requiredAccount: undefined,
    isIssuer,
    role: "issuer",
  };
  const gate = gateWrite(gateInput);
  const tx = useRegistryWrite(gateInput, wallet.provider);

  const [file, setFile] = useState<{ fingerprint: Fingerprint; name: string } | null>(null);
  const [revokeInput, setRevokeInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [mine, setMine] = useState<Mine | null>(null);
  const [loadingMine, setLoadingMine] = useState(false);

  async function onPickFile(f: File | undefined) {
    if (!f) return;
    setFormError(null);
    if (f.size === 0) {
      setFile(null);
      setFormError("This file is empty (0 bytes). Choose the certificate file.");
      return;
    }
    try {
      const { fingerprint } = await hashFile(f);
      setFile({ fingerprint, name: f.name });
    } catch {
      setFile(null);
      setFormError("This file could not be read in your browser.");
    }
  }

  async function issue() {
    if (!file) return;
    const built = buildHashWrite("issue", file.fingerprint);
    if (!built.ok) return setFormError(built.message);
    setFormError(null);
    await tx.send("Issue certificate", built.write);
    setFile(null);
  }

  async function revoke() {
    const built = buildHashWrite("revoke", revokeInput.trim());
    if (!built.ok) return setFormError(built.message);
    setFormError(null);
    await tx.send("Revoke certificate", built.write);
  }

  async function loadMine() {
    if (!account || frontendConfig.state !== "ready" || frontendConfig.deployBlock === undefined) {
      setFormError("The deployment block is not configured, so your certificate list cannot be loaded.");
      return;
    }
    setLoadingMine(true);
    setFormError(null);
    try {
      const logs = await getRegistryLogs(
        readClient,
        frontendConfig.contractAddress,
        "CertificateIssued",
        frontendConfig.deployBlock,
        { issuer: account },
      );
      setMine(
        logs.map((l) => {
          const log = l as unknown as {
            args?: { certificateHash?: string };
            transactionHash?: string | null;
            blockNumber?: bigint | null;
          };
          return {
            fingerprint: String(log.args?.certificateHash ?? ""),
            txHash: log.transactionHash ?? "",
            block: String(log.blockNumber ?? ""),
          };
        }),
      );
    } catch {
      setFormError("Could not load your certificates from the network. Try again.");
    } finally {
      setLoadingMine(false);
    }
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
      {roleError && <Notice tone="error">{roleError}</Notice>}
      {account && isIssuer === false && (
        <Notice tone="warn">This wallet is not an approved issuer. Ask the registry admin to approve it.</Notice>
      )}
      {/* When the contract is not configured, ConfigNotice already explains it; avoid repeating it. */}
      {disabledReason && frontendConfig.state === "ready" && <Notice tone="warn">{disabledReason}</Notice>}
      <TxStatus state={tx.state} onReset={tx.reset} />
      {formError && <Notice tone="error">{formError}</Notice>}

      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold">Register a document</h2>
        <p className="text-sm text-slate-600">
          The file is hashed in your browser. Only its 32-byte fingerprint goes on-chain. Never put personal data in the
          file name or on-chain. Use this only for test certificates.
        </p>
        <input
          type="file"
          accept="application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg"
          onChange={(e) => void onPickFile(e.target.files?.[0])}
          className="text-sm"
        />
        {file && (
          <p className="break-all text-sm">
            Fingerprint for <strong>{file.name}</strong>: <code>{file.fingerprint}</code>
          </p>
        )}
        <button
          type="button"
          onClick={() => void issue()}
          disabled={!gate.allowed || !file || tx.state.phase === "awaiting-wallet" || tx.state.phase === "pending"}
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          Register on-chain
        </button>
      </section>

      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold">Revoke a registration</h2>
        <p className="text-sm text-slate-600">Revocation is permanent. Only the issuer who registered a fingerprint can revoke it.</p>
        <input
          value={revokeInput}
          onChange={(e) => setRevokeInput(e.target.value)}
          placeholder="0x... fingerprint"
          aria-label="Fingerprint to revoke"
          className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-sm"
        />
        <button
          type="button"
          onClick={() => void revoke()}
          disabled={!gate.allowed}
          className="rounded-md border border-red-300 px-4 py-2 text-sm font-medium text-red-800 disabled:opacity-40"
        >
          Revoke
        </button>
      </section>

      <section className="space-y-3 rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-semibold">My registrations</h2>
        <button
          type="button"
          onClick={() => void loadMine()}
          disabled={!account || loadingMine || frontendConfig.state !== "ready"}
          className="rounded-md border border-slate-300 px-4 py-2 text-sm disabled:opacity-40"
        >
          {loadingMine ? "Loading..." : "Load my registrations"}
        </button>
        {mine && mine.length === 0 && <p className="text-sm text-slate-600">No registrations found for this wallet.</p>}
        {mine && mine.length > 0 && (
          <ul className="space-y-2 text-sm">
            {mine.map((m) => (
              <li key={m.fingerprint + m.txHash} className="break-all rounded border border-slate-200 p-2">
                <code>{m.fingerprint}</code>
                <div className="text-slate-500">Block {m.block}</div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
