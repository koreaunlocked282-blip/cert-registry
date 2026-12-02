import type { Fingerprint } from "./hash";

/** Matches the contract's Status enum: NotFound = 0, Valid = 1, Revoked = 2. */
export const ON_CHAIN_STATUS = { NOT_FOUND: 0, VALID: 1, REVOKED: 2 } as const;

export type CertificateState = "valid" | "revoked" | "not_found";

/** Raw result of the contract's verify() call. */
export type OnChainCertificate = {
  status: number | bigint;
  issuer: `0x${string}`;
  issuedAt: bigint;
  revokedAt: bigint;
};

export function mapOnChainStatus(code: number | bigint): CertificateState {
  switch (Number(code)) {
    case ON_CHAIN_STATUS.NOT_FOUND:
      return "not_found";
    case ON_CHAIN_STATUS.VALID:
      return "valid";
    case ON_CHAIN_STATUS.REVOKED:
      return "revoked";
    default:
      // An unknown status must never be shown as a result.
      throw new Error(`Unknown certificate status from the contract: ${String(code)}`);
  }
}

export type CertificateRecord =
  | { state: "not_found"; fingerprint: Fingerprint }
  | {
      state: "valid" | "revoked";
      fingerprint: Fingerprint;
      issuer: `0x${string}`;
      issuedAt: Date;
      /** Present only when state is "revoked". */
      revokedAt: Date | null;
    };

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

/** Builds a display record from the chain response. Pure. */
export function toCertificateRecord(fingerprint: Fingerprint, raw: OnChainCertificate): CertificateRecord {
  const state = mapOnChainStatus(raw.status);
  if (state === "not_found") {
    return { state, fingerprint };
  }
  if (raw.issuer.toLowerCase() === ZERO_ADDRESS) {
    throw new Error("Contract returned a registered status with no issuer. Result rejected.");
  }
  return {
    state,
    fingerprint,
    issuer: raw.issuer,
    issuedAt: new Date(Number(raw.issuedAt) * 1000),
    revokedAt: state === "revoked" && raw.revokedAt > 0n ? new Date(Number(raw.revokedAt) * 1000) : null,
  };
}

/** Plain-language meaning of each state. Valid does not prove the paper is genuine. */
export const STATE_COPY: Record<CertificateState, { label: string; meaning: string; tone: "good" | "bad" | "neutral" }> = {
  valid: {
    label: "VALID",
    meaning: "This exact file is registered on-chain and has not been revoked. It does not independently prove the document's real-world legitimacy, and it does not check whether the issuer is still approved.",
    tone: "good",
  },
  revoked: {
    label: "REVOKED",
    meaning: "This exact file was registered on-chain and then revoked by its issuer.",
    tone: "bad",
  },
  not_found: {
    label: "NOT FOUND",
    meaning: "No registration exists for this exact file. A changed file, or a file never registered, gives this result.",
    tone: "neutral",
  },
};
