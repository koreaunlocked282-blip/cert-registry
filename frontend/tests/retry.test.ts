import { describe, expect, it } from "vitest";
import { backoffDelay, isTransientRpcError, withRetry } from "@/lib/retry";

describe("isTransientRpcError", () => {
  it("treats public RPC rate limits as transient", () => {
    expect(isTransientRpcError(new Error("Rate limit exceeded. Upgrade your plan at https://example.test"))).toBe(true);
    expect(isTransientRpcError(new Error("HTTP request failed. Status: 429"))).toBe(true);
    expect(isTransientRpcError(new Error("Too Many Requests"))).toBe(true);
  });

  it("finds a transient message inside a wrapped cause", () => {
    const inner = new Error("Rate limit exceeded");
    const wrapped = Object.assign(new Error("HttpRequestError"), { cause: inner });
    expect(isTransientRpcError(wrapped)).toBe(true);
  });

  it("treats timeouts and temporary server errors as transient", () => {
    expect(isTransientRpcError(new Error("request timed out"))).toBe(true);
    expect(isTransientRpcError(new Error("HTTP 503 Service Unavailable"))).toBe(true);
    expect(isTransientRpcError(new Error("fetch failed"))).toBe(true);
  });

  it("does not retry errors that would fail the same way again", () => {
    expect(isTransientRpcError(new Error("Log response size exceeded. Maximum allowed number of requested blocks is 1000"))).toBe(false);
    expect(isTransientRpcError(new Error("execution reverted: Not an issuer"))).toBe(false);
    expect(isTransientRpcError(undefined)).toBe(false);
  });
});

describe("backoffDelay", () => {
  it("doubles from the base delay and never exceeds the cap", () => {
    const half = () => 0.5;
    expect(backoffDelay(1, 500, 8_000, half)).toBe(250);
    expect(backoffDelay(2, 500, 8_000, half)).toBe(500);
    expect(backoffDelay(3, 500, 8_000, half)).toBe(1_000);
    expect(backoffDelay(10, 500, 8_000, half)).toBe(4_000);
    expect(backoffDelay(20, 500, 8_000, () => 0.999999)).toBeLessThanOrEqual(8_000);
  });

  it("applies jitter within [0, delay)", () => {
    expect(backoffDelay(3, 500, 8_000, () => 0)).toBe(0);
    expect(backoffDelay(3, 500, 8_000, () => 0.999)).toBeLessThan(2_000);
  });
});

describe("withRetry", () => {
  const noSleep = async () => {};

  it("returns the value of the first successful attempt without waiting", async () => {
    const waits: number[] = [];
    const result = await withRetry(async () => "ok", { sleep: async (ms) => void waits.push(ms) });
    expect(result).toBe("ok");
    expect(waits).toEqual([]);
  });

  it("retries rate-limited attempts with growing waits, then succeeds", async () => {
    let calls = 0;
    const waits: number[] = [];
    const result = await withRetry(
      async () => {
        calls++;
        if (calls < 3) throw new Error("Rate limit exceeded");
        return 42;
      },
      { random: () => 0.5, sleep: async (ms) => void waits.push(ms) },
    );
    expect(result).toBe(42);
    expect(calls).toBe(3);
    expect(waits).toEqual([1000, 2000]);
  });

  it("stops at once on a non-transient error", async () => {
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls++;
          throw new Error("execution reverted");
        },
        { sleep: noSleep },
      ),
    ).rejects.toThrow("execution reverted");
    expect(calls).toBe(1);
  });

  it("gives up after maxAttempts and rethrows the last error", async () => {
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls++;
          throw new Error(`Rate limit exceeded ${calls}`);
        },
        { maxAttempts: 4, sleep: noSleep },
      ),
    ).rejects.toThrow("Rate limit exceeded 4");
    expect(calls).toBe(4);
  });

  it("makes exactly one attempt when maxAttempts is 1", async () => {
    let calls = 0;
    await expect(
      withRetry(
        async () => {
          calls++;
          throw new Error("Rate limit exceeded");
        },
        { maxAttempts: 1, sleep: noSleep },
      ),
    ).rejects.toThrow();
    expect(calls).toBe(1);
  });
});

describe("default retry budget", () => {
  it("rides out a rate-limit burst of ten failures in a row", async () => {
    let calls = 0;
    const result = await withRetry(
      async () => {
        calls++;
        if (calls <= 10) throw new Error("Rate limit exceeded. Upgrade your plan");
        return "ok";
      },
      { random: () => 0.5, sleep: async () => {} },
    );
    expect(result).toBe("ok");
    expect(calls).toBe(11);
  });
});
