import { describe, expect, it } from "vitest";
import { mapOnChainStatus, STATE_COPY, toCertificateRecord } from "@/lib/status";
import { sha256Hex } from "@/lib/hash";

const ISSUER = "0x1111111111111111111111111111111111111111" as const;
const ZERO = "0x0000000000000000000000000000000000000000" as const;

describe("on-chain status mapping", () => {
  it("maps 0, 1, 2 to not_found, valid, revoked (matches the Solidity enum order)", () => {
    expect(mapOnChainStatus(0)).toBe("not_found");
    expect(mapOnChainStatus(1)).toBe("valid");
    expect(mapOnChainStatus(2n)).toBe("revoked");
  });

  it("throws on an unknown status instead of showing a result", () => {
    expect(() => mapOnChainStatus(3)).toThrow(/Unknown certificate status/);
  });
});

describe("certificate record", () => {
  it("never reports a result for an unknown hash: not_found carries no issuer", async () => {
    const fp = await sha256Hex(new TextEncoder().encode("unknown"));
    const rec = toCertificateRecord(fp, { status: 0, issuer: ZERO, issuedAt: 0n, revokedAt: 0n });
    expect(rec).toEqual({ state: "not_found", fingerprint: fp });
  });

  it("valid record has issuer and issue time, and no revocation time", async () => {
    const fp = await sha256Hex(new TextEncoder().encode("valid"));
    const rec = toCertificateRecord(fp, { status: 1, issuer: ISSUER, issuedAt: 1_700_000_000n, revokedAt: 0n });
    expect(rec.state).toBe("valid");
    if (rec.state === "valid") {
      expect(rec.issuer).toBe(ISSUER);
      expect(rec.issuedAt.toISOString()).toBe(new Date(1_700_000_000_000).toISOString());
      expect(rec.revokedAt).toBeNull();
    }
  });

  it("revoked record has a revocation time", async () => {
    const fp = await sha256Hex(new TextEncoder().encode("revoked"));
    const rec = toCertificateRecord(fp, { status: 2, issuer: ISSUER, issuedAt: 1_700_000_000n, revokedAt: 1_700_100_000n });
    expect(rec.state).toBe("revoked");
    if (rec.state === "revoked") expect(rec.revokedAt?.getTime()).toBe(1_700_100_000_000);
  });

  it("rejects a registered status that has no issuer", async () => {
    const fp = await sha256Hex(new TextEncoder().encode("bad"));
    expect(() => toCertificateRecord(fp, { status: 1, issuer: ZERO, issuedAt: 1n, revokedAt: 0n })).toThrow(/no issuer/);
  });
});

describe("state wording", () => {
  it("Valid wording says it does not prove real-world legitimacy", () => {
    expect(STATE_COPY.valid.meaning).toMatch(/does not independently prove/);
  });

  it("uses the three required labels", () => {
    expect([STATE_COPY.valid.label, STATE_COPY.revoked.label, STATE_COPY.not_found.label]).toEqual([
      "VALID",
      "REVOKED",
      "NOT FOUND",
    ]);
  });
});
