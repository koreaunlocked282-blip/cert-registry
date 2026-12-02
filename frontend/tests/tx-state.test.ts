import { describe, expect, it } from "vitest";
import { IDLE, isBusy, txReducer, type TxState } from "@/lib/tx-state";

const HASH = ("0x" + "cd".repeat(32)) as `0x${string}`;

describe("transaction state machine", () => {
  it("runs the happy path: idle -> awaiting wallet -> pending -> success", () => {
    let s: TxState = txReducer(IDLE, { type: "start", action: "Issue certificate" });
    expect(s.phase).toBe("awaiting-wallet");
    expect(isBusy(s)).toBe(true);
    s = txReducer(s, { type: "submitted", hash: HASH });
    expect(s).toMatchObject({ phase: "pending", hash: HASH });
    s = txReducer(s, { type: "confirmed" });
    expect(s).toMatchObject({ phase: "success", hash: HASH, action: "Issue certificate" });
    expect(isBusy(s)).toBe(false);
  });

  it("a user rejection in the wallet is a friendly failure, and nothing was sent", () => {
    const s = txReducer(txReducer(IDLE, { type: "start", action: "Revoke" }), {
      type: "failed",
      error: { code: 4001, message: "User rejected the request." },
    });
    expect(s.phase).toBe("failed");
    if (s.phase === "failed") expect(s.message).toMatch(/Nothing was sent/);
  });

  it("a revert shows the contract's meaning, not raw RPC text", () => {
    const s = txReducer(txReducer(IDLE, { type: "start", action: "Issue" }), {
      type: "failed",
      error: new Error("execution reverted: AlreadyIssued(0xabc) https://secret-rpc.example.invalid/KEY"),
    });
    if (s.phase === "failed") {
      expect(s.message).toMatch(/already registered/);
      expect(s.message).not.toContain("secret-rpc");
    } else {
      throw new Error("expected failed phase");
    }
  });

  it("ignores events that do not fit the current phase (late callbacks cannot corrupt state)", () => {
    const idle = txReducer(IDLE, { type: "confirmed" });
    expect(idle).toBe(IDLE);
    const awaiting = txReducer(IDLE, { type: "start", action: "X" });
    expect(txReducer(awaiting, { type: "confirmed" })).toBe(awaiting);
  });

  it("does not start a second transaction while one is busy", () => {
    const busy = txReducer(IDLE, { type: "start", action: "First" });
    expect(txReducer(busy, { type: "start", action: "Second" })).toBe(busy);
  });

  it("reset returns to idle from a failure", () => {
    const failed = txReducer(txReducer(IDLE, { type: "start", action: "X" }), { type: "failed", error: "boom" });
    expect(txReducer(failed, { type: "reset" })).toEqual(IDLE);
  });
});
