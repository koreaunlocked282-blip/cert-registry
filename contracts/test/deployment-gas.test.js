/**
 * Deployment gas preflight tests.
 *
 * LOCAL ONLY. Pure arithmetic tests need no chain. Integration tests run the real
 * workflow (scripts/lib/deployment.js) on the in-process Hardhat network, with injected
 * gas oracles that simulate failures. No live RPC, no real key, no Sepolia transaction.
 * Every failure case must show: no transaction (nonce unchanged), no record, no prompt.
 */
const { localWallet } = require("./support/local-wallet");
const { expect } = require("chai");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ethers, artifacts } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers");
const lib = require("../scripts/lib/config");
const { runDeployment, providerGasOracle } = require("../scripts/lib/deployment");
const { GAS_MARGIN_PERCENT, requiredDeploymentWei, evaluateBalance } = require("../scripts/lib/gas");

const FAKE_KEY = "0x" + "ab".repeat(32);
const FAKE_RPC = "https://sepolia.example-provider.invalid/v2/TEST_ONLY_PATH";
const LOCAL_CHAIN_ID = 31337;
const validEnv = () => ({ SEPOLIA_RPC_URL: FAKE_RPC, DEPLOYER_PRIVATE_KEY: FAKE_KEY });

describe("Gas arithmetic (pure)", function () {
  it("uses the documented 20% margin and rounds the gas limit up", function () {
    expect(GAS_MARGIN_PERCENT).to.equal(20n);
    const r = requiredDeploymentWei({ gasEstimate: 1000n, maxFeePerGas: 7n });
    expect(r.gasLimit).to.equal(1200n);
    expect(r.feePerGas).to.equal(7n);
    expect(r.requiredWei).to.equal(8400n);
  });

  it("rounds an odd margin up so it never rounds to zero", function () {
    const r = requiredDeploymentWei({ gasEstimate: 3n, maxFeePerGas: 1n });
    expect(r.gasLimit).to.equal(4n); // ceil(3 * 1.2) = 4
  });

  it("falls back to gasPrice only when maxFeePerGas is absent", function () {
    const r = requiredDeploymentWei({ gasEstimate: 100n, maxFeePerGas: null, gasPrice: 5n });
    expect(r.feePerGas).to.equal(5n);
  });

  it("refuses missing fee data, zero or invalid estimates", function () {
    expect(() => requiredDeploymentWei({ gasEstimate: 100n, maxFeePerGas: null, gasPrice: null })).to.throw(/fee data is missing/);
    expect(() => requiredDeploymentWei({ gasEstimate: 0n, maxFeePerGas: 1n })).to.throw(/gas estimate/);
    expect(() => requiredDeploymentWei({ gasEstimate: 10, maxFeePerGas: 1n })).to.throw(/gas estimate/);
    expect(() => requiredDeploymentWei({ gasEstimate: 10n, maxFeePerGas: 0n })).to.throw(/fee data is missing/);
  });

  it("treats an exact balance as sufficient and reports the shortfall otherwise", function () {
    expect(evaluateBalance(100n, 100n)).to.deep.equal({ sufficient: true, shortfallWei: 0n });
    expect(evaluateBalance(99n, 100n)).to.deep.equal({ sufficient: false, shortfallWei: 1n });
    expect(() => evaluateBalance(-1n, 100n)).to.throw(/balance/);
  });
});

async function localSigners() {
  return { deployer: await localWallet() };
}

describe("Deployment gas preflight (local Hardhat, injected oracle)", function () {
  let tmpDir;
  let recordPath;
  let deployer;
  let compilerVersion;

  beforeEach(async function () {
    ({ deployer } = await loadFixture(localSigners));
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-gas-"));
    recordPath = path.join(tmpDir, "local-gas.json");
    compilerVersion = (await artifacts.getBuildInfo("contracts/CertificateRegistry.sol:CertificateRegistry")).solcVersion;
  });

  afterEach(function () {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  /** Runs the workflow with an oracle that wraps the real provider plus overrides. */
  async function run(overrides = {}) {
    const confirmCalls = [];
    const oracle = { ...providerGasOracle(ethers), ...overrides };
    const outcome = await runDeployment({ allowTestReferences: true,
      env: validEnv(),
      networkName: "hardhat",
      expectedNetworkName: "hardhat",
      expectedChainId: LOCAL_CHAIN_ID,
      ethers,
      signer: deployer,
      compilerVersion,
      recordPath,
      gasOracle: oracle,
      confirm: async (preview) => {
        confirmCalls.push(preview);
        return true;
      },
    }).then(
      (result) => ({ ok: true, result }),
      (error) => ({ ok: false, error })
    );
    return { ...outcome, confirmCalls };
  }

  /** Asserts that a failed preflight sent no transaction, wrote no record, and showed no prompt. */
  async function expectNothingSent(outcome, nonceBefore) {
    expect(outcome.ok).to.equal(false);
    expect(outcome.error).to.be.instanceOf(lib.ConfigError);
    expect(outcome.confirmCalls).to.have.length(0);
    expect(await ethers.provider.getTransactionCount(deployer.address)).to.equal(nonceBefore);
    expect(fs.existsSync(recordPath)).to.equal(false);
  }

  it("1. sufficient balance: shows the estimate in the preview, then deploys once", async function () {
    const outcome = await run();
    expect(outcome.ok).to.equal(true);
    expect(outcome.result.status).to.equal("deployed");
    expect(outcome.confirmCalls).to.have.length(1);

    const preview = outcome.confirmCalls[0];
    expect(BigInt(preview.estimatedGas)).to.be.greaterThan(0n);
    expect(BigInt(preview.gasLimit)).to.equal((BigInt(preview.estimatedGas) * 120n + 99n) / 100n);
    expect(preview.marginPercent).to.equal("20");
    expect(preview.requiredEth).to.match(/^\d+(\.\d+)?$/);
    expect(fs.existsSync(recordPath)).to.equal(true);
  });

  it("2. insufficient balance: aborts before the prompt and sends nothing", async function () {
    const before = await ethers.provider.getTransactionCount(deployer.address);
    // Only the deployer is underfunded. The predicted CREATE target must stay empty.
    const outcome = await run({
      getBalance: async (address) => (address.toLowerCase() === deployer.address.toLowerCase() ? 1n : ethers.provider.getBalance(address)),
    });
    await expectNothingSent(outcome, before);
    expect(outcome.error.message).to.match(/Insufficient balance/);
    expect(outcome.error.message).to.match(/short by/);
  });

  it("3. gas estimation failure: aborts, sends nothing, and does not leak the RPC path", async function () {
    const before = await ethers.provider.getTransactionCount(deployer.address);
    const outcome = await run({
      estimateDeployGas: async () => {
        throw new Error(`request to ${FAKE_RPC} failed`);
      },
    });
    await expectNothingSent(outcome, before);
    expect(outcome.error.message).to.match(/could not estimate deployment gas/);
    expect(outcome.error.message).to.not.include("TEST_ONLY_PATH");
  });

  it("4a. fee-data failure: aborts when fee retrieval throws", async function () {
    const before = await ethers.provider.getTransactionCount(deployer.address);
    const outcome = await run({
      getFeeData: async () => {
        throw new Error("fee endpoint unavailable");
      },
    });
    await expectNothingSent(outcome, before);
    expect(outcome.error.message).to.match(/could not read current fee data/);
  });

  it("4b. fee-data failure: aborts when the node returns no usable fee fields", async function () {
    const before = await ethers.provider.getTransactionCount(deployer.address);
    const outcome = await run({ getFeeData: async () => ({ maxFeePerGas: null, gasPrice: null }) });
    await expectNothingSent(outcome, before);
    expect(outcome.error.message).to.match(/fee data is missing/);
  });

  it("5. balance-check failure: aborts when the balance cannot be read", async function () {
    const before = await ethers.provider.getTransactionCount(deployer.address);
    const outcome = await run({
      getBalance: async () => {
        throw new Error("balance read failed");
      },
    });
    await expectNothingSent(outcome, before);
    expect(outcome.error.message).to.match(/could not read the deployer balance/);
  });

  it("6. no deployment call after any failed preflight check (nonce and code checked)", async function () {
    const before = await ethers.provider.getTransactionCount(deployer.address);
    const failures = [
      { getBalance: async (address) => (address.toLowerCase() === deployer.address.toLowerCase() ? 1n : ethers.provider.getBalance(address)) },
      { estimateDeployGas: async () => Promise.reject(new Error("x")) },
      { getFeeData: async () => ({ maxFeePerGas: null, gasPrice: null }) },
      { getBalance: async () => Promise.reject(new Error("y")) },
    ];
    for (const overrides of failures) {
      const outcome = await run(overrides);
      expect(outcome.ok).to.equal(false);
      expect(outcome.confirmCalls).to.have.length(0);
    }
    expect(await ethers.provider.getTransactionCount(deployer.address)).to.equal(before);
    expect(fs.existsSync(recordPath)).to.equal(false);
  });
});
