"use client";

import { useCallback, useState } from "react";
import { frontendConfig } from "@/lib/config";
import { createReadClient } from "@/lib/clients";
import { readCertificate } from "@/lib/registry";
import { getRegistryLogs } from "@/lib/registry-logs";
import type { CertificateRecord } from "@/lib/status";
import type { Fingerprint } from "@/lib/hash";
import { friendlyError } from "@/lib/errors";

export type VerifyOutcome =
  | { phase: "idle" }
  | { phase: "checking" }
  | { phase: "unavailable"; message: string }
  | { phase: "error"; message: string }
  | { phase: "done"; record: CertificateRecord; issuanceTxHash: `0x${string}` | null };

const readClient = createReadClient(frontendConfig);

/**
 * Queries the deployed contract for a fingerprint. This is the only source of a result.
 * If the contract is not configured, it reports "unavailable" and never a fake result.
 */
export function useVerifyCertificate() {
  const [outcome, setOutcome] = useState<VerifyOutcome>({ phase: "idle" });

  const verify = useCallback(async (fingerprint: Fingerprint) => {
    if (frontendConfig.state !== "ready") {
      setOutcome({
        phase: "unavailable",
        message:
          frontendConfig.state === "unconfigured"
            ? "Verification is not available yet: the registry contract address is not configured for this site."
            : "Verification is not available: the site configuration is invalid. See the notice above.",
      });
      return;
    }
    setOutcome({ phase: "checking" });
    try {
      const record = await readCertificate(readClient, frontendConfig.contractAddress, fingerprint);
      let issuanceTxHash: `0x${string}` | null = null;
      if (record.state !== "not_found" && frontendConfig.deployBlock !== undefined) {
        const logs = await getRegistryLogs(
          readClient,
          frontendConfig.contractAddress,
          "CertificateIssued",
          frontendConfig.deployBlock,
          { certificateHash: fingerprint },
        );
        issuanceTxHash = logs[0]?.transactionHash ?? null;
      }
      setOutcome({ phase: "done", record, issuanceTxHash });
    } catch (err) {
      setOutcome({ phase: "error", message: friendlyError(err) });
    }
  }, []);

  return { outcome, verify, reset: () => setOutcome({ phase: "idle" }) };
}
