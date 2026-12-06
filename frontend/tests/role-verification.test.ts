import { describe, expect, it } from "vitest";
import { gateWrite, ROLE_VERIFY_MESSAGE, type GateInput } from "@/lib/guards";
import { parseFrontendConfig } from "@/lib/config";
import { readAdmin, readIsIssuer } from "@/lib/registry";

const ADDR = "0x1234567890abcdef1234567890abcdef12345678";
const ready = parseFrontendConfig({ NEXT_PUBLIC_CONTRACT_ADDRESS: ADDR });
const ME = "0x4444444444444444444444444444444444444444";
const NO_WAIT = { sleep: async () => {}, random: () => 0 };

function gate(overrides: Partial<GateInput>): ReturnType<typeof gateWrite> {
  return gateWrite({ config: ready, account: ME, chainId: 11155111, requiredAccount: undefined, isIssuer: undefined, role: "admin", ...overrides });
}

/** A client whose first `failures` calls are rate-limited, then returns `value`. */
function flakyClient(failures: number, value: unknown, message = "Rate limit exceeded") {
  let calls = 0;
  return {
    calls: () => calls,
    client: {
      async readContract() {
        calls++;
        if (calls <= failures) throw new Error(message);
        return value;
      },
    } as never,
  };
}

describe("readAdmin and readIsIssuer retry transient failures", () => {
  it("returns the admin after rate-limited attempts", async () => {
    const { client, calls } = flakyClient(3, ME);
    expect(await readAdmin(client, ADDR, NO_WAIT)).toBe(ME);
    expect(calls()).toBe(4);
  });

  it("returns the issuer status after rate-limited attempts", async () => {
    const { client } = flakyClient(2, true);
    expect(await readIsIssuer(client, ADDR, ME, NO_WAIT)).toBe(true);
  });

  it("throws when the admin cannot be read, so the UI can show a verification error", async () => {
    const { client } = flakyClient(1000, ME);
    await expect(readAdmin(client, ADDR, { ...NO_WAIT, maxAttempts: 3 })).rejects.toThrow("Rate limit exceeded");
  });

  it("does not retry a non-transient error", async () => {
    const { client, calls } = flakyClient(1000, ME, "execution reverted");
    await expect(readAdmin(client, ADDR, NO_WAIT)).rejects.toThrow("execution reverted");
    expect(calls()).toBe(1);
  });
});

describe("a failed role read never looks like a 'no'", () => {
  it("blocks admin writes with the verification message when the admin read failed", () => {
    const g = gate({ roleError: true, requiredAccount: undefined });
    expect(g).toMatchObject({ allowed: false, reason: "role-unverified" });
    if (!g.allowed) expect(g.message).toBe(ROLE_VERIFY_MESSAGE);
  });

  it("does not report 'not authorized' for a failed admin read, even with a different admin address", () => {
    const g = gate({ roleError: true, requiredAccount: "0x9999999999999999999999999999999999999999" });
    expect(g).toMatchObject({ reason: "role-unverified" });
  });

  it("blocks issuer writes with the verification message when the issuer read failed", () => {
    const g = gate({ role: "issuer", requiredAccount: undefined, isIssuer: undefined, roleError: true });
    expect(g).toMatchObject({ allowed: false, reason: "role-unverified" });
  });

  it("allows the admin write only after the admin is verified", () => {
    expect(gate({ requiredAccount: ME })).toMatchObject({ allowed: true });
    expect(gate({ requiredAccount: undefined })).toMatchObject({ allowed: false, reason: "checking-permission" });
    expect(gate({ requiredAccount: "0x9999999999999999999999999999999999999999" })).toMatchObject({ reason: "not-authorized" });
  });
});
