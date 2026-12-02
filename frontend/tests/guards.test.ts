import { describe, expect, it } from "vitest";
import { gateWrite, type GateInput } from "@/lib/guards";
import { parseFrontendConfig } from "@/lib/config";

const ADDR = "0x1234567890abcdef1234567890abcdef12345678";
const ready = parseFrontendConfig({ NEXT_PUBLIC_CONTRACT_ADDRESS: ADDR });
const unconfigured = parseFrontendConfig({});
const ME = "0x4444444444444444444444444444444444444444";
const OTHER = "0x5555555555555555555555555555555555555555";

function base(overrides: Partial<GateInput> = {}): GateInput {
  return { config: ready, account: ME, chainId: 11155111, requiredAccount: ME, isIssuer: true, role: "admin", ...overrides };
}

describe("write gate (UX gate; the contract is the real authority)", () => {
  it("blocks every write while the contract is not configured", () => {
    const gate = gateWrite(base({ config: unconfigured }));
    expect(gate).toMatchObject({ allowed: false, reason: "not-configured" });
  });

  it("blocks when no wallet is connected", () => {
    expect(gateWrite(base({ account: undefined }))).toMatchObject({ allowed: false, reason: "wallet-missing" });
  });

  it("blocks on the wrong network and gives a clear message", () => {
    const gate = gateWrite(base({ chainId: 1 }));
    expect(gate).toMatchObject({ allowed: false, reason: "wrong-network" });
    if (!gate.allowed) expect(gate.message).toMatch(/Switch your wallet to Sepolia/);
  });

  it("admin: blocks a non-admin wallet", () => {
    expect(gateWrite(base({ account: OTHER }))).toMatchObject({ allowed: false, reason: "not-authorized" });
  });

  it("admin: waits while admin() is still being read", () => {
    expect(gateWrite(base({ requiredAccount: undefined }))).toMatchObject({ allowed: false, reason: "checking-permission" });
  });

  it("admin: allows the matching admin account on Sepolia", () => {
    expect(gateWrite(base())).toEqual({ allowed: true });
  });

  it("issuer: blocks an account that is not approved on-chain", () => {
    expect(gateWrite(base({ role: "issuer", isIssuer: false }))).toMatchObject({ allowed: false, reason: "not-authorized" });
  });

  it("issuer: waits while isIssuer() is still being read", () => {
    expect(gateWrite(base({ role: "issuer", isIssuer: undefined }))).toMatchObject({ allowed: false, reason: "checking-permission" });
  });

  it("issuer: allows an approved issuer on Sepolia", () => {
    expect(gateWrite(base({ role: "issuer", isIssuer: true }))).toEqual({ allowed: true });
  });

  it("an invalid configuration blocks writes too", () => {
    const invalid = parseFrontendConfig({ NEXT_PUBLIC_CONTRACT_ADDRESS: "0x12" });
    expect(gateWrite(base({ config: invalid }))).toMatchObject({ allowed: false, reason: "invalid-config" });
  });
});
