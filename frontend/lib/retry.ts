/**
 * Retry with exponential backoff for read requests to a public RPC endpoint.
 *
 * Only transient failures are retried (rate limits, timeouts, temporary server or network errors).
 * Any other error is thrown at once, because retrying it would fail the same way again.
 * Pure apart from the injected sleep and random functions, so it is testable without timers.
 */

export type RetryOptions = {
  /** Total attempts, including the first one. */
  maxAttempts?: number;
  /** Delay before the second attempt, in milliseconds. Doubles for each further attempt. */
  baseDelayMs?: number;
  /** Upper bound for any single delay, in milliseconds. */
  maxDelayMs?: number;
  /** Returns a number in [0, 1). Used for jitter. */
  random?: () => number;
  /** Waits for the given number of milliseconds. */
  sleep?: (ms: number) => Promise<void>;
  /** Decides whether an error should be retried. */
  isRetryable?: (error: unknown) => boolean;
};

// The public Sepolia endpoint enforces a request quota that refills slowly. The budget covers
// up to about two minutes of waiting in the worst case (jittered, so typically about half).
export const DEFAULT_RETRY: Required<Omit<RetryOptions, "random" | "sleep" | "isRetryable">> = {
  maxAttempts: 12,
  baseDelayMs: 2_000,
  maxDelayMs: 15_000,
};

const TRANSIENT_PATTERN =
  /rate limit|too many requests|\b429\b|temporarily unavailable|\b50[234]\b|timed? ?out|timeout|network|fetch failed|econnreset|socket hang up/i;

/** Collects the readable messages of an error and its causes, so wrapped RPC errors are checked too. */
function errorText(error: unknown, depth = 0): string {
  if (depth > 4 || error === null || error === undefined) return "";
  if (typeof error === "string") return error;
  if (typeof error !== "object") return String(error);
  const e = error as { message?: unknown; shortMessage?: unknown; details?: unknown; cause?: unknown };
  const parts = [e.message, e.shortMessage, e.details].filter((p): p is string => typeof p === "string");
  if (e.cause !== undefined) parts.push(errorText(e.cause, depth + 1));
  return parts.join(" | ");
}

/** True for failures that may succeed if the same request is sent again later. */
export function isTransientRpcError(error: unknown): boolean {
  return TRANSIENT_PATTERN.test(errorText(error));
}

/**
 * Delay before the next attempt. `attempt` is the attempt that just failed (1-based).
 * Exponential growth, capped, with full jitter so retries from several readers do not line up.
 */
export function backoffDelay(attempt: number, baseDelayMs: number, maxDelayMs: number, random: () => number): number {
  const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1));
  return Math.floor(random() * exponential);
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function withRetry<T>(operation: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_RETRY.maxAttempts);
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_RETRY.baseDelayMs;
  const maxDelayMs = options.maxDelayMs ?? DEFAULT_RETRY.maxDelayMs;
  const random = options.random ?? Math.random;
  const sleep = options.sleep ?? defaultSleep;
  const isRetryable = options.isRetryable ?? isTransientRpcError;

  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= maxAttempts || !isRetryable(error)) throw error;
      await sleep(backoffDelay(attempt, baseDelayMs, maxDelayMs, random));
    }
  }
}
