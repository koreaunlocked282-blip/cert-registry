import { describe, expect, it } from "vitest";
import { buildAddressWrite, buildHashWrite } from "@/lib/writes";

const ADDR = "0x6666666666666666666666666666666666666666";

describe("write argument validation", () => {
  it("accepts a valid issuer address", () => {
    expect(buildAddressWrite("addIssuer", ADDR)).toEqual({ ok: true, write: { functionName: "addIssuer", args: [ADDR] } });
  });

  it("rejects malformed and zero addresses before any transaction is prepared", () => {
    expect(buildAddressWrite("addIssuer", "0x123").ok).toBe(false);
    const zero = buildAddressWrite("removeIssuer", "0x" + "0".repeat(40));
    expect(zero.ok).toBe(false);
    if (!zero.ok) expect(zero.message).toMatch(/zero address/);
  });

  it("accepts a valid fingerprint for issue and revoke", () => {
    const fp = "0x" + "ab".repeat(32);
    expect(buildHashWrite("issue", fp)).toEqual({ ok: true, write: { functionName: "issue", args: [fp] } });
    expect(buildHashWrite("revoke", fp).ok).toBe(true);
  });

  it("rejects the zero fingerprint and malformed fingerprints", () => {
    expect(buildHashWrite("issue", "0x" + "0".repeat(64)).ok).toBe(false);
    expect(buildHashWrite("revoke", "0xzz").ok).toBe(false);
  });
});
