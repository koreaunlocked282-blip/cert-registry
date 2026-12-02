import { describe, expect, it } from "vitest";
import { parseFrontendConfig } from "@/lib/config";

const ADDR = "0x1234567890abcdef1234567890abcdef12345678";

describe("public configuration", () => {
  it("is unconfigured when no contract address is set (never fakes a result)", () => {
    const cfg = parseFrontendConfig({});
    expect(cfg).toEqual({ state: "unconfigured", missing: ["NEXT_PUBLIC_CONTRACT_ADDRESS"] });
  });

  it("is ready with a valid address and the Sepolia chain ID", () => {
    const cfg = parseFrontendConfig({ NEXT_PUBLIC_CONTRACT_ADDRESS: ADDR, NEXT_PUBLIC_CHAIN_ID: "11155111" });
    expect(cfg.state).toBe("ready");
    if (cfg.state === "ready") {
      expect(cfg.chainId).toBe(11155111);
      expect(cfg.contractAddress).toBe(ADDR);
      expect(cfg.rpcUrl).toBeUndefined();
      expect(cfg.deployBlock).toBeUndefined();
    }
  });

  it("defaults the chain ID to Sepolia when it is left empty", () => {
    expect(parseFrontendConfig({ NEXT_PUBLIC_CONTRACT_ADDRESS: ADDR, NEXT_PUBLIC_CHAIN_ID: "" }).state).toBe("ready");
  });

  it("rejects any other chain ID, including mainnet", () => {
    const cfg = parseFrontendConfig({ NEXT_PUBLIC_CONTRACT_ADDRESS: ADDR, NEXT_PUBLIC_CHAIN_ID: "1" });
    expect(cfg.state).toBe("invalid");
    if (cfg.state === "invalid") expect(cfg.problems[0]?.variable).toBe("NEXT_PUBLIC_CHAIN_ID");
  });

  it("rejects a malformed contract address", () => {
    const cfg = parseFrontendConfig({ NEXT_PUBLIC_CONTRACT_ADDRESS: "0x123" });
    expect(cfg.state).toBe("invalid");
  });

  it("rejects the zero address as a contract address", () => {
    const cfg = parseFrontendConfig({ NEXT_PUBLIC_CONTRACT_ADDRESS: "0x" + "0".repeat(40) });
    expect(cfg.state).toBe("invalid");
  });

  it("rejects a plain http RPC URL", () => {
    const cfg = parseFrontendConfig({ NEXT_PUBLIC_CONTRACT_ADDRESS: ADDR, NEXT_PUBLIC_RPC_URL: "http://rpc.example.invalid" });
    expect(cfg.state).toBe("invalid");
  });

  it("rejects an RPC URL that carries credentials, and does not echo them", () => {
    const secret = "user:SuperSecretPass123";
    const cfg = parseFrontendConfig({
      NEXT_PUBLIC_CONTRACT_ADDRESS: ADDR,
      NEXT_PUBLIC_RPC_URL: `https://${secret}@rpc.example.invalid/`,
    });
    expect(cfg.state).toBe("invalid");
    expect(JSON.stringify(cfg)).not.toContain("SuperSecretPass123");
  });

  it("accepts a public https RPC URL", () => {
    const cfg = parseFrontendConfig({ NEXT_PUBLIC_CONTRACT_ADDRESS: ADDR, NEXT_PUBLIC_RPC_URL: "https://rpc.example.invalid/sepolia" });
    expect(cfg.state).toBe("ready");
    if (cfg.state === "ready") expect(cfg.rpcUrl).toBe("https://rpc.example.invalid/sepolia");
  });

  it("parses the deployment block as a bigint and rejects non-numbers", () => {
    const ok = parseFrontendConfig({ NEXT_PUBLIC_CONTRACT_ADDRESS: ADDR, NEXT_PUBLIC_DEPLOY_BLOCK: "1234567" });
    expect(ok.state === "ready" && ok.deployBlock).toBe(1234567n);
    const bad = parseFrontendConfig({ NEXT_PUBLIC_CONTRACT_ADDRESS: ADDR, NEXT_PUBLIC_DEPLOY_BLOCK: "latest" });
    expect(bad.state).toBe("invalid");
  });
});
