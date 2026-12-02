"use client";

import { useState, type FormEvent } from "react";
import { hashFile, isBytes32, type Fingerprint } from "@/lib/hash";
import { useVerifyCertificate } from "@/hooks/use-verify";
import { ResultCard } from "./result-card";
import { Notice } from "@/components/ui/notice";

/**
 * Public verification. The file is hashed in this browser from its exact bytes. The file itself
 * is never uploaded or stored; only the 32-byte fingerprint is used for the on-chain lookup.
 */
export function VerifyPanel() {
  const [hashing, setHashing] = useState(false);
  const [hashError, setHashError] = useState<string | null>(null);
  const [localInfo, setLocalInfo] = useState<{ fingerprint: Fingerprint; byteLength: number } | null>(null);
  const [manual, setManual] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const { outcome, verify, reset } = useVerifyCertificate();

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size === 0) {
      setHashError("This file is empty (0 bytes). Choose the certificate file you received.");
      return;
    }
    setHashing(true);
    setHashError(null);
    setManualError(null);
    reset();
    try {
      const info = await hashFile(file);
      setLocalInfo(info);
      await verify(info.fingerprint);
    } catch {
      setLocalInfo(null);
      setHashError("This file could not be read in your browser. Try again with the original file.");
    } finally {
      setHashing(false);
    }
  }

  function onManual(e: FormEvent) {
    e.preventDefault();
    const value = manual.trim();
    if (!isBytes32(value)) {
      setManualError("Enter a 64-character hexadecimal fingerprint that starts with 0x.");
      return;
    }
    setManualError(null);
    setLocalInfo(null);
    void verify(value);
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">1. Choose the document</h2>
        <p className="text-sm text-slate-600">
          Pick the exact file you received. Any change to a single byte, including re-saving or re-exporting it, produces
          a different fingerprint and will show NOT FOUND.
        </p>
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-slate-300 bg-white p-8 text-center hover:border-slate-500">
          <span className="font-medium">{hashing ? "Hashing in your browser..." : "Select a PDF or image"}</span>
          <span className="text-xs text-slate-500">The file stays on this device.</span>
          <input
            type="file"
            accept="application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg"
            className="sr-only"
            disabled={hashing}
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </label>
        {hashError && <Notice tone="error">{hashError}</Notice>}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Or enter a fingerprint</h2>
        <form onSubmit={onManual} className="flex flex-col gap-2 sm:flex-row">
          <input
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="0x..."
            aria-label="SHA-256 fingerprint"
            className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm"
          />
          <button type="submit" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white">
            Check fingerprint
          </button>
        </form>
        {manualError && <Notice tone="error">{manualError}</Notice>}
      </section>

      {localInfo && (
        <section aria-label="Local hash" className="space-y-1 rounded-lg border border-slate-200 bg-white p-4 text-sm">
          <p className="font-medium">Fingerprint (SHA-256 of the exact bytes)</p>
          <code data-testid="local-fingerprint" className="block break-all">{localInfo.fingerprint}</code>
          <p className="text-slate-600">
            {localInfo.byteLength.toLocaleString("en-US")} bytes hashed in your browser. The file was not uploaded.
          </p>
        </section>
      )}

      {outcome.phase === "checking" && <Notice>Checking the registry on Sepolia...</Notice>}
      {outcome.phase === "unavailable" && <Notice tone="warn">{outcome.message}</Notice>}
      {outcome.phase === "error" && <Notice tone="error">{outcome.message}</Notice>}
      {outcome.phase === "done" && (
        <ResultCard record={outcome.record} issuanceTxHash={outcome.issuanceTxHash} />
      )}
    </div>
  );
}
