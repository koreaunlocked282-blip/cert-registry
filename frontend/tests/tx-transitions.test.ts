import { describe, expect, it } from "vitest";
import { IDLE, txReducer } from "@/lib/tx-state";
import { gateWrite } from "@/lib/guards";
import { parseFrontendConfig } from "@/lib/config";

const HASH = ("0x" + "cd".repeat(32)) as `0x${string}`;
const ADDR = "0x1234567890abcdef1234567890abcdef12345678";
const ready = parseFrontendConfig({ NEXT_PUBLIC_CONTRACT_ADDRESS: ADDR });

describe("gate refusals are shown as written, and never dropped", () => {
  it("a blocked attempt from idle shows the gate message (not a generic error)", () => {
    const gate = gateWrite({ config: ready, account: undefined, chainId: 11155111, requiredAccount: undefined, isIssuer: undefined, role: "issuer" });
    expect(gate.allowed).toBe(false);
    if (gate.allowed) return;
    const s = txReducer(IDLE, { type: "blocked", action: "Issue certificate", message: gate.message });
    expect(s).toEqual({ phase: "failed", action: "Issue certificate", message: gate.message });
  });

  it("a blocked event does not overwrite a transaction that is already in flight", () => {
    const busy = txReducer(IDLE, { type: "start", action: "Issue" });
    expect(txReducer(busy, { type: "blocked", action: "Revoke", message: "x" })).toBe(busy);
  });
});

describe("on-chain revert is a distinct, clear outcome", () => {
  it("reverted after submission keeps the hash so the explorer link can be shown", () => {
    let s = txReducer(IDLE, { type: "start", action: "Revoke" });
    s = txReducer(s, { type: "submitted", hash: HASH });
    s = txReducer(s, { type: "reverted" });
    expect(s.phase).toBe("failed");
    if (s.phase === "failed") {
      expect(s.hash).toBe(HASH);
      expect(s.message).toMatch(/nothing was registered or revoked/);
    }
  });

  it("reverted before submission is ignored (cannot happen out of order)", () => {
    const s = txReducer(IDLE, { type: "start", action: "Revoke" });
    expect(txReducer(s, { type: "reverted" })).toBe(s);
  });
});
