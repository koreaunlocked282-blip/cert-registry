import { describe, expect, it } from "vitest";
import { friendlyError } from "@/lib/errors";

describe("friendly error messages", () => {
  it("maps each custom contract error to a plain sentence", () => {
    expect(friendlyError(new Error("reverted with custom error NotAdmin()"))).toMatch(/Only the registry admin/);
    expect(friendlyError(new Error("NotIssuer"))).toMatch(/not an approved issuer/);
    expect(friendlyError(new Error("AlreadyIssued(0xabc)"))).toMatch(/First registration wins/);
    expect(friendlyError(new Error("NotOriginalIssuer"))).toMatch(/Only the issuer who registered/);
    expect(friendlyError(new Error("AlreadyRevoked"))).toMatch(/Revocation is permanent/);
  });

  it("reports user rejection clearly", () => {
    expect(friendlyError({ code: 4001, message: "User rejected the request." })).toMatch(/rejected the request/);
  });

  it("reports missing test ETH for gas", () => {
    expect(friendlyError(new Error("insufficient funds for gas * price + value"))).toMatch(/no Sepolia test ETH/);
  });

  it("falls back to a generic message and never returns raw RPC text", () => {
    const msg = friendlyError(new Error("request failed https://rpc.example.invalid/SECRETKEY123"));
    expect(msg).toMatch(/could not be completed/);
    expect(msg).not.toContain("SECRETKEY123");
  });

  it("handles non-error values", () => {
    expect(typeof friendlyError(undefined)).toBe("string");
    expect(typeof friendlyError("oops")).toBe("string");
  });
});
