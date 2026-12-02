"use client";

import { useEffect, useState } from "react";
import { frontendConfig } from "@/lib/config";
import { createReadClient } from "@/lib/clients";
import { readAdmin, readIsIssuer } from "@/lib/registry";

const readClient = createReadClient(frontendConfig);

/**
 * Reads the admin address from the contract. undefined = still loading or not configured.
 * Read-only; no wallet needed.
 */
export function useAdminAddress() {
  const [admin, setAdmin] = useState<`0x${string}` | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (frontendConfig.state !== "ready") return;
    let cancelled = false;
    readAdmin(readClient, frontendConfig.contractAddress)
      .then((a) => !cancelled && setAdmin(a))
      .catch(() => !cancelled && setError("Could not read the admin address from the contract. Check the network connection and try again."));
    return () => {
      cancelled = true;
    };
  }, []);
  return { admin, error };
}

/**
 * Checks whether an account is an approved issuer, on-chain. undefined = still checking.
 * The contract's own checks are authoritative; this only decides what the UI shows.
 */
export function useIsIssuer(account: `0x${string}` | undefined) {
  // Results are stored with the account they belong to, so a value for a previous account
  // is never shown for the current one. No synchronous reset is needed inside the effect.
  const [result, setResult] = useState<{ forAccount: string; isIssuer: boolean | null } | null>(null);
  useEffect(() => {
    if (frontendConfig.state !== "ready" || !account) return;
    let cancelled = false;
    readIsIssuer(readClient, frontendConfig.contractAddress, account)
      .then((v) => !cancelled && setResult({ forAccount: account, isIssuer: v }))
      .catch(() => !cancelled && setResult({ forAccount: account, isIssuer: null }));
    return () => {
      cancelled = true;
    };
  }, [account]);

  const current = result && account && result.forAccount === account ? result : null;
  const error = account && current && current.isIssuer === null ? "Could not check issuer status on-chain." : null;
  return { isIssuer: current ? (current.isIssuer ?? undefined) : undefined, error };
}
