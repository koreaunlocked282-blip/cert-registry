import { describe, expect, it } from "vitest";
import {
  createPublicClient,
  custom,
  decodeEventLog,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionResult,
  type Hex,
} from "viem";
import { sepolia } from "viem/chains";
import { REGISTRY_ABI } from "@/lib/contract";
import { readAdmin, readCertificate, readIsIssuer } from "@/lib/registry";
import { ON_CHAIN_STATUS } from "@/lib/status";

/**
 * Round-trip tests. The real viem encoder produces the bytes a node would return for the real
 * ABI, and the real viem decoder reads them back through readContract. No network is used:
 * the transport answers eth_call locally.
 */
const CONTRACT = "0x2222222222222222222222222222222222222222" as const;
const ISSUER = "0x1111111111111111111111111111111111111111" as const;
const FP = ("0x" + "ab".repeat(32)) as `0x${string}`;

function nodeReturns(data: Hex) {
  return createPublicClient({
    chain: sepolia,
    transport: custom({
      request: async ({ method }) => {
        if (method === "eth_call") return data;
        throw new Error(`unexpected RPC method in an isolated test: ${method}`);
      },
    }),
  });
}

describe("verify() round trip through viem", () => {
  it("decodes the tuple in ABI order and maps NotFound = 0", async () => {
    const data = encodeFunctionResult({
      abi: REGISTRY_ABI,
      functionName: "verify",
      result: [ON_CHAIN_STATUS.NOT_FOUND, "0x0000000000000000000000000000000000000000", 0n, 0n],
    });
    const rec = await readCertificate(nodeReturns(data), CONTRACT, FP);
    expect(rec).toEqual({ state: "not_found", fingerprint: FP });
  });

  it("decodes Valid = 1 with issuer and issue time", async () => {
    const data = encodeFunctionResult({
      abi: REGISTRY_ABI,
      functionName: "verify",
      result: [ON_CHAIN_STATUS.VALID, ISSUER, 1_700_000_000n, 0n],
    });
    const rec = await readCertificate(nodeReturns(data), CONTRACT, FP);
    expect(rec.state).toBe("valid");
    if (rec.state === "valid") {
      expect(rec.issuer).toBe(ISSUER);
      expect(rec.issuedAt.getTime()).toBe(1_700_000_000_000);
      expect(rec.revokedAt).toBeNull();
    }
  });

  it("decodes Revoked = 2 with a revocation time, and keeps the original issuer", async () => {
    const data = encodeFunctionResult({
      abi: REGISTRY_ABI,
      functionName: "verify",
      result: [ON_CHAIN_STATUS.REVOKED, ISSUER, 1_700_000_000n, 1_700_500_000n],
    });
    const rec = await readCertificate(nodeReturns(data), CONTRACT, FP);
    expect(rec.state).toBe("revoked");
    if (rec.state === "revoked") {
      expect(rec.issuer).toBe(ISSUER);
      expect(rec.revokedAt?.getTime()).toBe(1_700_500_000_000);
    }
  });

  it("refuses an unknown status code instead of showing a result", async () => {
    const data = encodeFunctionResult({
      abi: REGISTRY_ABI,
      functionName: "verify",
      result: [3, ISSUER, 1n, 0n],
    });
    await expect(readCertificate(nodeReturns(data), CONTRACT, FP)).rejects.toThrow(/Unknown certificate status/);
  });
});

describe("other read functions round trip", () => {
  it("admin() decodes an address", async () => {
    const data = encodeFunctionResult({ abi: REGISTRY_ABI, functionName: "admin", result: ISSUER });
    expect(await readAdmin(nodeReturns(data), CONTRACT)).toBe(ISSUER);
  });

  it("isIssuer() decodes true and false", async () => {
    const yes = encodeFunctionResult({ abi: REGISTRY_ABI, functionName: "isIssuer", result: true });
    const no = encodeFunctionResult({ abi: REGISTRY_ABI, functionName: "isIssuer", result: false });
    expect(await readIsIssuer(nodeReturns(yes), CONTRACT, ISSUER)).toBe(true);
    expect(await readIsIssuer(nodeReturns(no), CONTRACT, ISSUER)).toBe(false);
  });
});

describe("event decoding uses the names the frontend reads", () => {
  it("CertificateIssued: certificateHash and issuer come from topics, issuedAt from data", () => {
    const topics = encodeEventTopics({
      abi: REGISTRY_ABI,
      eventName: "CertificateIssued",
      args: { certificateHash: FP, issuer: ISSUER },
    });
    const data = encodeAbiParameters([{ type: "uint64" }], [1_700_000_000n]);
    const log = decodeEventLog({ abi: REGISTRY_ABI, topics: topics as [Hex, ...Hex[]], data });
    expect(log.eventName).toBe("CertificateIssued");
    expect(log.args).toMatchObject({ certificateHash: FP, issuer: ISSUER, issuedAt: 1_700_000_000n });
  });

  it("IssuerAdded: issuer is indexed and readable by the admin panel", () => {
    const topics = encodeEventTopics({
      abi: REGISTRY_ABI,
      eventName: "IssuerAdded",
      args: { issuer: ISSUER, by: CONTRACT },
    });
    const log = decodeEventLog({ abi: REGISTRY_ABI, topics: topics as [Hex, ...Hex[]], data: "0x" });
    expect(log.eventName).toBe("IssuerAdded");
    expect(log.args).toMatchObject({ issuer: ISSUER });
  });
});
