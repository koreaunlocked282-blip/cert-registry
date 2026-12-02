import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { REGISTRY_ABI } from "@/lib/contract";

/**
 * Explicit expected surface, written from contracts/contracts/ICertificateRegistry.sol and
 * CertificateRegistry.sol. These literals are the independent reference: if the frontend ABI
 * or the compiled artifact drifts from the Solidity interface, these tests fail.
 */
type Param = { name: string; type: string; indexed?: boolean };
type Item = {
  type: string;
  name?: string;
  inputs?: Param[];
  outputs?: Param[];
  stateMutability?: string;
};

const abi = REGISTRY_ABI as unknown as Item[];
const find = (type: string, name: string) => abi.find((x) => x.type === type && x.name === name);
const p = (name: string, type: string, indexed?: boolean): Param =>
  indexed === undefined ? { name, type } : { name, type, indexed };
// The artifact also carries internalType; compare name, type, indexed and order, and ignore extra keys.
const expectParams = (actual: Param[] | undefined, expected: Param[]) => {
  expect(actual ?? []).toHaveLength(expected.length);
  expected.forEach((e, i) => expect(actual?.[i]).toMatchObject(e));
};

describe("ABI surface matches ICertificateRegistry.sol", () => {
  it("admin() is a view returning address", () => {
    expect(find("function", "admin")).toMatchObject({
      inputs: [],
      outputs: [p("", "address")],
      stateMutability: "view",
    });
  });

  it("addIssuer(address) and removeIssuer(address) are nonpayable", () => {
    expect(find("function", "addIssuer")).toMatchObject({ inputs: [p("issuer", "address")], stateMutability: "nonpayable" });
    expect(find("function", "removeIssuer")).toMatchObject({ inputs: [p("issuer", "address")], stateMutability: "nonpayable" });
  });

  it("issue(bytes32) and revoke(bytes32) are nonpayable", () => {
    expect(find("function", "issue")).toMatchObject({ inputs: [p("certificateHash", "bytes32")], stateMutability: "nonpayable" });
    expect(find("function", "revoke")).toMatchObject({ inputs: [p("certificateHash", "bytes32")], stateMutability: "nonpayable" });
  });

  it("verify(bytes32) is a view returning (uint8 status, address issuer, uint64 issuedAt, uint64 revokedAt) in that order", () => {
    expect(find("function", "verify")).toMatchObject({
      inputs: [p("certificateHash", "bytes32")],
      outputs: [p("status", "uint8"), p("issuer", "address"), p("issuedAt", "uint64"), p("revokedAt", "uint64")],
      stateMutability: "view",
    });
  });

  it("isIssuer(address) is a view returning bool", () => {
    expect(find("function", "isIssuer")).toMatchObject({
      inputs: [p("account", "address")],
      outputs: [p("", "bool")],
      stateMutability: "view",
    });
  });

  it("events: names, argument order, types and indexing", () => {
    expectParams(find("event", "IssuerAdded")?.inputs, [p("issuer", "address", true), p("by", "address", true)]);
    expectParams(find("event", "IssuerRemoved")?.inputs, [p("issuer", "address", true), p("by", "address", true)]);
    expectParams(find("event", "CertificateIssued")?.inputs, [
      p("certificateHash", "bytes32", true),
      p("issuer", "address", true),
      p("issuedAt", "uint64", false),
    ]);
    expectParams(find("event", "CertificateRevoked")?.inputs, [
      p("certificateHash", "bytes32", true),
      p("issuer", "address", true),
      p("revokedAt", "uint64", false),
    ]);
  });

  it("custom errors: all ten required errors with exact argument types", () => {
    const expected: Record<string, Param[]> = {
      NotAdmin: [],
      NotIssuer: [],
      AlreadyIssued: [p("certificateHash", "bytes32")],
      NotFound: [p("certificateHash", "bytes32")],
      NotOriginalIssuer: [],
      AlreadyRevoked: [p("certificateHash", "bytes32")],
      InvalidAddress: [],
      InvalidHash: [],
      IssuerAlreadyApproved: [p("issuer", "address")],
      IssuerNotApproved: [p("issuer", "address")],
    };
    const errors = abi.filter((x) => x.type === "error");
    expect(errors.map((e) => e.name).sort()).toEqual(Object.keys(expected).sort());
    for (const [name, inputs] of Object.entries(expected)) {
      expectParams(find("error", name)?.inputs, inputs);
    }
  });
});

describe("frontend ABI equals the compiled artifact (drift guard)", () => {
  const root = path.resolve(__dirname, "../..");
  const artifact = path.join(root, "contracts/artifacts/contracts/CertificateRegistry.sol/CertificateRegistry.json");
  const buildInfoDir = path.join(root, "contracts/artifacts/build-info");

  it("artifact exists (run `npx hardhat compile` in contracts/ if this fails)", () => {
    expect(existsSync(artifact)).toBe(true);
  });

  it("frontend ABI is identical to the artifact ABI", () => {
    const compiled = JSON.parse(readFileSync(artifact, "utf8")) as { abi: unknown };
    expect(REGISTRY_ABI).toEqual(compiled.abi);
  });

  it("the artifact was compiled from the current Solidity source (stale-artifact guard)", () => {
    const files = readdirSync(buildInfoDir).filter((f) => f.endsWith(".json"));
    expect(files.length).toBeGreaterThan(0);
    const sources = files
      .map((f) => JSON.parse(readFileSync(path.join(buildInfoDir, f), "utf8")) as { input: { sources: Record<string, { content: string }> } })
      .map((b) => b.input.sources);
    for (const rel of ["contracts/CertificateRegistry.sol", "contracts/ICertificateRegistry.sol"]) {
      // rel is relative to the Hardhat project root, which is ./contracts
      const onDisk = readFileSync(path.join(root, "contracts", rel), "utf8");
      const matched = sources.some((s) => s[rel]?.content === onDisk);
      expect(matched, `${rel} on disk does not match any compiled build-info`).toBe(true);
    }
  });
});
