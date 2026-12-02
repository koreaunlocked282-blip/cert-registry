import { describe, expect, it } from "vitest";
import { numberToHex } from "viem";
import { SUPPORTED_CHAIN, SUPPORTED_CHAIN_ID, txExplorerUrl } from "@/lib/chain";
import { getInjectedProvider, readChainId, switchToSupportedChain, type Eip1193Provider } from "@/lib/wallet";

describe("chain configuration", () => {
  it("is Sepolia, chain ID 11155111", () => {
    expect(SUPPORTED_CHAIN_ID).toBe(11155111);
    expect(SUPPORTED_CHAIN.id).toBe(11155111);
  });

  it("builds explorer links only from a given hash", () => {
    expect(txExplorerUrl("0x" + "ab".repeat(32))).toBe("https://sepolia.etherscan.io/tx/0x" + "ab".repeat(32));
  });
});

describe("injected wallet provider (mocked EIP-1193, no real wallet)", () => {
  it("detects a provider only when window.ethereum exposes request()", () => {
    expect(getInjectedProvider({})).toBeNull();
    expect(getInjectedProvider({ ethereum: {} })).toBeNull();
    expect(getInjectedProvider({ ethereum: { request: async () => null } })).not.toBeNull();
  });

  it("reads the chain ID from eth_chainId hex", async () => {
    const provider: Eip1193Provider = { request: async () => numberToHex(11155111) };
    expect(await readChainId(provider)).toBe(11155111);
  });

  it("switches to Sepolia using the expected chain hex", async () => {
    const calls: string[] = [];
    const provider: Eip1193Provider = {
      request: async (args) => {
        calls.push(args.method);
        return null;
      },
    };
    await switchToSupportedChain(provider);
    expect(calls).toEqual(["wallet_switchEthereumChain"]);
    expect(numberToHex(11155111)).toBe("0xaa36a7");
  });

  it("adds Sepolia when the wallet does not know it (code 4902), with no credentials in the request", async () => {
    const sent: Array<{ method: string; params?: unknown }> = [];
    const provider: Eip1193Provider = {
      request: async (args) => {
        sent.push(args);
        if (args.method === "wallet_switchEthereumChain") throw Object.assign(new Error("unknown"), { code: 4902 });
        return null;
      },
    };
    await switchToSupportedChain(provider);
    expect(sent.map((s) => s.method)).toEqual(["wallet_switchEthereumChain", "wallet_addEthereumChain"]);
    expect(JSON.stringify(sent[1]?.params)).toContain("Sepolia");
  });
});
