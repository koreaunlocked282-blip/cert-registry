import { describe, expect, it } from "vitest";
import { readAdmin, readCertificate, readIsIssuer, sameAddress } from "@/lib/registry";
import { sha256Hex } from "@/lib/hash";

/**
 * ISOLATED MOCK. These tests replace the RPC client with a fake so the mapping logic can be
 * checked without a network. They never stand in for a real blockchain result, and the UI
 * never uses this mock.
 */
const CONTRACT = "0x2222222222222222222222222222222222222222" as const;
const ISSUER = "0x3333333333333333333333333333333333333333" as const;

function mockClient(response: unknown) {
  const calls: Array<{ functionName: string; args?: unknown[] }> = [];
  return {
    calls,
    client: {
      readContract: async (req: { functionName: string; args?: unknown[] }) => {
        calls.push({ functionName: req.functionName, args: req.args });
        return response;
      },
    },
  };
}

describe("registry reads (mocked RPC, isolated)", () => {
  it("calls verify(bytes32) and maps a registered, valid certificate", async () => {
    const fp = await sha256Hex(new TextEncoder().encode("doc"));
    const { client, calls } = mockClient([1, ISSUER, 1_700_000_000n, 0n]);
    const rec = await readCertificate(client as never, CONTRACT, fp);
    expect(calls[0]).toEqual({ functionName: "verify", args: [fp] });
    expect(rec.state).toBe("valid");
  });

  it("maps an unknown hash to NOT FOUND", async () => {
    const fp = await sha256Hex(new TextEncoder().encode("other"));
    const { client } = mockClient([0, "0x0000000000000000000000000000000000000000", 0n, 0n]);
    expect((await readCertificate(client as never, CONTRACT, fp)).state).toBe("not_found");
  });

  it("reads admin() and isIssuer(account) with the right function names", async () => {
    const a = mockClient(ISSUER);
    expect(await readAdmin(a.client as never, CONTRACT)).toBe(ISSUER);
    expect(a.calls[0]?.functionName).toBe("admin");

    const b = mockClient(true);
    expect(await readIsIssuer(b.client as never, CONTRACT, ISSUER)).toBe(true);
    expect(b.calls[0]).toEqual({ functionName: "isIssuer", args: [ISSUER] });
  });

  it("compares addresses case-insensitively and rejects missing values", () => {
    expect(sameAddress("0xABCDef0000000000000000000000000000000000", "0xabcdef0000000000000000000000000000000000")).toBe(true);
    expect(sameAddress(undefined, ISSUER)).toBe(false);
    expect(sameAddress(ISSUER, undefined)).toBe(false);
  });
});
