/**
 * Splits an inclusive block span into bounded ranges, so public RPC providers that limit
 * log queries accept every request. Pure.
 */
export type BlockRange = { fromBlock: bigint; toBlock: bigint };

export function blockRanges(fromBlock: bigint, toBlock: bigint, chunkSize: bigint): BlockRange[] {
  if (chunkSize <= 0n) throw new Error("chunkSize must be positive");
  if (toBlock < fromBlock) return [];
  const ranges: BlockRange[] = [];
  for (let start = fromBlock; start <= toBlock; start += chunkSize) {
    const end = start + chunkSize - 1n;
    ranges.push({ fromBlock: start, toBlock: end < toBlock ? end : toBlock });
  }
  return ranges;
}

/** Block range size per log query. Conservative, so common public endpoints accept it. */
export const LOG_CHUNK_SIZE = 10_000n;
