import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { REGISTRY_ABI } from "@/lib/contract";

/**
 * Drift check: the frontend ABI must equal the compiled contract ABI.
 * Runs when the contracts folder has been compiled (artifacts present).
 */
const artifactPath = path.resolve(__dirname, "../../contracts/artifacts/contracts/CertificateRegistry.sol/CertificateRegistry.json");

describe("contract ABI integration", () => {
  it("exposes the functions the frontend calls", () => {
    const fns = (REGISTRY_ABI as unknown as Array<{ type: string; name?: string }>)
      .filter((x) => x.type === "function")
      .map((x) => x.name);
    for (const name of ["addIssuer", "removeIssuer", "issue", "revoke", "verify", "isIssuer", "admin"]) {
      expect(fns).toContain(name);
    }
  });

  it("matches the compiled contract ABI exactly (no drift)", () => {
    if (!existsSync(artifactPath)) {
      throw new Error("Compiled artifact missing. Run `npx hardhat compile` in contracts/ before this test.");
    }
    const artifact = JSON.parse(readFileSync(artifactPath, "utf8")) as { abi: unknown };
    expect(REGISTRY_ABI).toEqual(artifact.abi);
  });
});
