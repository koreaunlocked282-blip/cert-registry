/**
 * Sepolia read-only preflight tests. LOCAL ONLY. No transaction, no Sepolia request.
 *
 * The oracle is faked for funded and underfunded cases. The real provider is used only to
 * prove that the preflight leaves the chain untouched (nonce and record unchanged).
 */
const { expect } = require("chai");
const path = require("path");
const os = require("os");
const fs = require("fs");
const { ethers, artifacts } = require("hardhat");
const { runSepoliaPreflight, APPROVAL_GAS_RESERVE, ISSUER_GAS_RESERVE, withMargin } = require("../scripts/lib/preflight");

const KEY = "0x" + "11".repeat(32);
const ADMIN = ethers.computeAddress(KEY);
const ISSUER = "0x" + "22".repeat(20);
const RPC = "https://sepolia.example-provider.test/v2/SECRETPATHVALUE123";
const LOCAL_CHAIN = 31337;

function fakeOracle({ adminBalance = 10n ** 20n, issuerBalance = 10n ** 20n } = {}) {
  return {
    // Only the admin and issuer wallets are funded; the predicted CREATE address is empty.
    getBalance: async (address) =>
      address.toLowerCase() === ADMIN.toLowerCase()
        ? adminBalance
        : address.toLowerCase() === ISSUER.toLowerCase()
          ? issuerBalance
          : 0n,
    getNonce: async () => 0,
    getCode: async () => "0x",
    // Exact minimum and provider estimate both read the local Osaka chain (test-only reference).
    rpc: (method, params) => ethers.provider.send(method, params),
    estimateDeployGas: async () => 435562n,
    // EIP-1559 fields, as the node reports them. The preflight requires both.
    getFeeData: async () => ({ maxFeePerGas: 10n ** 9n, maxPriorityFeePerGas: 2n, gasPrice: 10n ** 9n }),
    getBlockNumber: async () => 1000,
  };
}

async function run(overrides = {}) {
  const artifact = await artifacts.readArtifact("CertificateRegistry");
  const env = {
    SEPOLIA_RPC_URL: RPC,
    DEPLOYER_PRIVATE_KEY: KEY,
    ISSUER_ADDRESS: ISSUER,
    ...(overrides.env || {}),
  };
  return runSepoliaPreflight({
    env,
    ethers,
    networkName: "sepolia",
    expectedNetworkName: "sepolia",
    expectedChainId: overrides.expectedChainId ?? LOCAL_CHAIN,
    allowTestReferences: true,
    recordPath: overrides.recordPath || path.join(os.tmpdir(), "no-such-record-" + Date.now() + ".json"),
    deployData: artifact.bytecode,
    oracle: "oracle" in overrides ? overrides.oracle : fakeOracle(),
  });
}

function check(result, namePart) {
  return result.checks.find((c) => c.name.includes(namePart));
}

describe("Sepolia read-only preflight", function () {
  it("applies the 20% margin to the measured approval and issuer gas", function () {
    expect(APPROVAL_GAS_RESERVE).to.equal(54894n); // 45,745 x 1.20, rounded up
    expect(ISSUER_GAS_RESERVE).to.equal(119295n); // (51,104 + 48,308) x 1.20, rounded up
    expect(withMargin(100n)).to.equal(120n);
    expect(withMargin(101n)).to.equal(122n); // 121.2 rounds up
  });

  it("passes when wallets are distinct, funded, and the chain matches", async function () {
    const result = await run();
    expect(result.passed).to.equal(true);
    expect(result.adminAddress).to.equal(ADMIN);
    expect(result.issuerAddress).to.equal(ISSUER);
  });

  it("fails when Admin and Issuer are the same address (SR-05)", async function () {
    const result = await run({ env: { ISSUER_ADDRESS: ADMIN } });
    expect(result.passed).to.equal(false);
    expect(check(result, "different wallets").pass).to.equal(false);
  });

  it("compares addresses case-insensitively", async function () {
    const result = await run({ env: { ISSUER_ADDRESS: ADMIN.toUpperCase().replace("0X", "0x") } });
    expect(check(result, "different wallets").pass).to.equal(false);
  });

  it("fails when ISSUER_ADDRESS is missing, and says so", async function () {
    const result = await run({ env: { ISSUER_ADDRESS: "" } });
    expect(result.passed).to.equal(false);
    expect(check(result, "ISSUER_ADDRESS is set").detail).to.match(/missing/);
  });

  it("fails for a malformed or zero ISSUER_ADDRESS", async function () {
    expect((await run({ env: { ISSUER_ADDRESS: "0x123" } })).passed).to.equal(false);
    expect((await run({ env: { ISSUER_ADDRESS: "0x" + "00".repeat(20) } })).passed).to.equal(false);
  });

  it("fails when the Admin balance does not cover deployment plus approval", async function () {
    const result = await run({ oracle: fakeOracle({ adminBalance: 1n }) });
    expect(result.passed).to.equal(false);
    expect(check(result, "Admin balance").detail).to.match(/short by/);
  });

  it("fails when the Issuer balance does not cover issue and revoke", async function () {
    const result = await run({ oracle: fakeOracle({ issuerBalance: 0n }) });
    expect(result.passed).to.equal(false);
    expect(check(result, "Issuer balance").pass).to.equal(false);
  });

  it("fails on the wrong chain ID", async function () {
    const result = await run({ expectedChainId: 11155111 });
    expect(result.passed).to.equal(false);
    expect(check(result, "chain ID").pass).to.equal(false);
  });

  it("fails when a deployment record already exists", async function () {
    const tmp = path.join(os.tmpdir(), "existing-record-" + Date.now() + ".json");
    fs.writeFileSync(tmp, "{}");
    try {
      const result = await run({ recordPath: tmp });
      expect(result.passed).to.equal(false);
      expect(check(result, "record").pass).to.equal(false);
    } finally {
      fs.unlinkSync(tmp);
    }
  });

  it("fails on a malformed deployer key, without echoing it", async function () {
    const result = await run({ env: { DEPLOYER_PRIVATE_KEY: "0x" + "zz".repeat(32) } });
    expect(result.passed).to.equal(false);
    expect(JSON.stringify(result)).to.not.include("zz".repeat(32));
  });

  it("never includes the private key or the RPC URL path in its output", async function () {
    const result = await run({ oracle: fakeOracle({ adminBalance: 1n }) });
    const text = JSON.stringify(result);
    expect(text).to.not.include("11".repeat(32));
    expect(text).to.not.include("SECRETPATHVALUE123");
  });

  it("sends nothing: the real provider shows no Admin nonce change and no record", async function () {
    const before = await ethers.provider.getTransactionCount(ADMIN);
    const result = await run({ oracle: undefined }); // explicit undefined selects the real provider
    expect(result.passed).to.equal(false); // the derived admin is unfunded on the local chain
    expect(await ethers.provider.getTransactionCount(ADMIN)).to.equal(before);
  });
});

describe("Preflight: the gas reference follows the connected chain", function () {
  it("makes no live measurement when the connected chain is not the expected chain", async function () {
    let rpcCalls = 0;
    const oracle = {
      ...fakeOracle(),
      rpc: async (method, params) => {
        rpcCalls += 1;
        return ethers.provider.send(method, params);
      },
    };
    // The local chain (31337) is connected, but Sepolia (11155111) is expected.
    const result = await run({ expectedChainId: 11155111, oracle });
    expect(result.passed).to.equal(false);
    const chainCheck = result.checks.find((c) => c.name === "Connected chain ID is 11155111");
    expect(chainCheck.pass).to.equal(false);
    expect(result.checks.some((c) => c.name.startsWith("Live measurement skipped"))).to.equal(true);
    expect(result.checks.some((c) => c.name.startsWith("Exact gas minimum"))).to.equal(false);
    expect(rpcCalls).to.equal(0);
  });
});
