import { describe, expect, it } from "vitest";
import { IDLE, txReducer, type TxState, type TxEvent } from "@/lib/tx-state";
import { runRegistryWrite } from "@/lib/write-flow";
import type { WriteGate } from "@/lib/guards";

/**
 * Drives the real write sequence and the real reducer with fake wallet/RPC functions.
 * These are isolated mocks: no network, no wallet, no chain.
 */
const HASH = ("0x" + "cd".repeat(32)) as `0x${string}`;
const ALLOWED: WriteGate = { allowed: true };

async function run(
  gate: WriteGate,
  fns: {
    writeContract?: () => Promise<`0x${string}`>;
    waitForReceipt?: (h: `0x${string}`) => Promise<{ status: "success" | "reverted" }>;
  },
) {
  let state: TxState = IDLE;
  const calls = { write: 0, receipt: 0 };
  const dispatch = (e: TxEvent) => {
    state = txReducer(state, e);
  };
  await runRegistryWrite("Revoke certificate", {
    gate,
    writeContract: async () => {
      calls.write++;
      return (fns.writeContract ?? (async () => HASH))();
    },
    waitForReceipt: async (h) => {
      calls.receipt++;
      return (fns.waitForReceipt ?? (async () => ({ status: "success" as const })))(h);
    },
    dispatch,
  });
  return { state, calls };
}

describe("BUG 1: gate messages are preserved, not replaced by a generic error", () => {
  it("the exact gate message reaches the state", async () => {
    const gate: WriteGate = { allowed: false, reason: "wrong-network", message: "Switch your wallet to Sepolia to continue." };
    const { state } = await run(gate, {});
    expect(state).toEqual({ phase: "failed", action: "Revoke certificate", message: "Switch your wallet to Sepolia to continue." });
  });
});

describe("BUG 2: a blocked attempt from idle enters a failed state and sends nothing", () => {
  it("is recorded as failed (not silently dropped) and never calls the wallet", async () => {
    const gate: WriteGate = { allowed: false, reason: "not-authorized", message: "This wallet is not an approved issuer." };
    const { state, calls } = await run(gate, {});
    expect(state.phase).toBe("failed");
    expect(calls).toEqual({ write: 0, receipt: 0 });
  });
});

describe("BUG 3: a receipt failure after submission keeps the hash and does not claim failure", () => {
  it("ends in pending with the hash and statusUnknown, never failed", async () => {
    const { state, calls } = await run(ALLOWED, {
      waitForReceipt: async () => {
        throw new Error("RPC timeout https://rpc.example.invalid/KEY");
      },
    });
    expect(calls.write).toBe(1);
    expect(state).toMatchObject({ phase: "pending", hash: HASH, statusUnknown: true });
    expect(state.phase).not.toBe("failed");
  });

  it("the RPC error text is not shown anywhere in the state", async () => {
    const { state } = await run(ALLOWED, {
      waitForReceipt: async () => {
        throw new Error("secret-endpoint.example.invalid");
      },
    });
    expect(JSON.stringify(state)).not.toContain("secret-endpoint");
  });
});

describe("BUG 4: a reverted transaction shows an accurate revert outcome", () => {
  it("reports that nothing was registered or revoked, and keeps the hash for the explorer link", async () => {
    const { state } = await run(ALLOWED, { waitForReceipt: async () => ({ status: "reverted" as const }) });
    expect(state.phase).toBe("failed");
    if (state.phase === "failed") {
      expect(state.hash).toBe(HASH);
      expect(state.message).toMatch(/mined but the contract rejected it/);
      expect(state.message).toMatch(/nothing was registered or revoked/);
    }
  });
});

describe("happy path and pre-send failures", () => {
  it("confirmed on success", async () => {
    const { state } = await run(ALLOWED, {});
    expect(state).toEqual({ phase: "success", action: "Revoke certificate", hash: HASH });
  });

  it("a user rejection before sending is a friendly failure and nothing is submitted", async () => {
    const { state, calls } = await run(ALLOWED, {
      writeContract: async () => {
        throw Object.assign(new Error("User rejected the request."), { code: 4001 });
      },
    });
    expect(calls.receipt).toBe(0);
    expect(state.phase).toBe("failed");
    if (state.phase === "failed") expect(state.message).toMatch(/Nothing was sent/);
  });
});
