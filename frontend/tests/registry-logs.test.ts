import { describe, expect, it } from "vitest";
import { getRegistryLogs } from "@/lib/registry-logs";

const CONTRACT = "0xa3071b63B55E62f6e7B345a02CcC8A58D30329df" as const;
const NO_WAIT = { sleep: async () => {}, random: () => 0 };

type Call = { fromBlock: bigint; toBlock: bigint };

/** A fake public client that behaves like the Sepolia endpoint: it refuses ranges over 1,000 blocks. */
function fakeClient(opts: { latest: bigint; failGetLogsOnce?: string; failGetBlockOnce?: string; hardError?: string }) {
  const getLogsCalls: Call[] = [];
  let getLogsFailed = false;
  let blockFailed = false;
  return {
    getLogsCalls,
    client: {
      async getBlockNumber() {
        if (opts.failGetBlockOnce && !blockFailed) {
          blockFailed = true;
          throw new Error(opts.failGetBlockOnce);
        }
        return opts.latest;
      },
      async getLogs(params: { fromBlock: bigint; toBlock: bigint }) {
        getLogsCalls.push({ fromBlock: params.fromBlock, toBlock: params.toBlock });
        if (opts.hardError) throw new Error(opts.hardError);
        if (params.toBlock - params.fromBlock + 1n > 1_000n) {
          throw new Error("Log response size exceeded. Maximum allowed number of requested blocks is 1000");
        }
        if (opts.failGetLogsOnce && !getLogsFailed) {
          getLogsFailed = true;
          throw new Error(opts.failGetLogsOnce);
        }
        return [{ blockNumber: params.fromBlock, args: {} }];
      },
    } as never,
  };
}

describe("getRegistryLogs", () => {
  it("never asks the endpoint for more than 1,000 blocks at a time, and covers the span", async () => {
    const { client, getLogsCalls } = fakeClient({ latest: 12_283_222n });
    const logs = await getRegistryLogs(client as never, CONTRACT, "IssuerAdded", 12_267_875n, undefined, NO_WAIT);
    expect(getLogsCalls.length).toBe(16);
    for (const c of getLogsCalls) expect(c.toBlock - c.fromBlock + 1n <= 1_000n).toBe(true);
    expect(getLogsCalls[0]?.fromBlock).toBe(12_267_875n);
    expect(getLogsCalls.at(-1)?.toBlock).toBe(12_283_222n);
    expect(logs.length).toBe(16);
  });

  it("retries a rate-limited chunk and keeps the logs from every chunk", async () => {
    const { client, getLogsCalls } = fakeClient({ latest: 2_500n, failGetLogsOnce: "Rate limit exceeded" });
    const logs = await getRegistryLogs(client as never, CONTRACT, "IssuerAdded", 1_000n, undefined, NO_WAIT);
    // Two chunks (1000-1999, 2000-2500); the first request fails once and is retried: 3 requests in total.
    expect(getLogsCalls.length).toBe(3);
    expect(logs.length).toBe(2);
  });

  it("retries a rate-limited head-block read", async () => {
    const { client } = fakeClient({ latest: 1_500n, failGetBlockOnce: "Rate limit exceeded" });
    const logs = await getRegistryLogs(client as never, CONTRACT, "IssuerRemoved", 1_000n, undefined, NO_WAIT);
    expect(logs.length).toBe(1);
  });

  it("does not retry a non-transient error", async () => {
    const { client, getLogsCalls } = fakeClient({ latest: 1_500n, hardError: "invalid params" });
    await expect(getRegistryLogs(client as never, CONTRACT, "IssuerAdded", 1_000n, undefined, NO_WAIT)).rejects.toThrow(
      "invalid params",
    );
    expect(getLogsCalls.length).toBe(1);
  });

  it("returns an empty list when the span holds no events", async () => {
    const { client } = fakeClient({ latest: 1_500n });
    const emptyClient = { ...(client as object), getLogs: async () => [] } as never;
    expect(await getRegistryLogs(emptyClient, CONTRACT, "IssuerAdded", 1_000n, undefined, NO_WAIT)).toEqual([]);
  });
});
