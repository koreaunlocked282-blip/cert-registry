"use client";

import { useState } from "react";
import { createReadClient } from "@/lib/clients";
import { frontendConfig } from "@/lib/config";
import { gateWrite, type GateInput } from "@/lib/guards";
import { buildHashWrite } from "@/lib/writes";
import { hashFile, type Fingerprint, type HashProgress } from "@/lib/hash";
import { getRegistryLogs } from "@/lib/registry-logs";
import { HashProgressBar } from "@/components/hash/hash-progress";
import { TxHistory, type HistoryRow, type HistoryStatus } from "@/components/history/tx-history";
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
    roleError: roleError !== null && roleError !== undefined,
  };
  const gate = gateWrite(gateInput);
  const tx = useRegistryWrite(gateInput, wallet.provider);

  const [file, setFile] = useState<{ fingerprint: Fingerprint; name: string } | null>(null);
  const [revokeInput, setRevokeInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [mine, setMine] = useState<Mine | null>(null);
  const [loadingMine, setLoadingMine] = useState(false);
  const [progress, setProgress] = useState<HashProgress | null>(null);
  const [historyStatus, setHistoryStatus] = useState<HistoryStatus>("idle");
  const [historyRows, setHistoryRows] = useState<HistoryRow[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);

  async function onPickFile(f: File | undefined) {
    if (!f) return;
    setFormError(null);
    if (f.size === 0) {
      setFile(null);
      setFormError("This file is empty (0 bytes). Choose the certificate file.");
      return;
    }
    try {
      const { fingerprint } = await hashFile(f, setProgress);
      setFile({ fingerprint, name: f.name });
    } catch {
      setFile(null);
      setFormError("This file could not be read in your browser.");
    } finally {
      setProgress(null);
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

  async function loadHistory() {
    if (!account) {
      setHistoryStatus("error");
      setHistoryError("Connect the issuer wallet to load its transaction history.");
      return;
    }
    if (frontendConfig.state !== "ready" || frontendConfig.deployBlock === undefined) {
      setHistoryStatus("error");
      setHistoryError("The deployment block is not configured, so the history cannot be loaded.");
      return;
    }
    const deployBlock = frontendConfig.deployBlock;
    setHistoryStatus("loading");
    setHistoryError(null);
    try {
      const [issued, revoked] = await Promise.all([
        getRegistryLogs(readClient, frontendConfig.contractAddress, "CertificateIssued", deployBlock, { issuer: account }),
        getRegistryLogs(readClient, frontendConfig.contractAddress, "CertificateRevoked", deployBlock, { issuer: account }),
      ]);
      const toEntry = (kind: "registered" | "revoked", l: unknown) => {
        const log = l as {
          args?: { certificateHash?: string };
          transactionHash?: string | null;
          blockNumber?: bigint | null;
          logIndex?: number | null;
        };
        const block = log.blockNumber ?? 0n;
        return {
          blockNum: block,
          row: {
            key: `${kind}-${log.transactionHash ?? ""}-${log.logIndex ?? ""}`,
            title: kind === "registered" ? "Certificate registered" : "Certificate revoked",
            detail: String(log.args?.certificateHash ?? ""),
            txHash: log.transactionHash ?? "",
            block: block.toString(),
          },
        };
      };
      const entries = [
        ...issued.map((l) => toEntry("registered", l)),
        ...revoked.map((l) => toEntry("revoked", l)),
      ].sort((a, b) => (b.blockNum > a.blockNum ? 1 : b.blockNum < a.blockNum ? -1 : 0));
      setHistoryRows(entries.map((e) => e.row));
      setHistoryStatus("ready");
    } catch {
      setHistoryStatus("error");
      setHistoryError("Could not load the transaction history from Sepolia. Try again.");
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

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="stat">
          <p className="eyebrow">Issuer status</p>
          <p className="mt-2 text-sm font-semibold text-slate-900">
            {!account
              ? "No wallet connected"
              : roleError
                ? "Could not verify"
                : isIssuer === undefined
                  ? "Checking..."
                  : isIssuer
                    ? "Approved issuer"
                    : "Not approved"}
          </p>
        </div>
        <div className="stat">
          <p className="eyebrow">Loaded registrations</p>
          <p className="stat-value mt-2">{mine === null ? "—" : mine.length}</p>
        </div>
        <div className="stat">
          <p className="eyebrow">Last transaction</p>
          <p className="mt-2 text-sm font-semibold text-slate-900">
            {tx.state.phase === "idle"
              ? "None this session"
              : tx.state.phase === "success"
                ? "Confirmed"
                : tx.state.phase === "failed"
                  ? "Failed"
                  : "In progress"}
          </p>
        </div>
      </div>

      <section className="space-y-3 panel">
        <h2 className="section-title">Register a document</h2>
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
        {progress && <HashProgressBar progress={progress} />}
        {file && (
          <p className="break-all text-sm">
            Fingerprint for <strong>{file.name}</strong>: <code>{file.fingerprint}</code>
          </p>
        )}
        <button
          type="button"
          onClick={() => void issue()}
          disabled={!gate.allowed || !file || tx.state.phase === "awaiting-wallet" || tx.state.phase === "pending"}
          className="btn-primary"
        >
          Register on-chain
        </button>
      </section>

      <section className="space-y-3 panel">
        <h2 className="section-title">Revoke a registration</h2>
        <p className="text-sm text-slate-600">Revocation is permanent. Only the issuer who registered a fingerprint can revoke it.</p>
        <input
          value={revokeInput}
          onChange={(e) => setRevokeInput(e.target.value)}
          placeholder="0x... fingerprint"
          aria-label="Fingerprint to revoke"
          className="field font-mono"
        />
        <button
          type="button"
          onClick={() => void revoke()}
          disabled={!gate.allowed}
          className="btn-danger"
        >
          Revoke
        </button>
      </section>

      <section className="space-y-3 panel">
        <h2 className="section-title">My registrations</h2>
        <button
          type="button"
          onClick={() => void loadMine()}
          disabled={!account || loadingMine || frontendConfig.state !== "ready"}
          className="btn-secondary disabled:opacity-40"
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

      <section className="space-y-3 panel">
        <h2 className="section-title">Transaction history</h2>
        <TxHistory
          status={historyStatus}
          rows={historyRows}
          error={historyError}
          onLoad={() => void loadHistory()}
          emptyText="No certificates have been registered or revoked from this wallet on Sepolia yet."
        />
      </section>
    </div>
  );
}
