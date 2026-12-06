import type { PublicClient } from "viem";
import { REGISTRY_ABI } from "./contract";
import type { Fingerprint } from "./hash";
import { toCertificateRecord, type CertificateRecord, type OnChainCertificate } from "./status";
import { withRetry, type RetryOptions } from "./retry";

/**
 * Read-only calls. These never sign anything and need no wallet.
 * The client is passed in so tests can use a mock; production passes the viem public client.
 */
type ReadClient = Pick<PublicClient, "readContract">;

export async function readCertificate(
  client: ReadClient,
  contractAddress: `0x${string}`,
  fingerprint: Fingerprint,
): Promise<CertificateRecord> {
  const [status, issuer, issuedAt, revokedAt] = (await client.readContract({
    address: contractAddress,
    abi: REGISTRY_ABI,
    functionName: "verify",
    args: [fingerprint],
  })) as [number, `0x${string}`, bigint, bigint];
  const raw: OnChainCertificate = { status, issuer, issuedAt, revokedAt };
  return toCertificateRecord(fingerprint, raw);
}

/** Reads the admin address. Retries transient RPC errors, such as the public endpoint's rate limit. Throws if it cannot be read. */
export async function readAdmin(
  client: ReadClient,
  contractAddress: `0x${string}`,
  retryOptions?: RetryOptions,
): Promise<`0x${string}`> {
  return withRetry(
    async () =>
      (await client.readContract({
        address: contractAddress,
        abi: REGISTRY_ABI,
        functionName: "admin",
      })) as `0x${string}`,
    retryOptions,
  );
}

/** Checks whether an account is an approved issuer. Retries transient RPC errors. Throws if it cannot be read. */
export async function readIsIssuer(
  client: ReadClient,
  contractAddress: `0x${string}`,
  account: `0x${string}`,
  retryOptions?: RetryOptions,
): Promise<boolean> {
  return withRetry(
    async () =>
      (await client.readContract({
        address: contractAddress,
        abi: REGISTRY_ABI,
        functionName: "isIssuer",
        args: [account],
      })) as boolean,
    retryOptions,
  );
}

export function sameAddress(a: string | undefined, b: string | undefined): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}
