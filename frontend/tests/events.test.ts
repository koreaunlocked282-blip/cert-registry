import { describe, expect, it } from "vitest";
import { blockRanges, LOG_CHUNK_SIZE } from "@/lib/events";

describe("bounded block ranges for log queries", () => {
  it("uses a chunk size the public Sepolia endpoints accept (at most 1,000 blocks)", () => {
    expect(LOG_CHUNK_SIZE).toBe(1_000n);
  });

  it("splits a real deployment-to-head span into chunks of at most 1,000 blocks", () => {
    const ranges = blockRanges(12_267_875n, 12_283_222n, LOG_CHUNK_SIZE);
    for (const r of ranges) {
      expect(r.toBlock - r.fromBlock + 1n <= 1_000n).toBe(true);
    }
    expect(ranges[0]?.fromBlock).toBe(12_267_875n);
    expect(ranges.at(-1)?.toBlock).toBe(12_283_222n);
  });

  it("covers the whole span with no gaps and no overlaps", () => {
    const ranges = blockRanges(100n, 25_123n, 10_000n);
    expect(ranges[0]?.fromBlock).toBe(100n);
    expect(ranges.at(-1)?.toBlock).toBe(25_123n);
    for (let i = 1; i < ranges.length; i++) {
      expect(ranges[i]!.fromBlock).toBe(ranges[i - 1]!.toBlock + 1n);
    }
  });

  it("never exceeds the chunk size", () => {
    for (const r of blockRanges(0n, 123_456n, LOG_CHUNK_SIZE)) {
      expect(r.toBlock - r.fromBlock + 1n <= LOG_CHUNK_SIZE).toBe(true);
    }
  });

  it("returns nothing when the start is after the end", () => {
    expect(blockRanges(50n, 10n, 100n)).toEqual([]);
  });

  it("returns one range for a single-block span", () => {
    expect(blockRanges(7n, 7n, 10n)).toEqual([{ fromBlock: 7n, toBlock: 7n }]);
  });

  it("rejects a non-positive chunk size", () => {
    expect(() => blockRanges(0n, 10n, 0n)).toThrow();
  });
});
