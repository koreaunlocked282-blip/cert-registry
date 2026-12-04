"use client";

import { useState, type FormEvent } from "react";
import { hashFile, isBytes32, type Fingerprint, type HashProgress } from "@/lib/hash";
import { useVerifyCertificate } from "@/hooks/use-verify";
import { ResultCard } from "./result-card";
import { Notice } from "@/components/ui/notice";
import { HashProgressBar } from "@/components/hash/hash-progress";
import { VerifySteps } from "./verify-steps";
import { currentVerifyStep } from "@/lib/verify-steps";

/**
 * Public verification. The file is hashed in this browser from its exact bytes. The file itself
 * is never uploaded or stored; only the 32-byte fingerprint is used for the on-chain lookup.
 */
export function VerifyPanel() {
  const [hashing, setHashing] = useState(false);
  const [progress, setProgress] = useState<HashProgress | null>(null);
  const [hashError, setHashError] = useState<string | null>(null);
  const [localInfo, setLocalInfo] = useState<{ fingerprint: Fingerprint; byteLength: number } | null>(null);
  const [manual, setManual] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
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
      const info = await hashFile(file, setProgress);
      setLocalInfo(info);
      await verify(info.fingerprint);
    } catch {
      setLocalInfo(null);
      setHashError("This file could not be read in your browser. Try again with the original file.");
    } finally {
      setHashing(false);
      setProgress(null);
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

  const step = currentVerifyStep({
    hashing,
    hasLocalFingerprint: localInfo !== null,
    phase: outcome.phase,
  });

  return (
    <div className="space-y-8">
      <VerifySteps current={step} />

      <section className="space-y-3">
        <h2 className="section-title">1. Choose the document</h2>
        <p className="text-sm text-slate-600">
          Pick the exact file you received. Any change to a single byte, including re-saving or re-exporting it, produces
          a different fingerprint and will show NOT FOUND.
        </p>
        <label
          data-active={hashing || dragOver ? "true" : "false"}
          onDragOver={(e) => {
            e.preventDefault();
            if (!hashing) setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (!hashing) void onFile(e.dataTransfer.files[0]);
          }}
          className="dropzone group flex cursor-pointer flex-col items-center gap-3 px-6 py-12 text-center sm:py-14"
        >
          <span
            aria-hidden="true"
            className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-navy-700 to-violet-500 text-white shadow-[0_14px_30px_-14px_rgb(11_29_58/0.6)] transition-transform duration-300 group-hover:-translate-y-1"
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 15V4m0 0-4 4m4-4 4 4" />
              <path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15" />
            </svg>
          </span>
          <span className="text-base font-semibold text-navy-900">
            {hashing ? "Hashing in your browser..." : "Select a PDF or image"}
          </span>
          <span className="max-w-sm text-sm leading-relaxed text-slate-600">
            Drop the file or choose it from your device. The file stays on this device.
          </span>
          <input
            type="file"
            accept="application/pdf,image/png,image/jpeg,.pdf,.png,.jpg,.jpeg"
            className="sr-only"
            disabled={hashing}
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </label>
        {hashing && progress && <HashProgressBar progress={progress} />}
        {hashError && <Notice tone="error">{hashError}</Notice>}
      </section>

      <section className="space-y-3">
        <h2 className="section-title">Or enter a fingerprint</h2>
        <form onSubmit={onManual} className="flex flex-col gap-2 sm:flex-row">
          <input
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="0x..."
            aria-label="SHA-256 fingerprint"
            className="field flex-1 font-mono"
          />
          <button type="submit" className="btn-primary">
            Check fingerprint
          </button>
        </form>
        {manualError && <Notice tone="error">{manualError}</Notice>}
      </section>

      {localInfo && (
        <section aria-label="Local hash" className="space-y-1 panel text-sm">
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
