import type { PublicClient } from "viem";
import { REGISTRY_ABI } from "./contract";
import { blockRanges, LOG_CHUNK_SIZE } from "./events";
import { withRetry, type RetryOptions } from "./retry";

type LogClient = Pick<PublicClient, "getLogs" | "getBlockNumber">;

function eventItem(name: string) {
  const item = REGISTRY_ABI.find((x) => x.type === "event" && x.name === name);
  if (!item) throw new Error(`Event ${name} is missing from the ABI`);
  return item;
}

/**
 * Reads registry logs in bounded chunks from the deployment block to the latest block.
 * Read-only. Requires the deployment block; without it the caller must show a notice instead.
 */
export async function getRegistryLogs(
  client: LogClient,
  contractAddress: `0x${string}`,
  eventName: "CertificateIssued" | "CertificateRevoked" | "IssuerAdded" | "IssuerRemoved",
  fromBlock: bigint,
  args?: Record<string, unknown>,
  retryOptions?: RetryOptions,
) {
  const latest = await withRetry(() => client.getBlockNumber(), retryOptions);
  const logs: Awaited<ReturnType<LogClient["getLogs"]>> = [];
  for (const range of blockRanges(fromBlock, latest, LOG_CHUNK_SIZE)) {
    // Each chunk is retried on its own, so a rate-limited chunk does not repeat the chunks before it.
    const part = await withRetry(() =>
      client.getLogs({
        address: contractAddress,
        event: eventItem(eventName) as never,
        args: args as never,
        fromBlock: range.fromBlock,
        toBlock: range.toBlock,
      }),
      retryOptions,
    );
    logs.push(...part);
  }
  return logs;
}
