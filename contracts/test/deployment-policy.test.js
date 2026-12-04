/**
 * Deployment policy tests (LOCAL ONLY, in-process Hardhat network, Osaka rules).
 *
 * Covers the refusals added with the chain-keyed reference and the separate measurements:
 * target-state refusals (before and after the preview), the provider estimate band,
 * send-time gas-limit increases, exact-minimum changes, probe inconclusive results,
 * the exact balance boundary, and the test-reference guard. No test reaches Sepolia.
 *
 * Each test runs inside an EVM snapshot, so a funded or coded target never leaks between tests.
 */
const { localWallet } = require("./support/local-wallet");
const { expect } = require("chai");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ethers, network, artifacts } = require("hardhat");
const lib = require("../scripts/lib/config");
const pendingLib = require("../scripts/lib/pending");
const estimate = require("../scripts/lib/estimate");
const { runDeployment, providerGasOracle } = require("../scripts/lib/deployment");

const FAKE_KEY = "0x" + "ab".repeat(32);
const FAKE_RPC = "https://sepolia.example-provider.invalid/v2/TEST_ONLY_PATH";
const LOCAL_CHAIN_ID = 31337;
const GWEI = 10n ** 9n;
const MIN = estimate.referenceForChain(LOCAL_CHAIN_ID, { allowTestReferences: true }).deployGas; // 435,562

describe("Deployment policy (local Hardhat, Osaka rules, no Sepolia)", function () {
  let snapshot;
  let tmpDir;
  let recordPath;
  let pendingPath;
  let deployer;
  let compilerVersion;

  beforeEach(async function () {
    deployer = await localWallet();
    snapshot = await network.provider.send("evm_snapshot");
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-policy-"));
    recordPath = path.join(tmpDir, "local-policy.json");
    pendingPath = pendingLib.pendingPathForRecord(recordPath);
    compilerVersion = (await artifacts.getBuildInfo("contracts/CertificateRegistry.sol:CertificateRegistry")).solcVersion;
  });

  afterEach(async function () {
    await network.provider.send("evm_revert", [snapshot]);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const validEnv = () => ({ SEPOLIA_RPC_URL: FAKE_RPC, DEPLOYER_PRIVATE_KEY: FAKE_KEY });
  const nonceOf = () => ethers.provider.getTransactionCount(deployer.address);
  const targetOf = async () => ethers.getCreateAddress({ from: deployer.address, nonce: await nonceOf() });
  const isDeployer = (address) => address.toLowerCase() === deployer.address.toLowerCase();

  /** Runs the real workflow on the local chain. Local tests opt in to the test-only reference. */
  async function run(overrides = {}) {
    const confirmCalls = [];
    const { gasOracle, confirm, allowTestReferences = true, ...rest } = overrides;
    const base = providerGasOracle(ethers);
    const outcome = await runDeployment({
      allowTestReferences,
      env: validEnv(),
      networkName: "hardhat",
      expectedNetworkName: "hardhat",
      expectedChainId: LOCAL_CHAIN_ID,
      ethers,
      signer: deployer,
      compilerVersion,
      recordPath,
      gasOracle: { ...base, ...(gasOracle || {}) },
      confirm: async (preview) => {
        confirmCalls.push(preview);
        return confirm ? confirm(preview) : true;
      },
      ...rest,
    }).then(
      (result) => ({ ok: true, result }),
      (error) => ({ ok: false, error })
    );
    return { ...outcome, confirmCalls };
  }

  /** A refusal must send nothing: same nonce, no record, no marker, no prompt (unless the prompt came first). */
  async function expectRefused(outcome, nonceBefore, pattern) {
    expect(outcome.ok, "the workflow must refuse").to.equal(false);
    expect(outcome.error).to.be.instanceOf(lib.ConfigError);
    expect(outcome.error.message).to.match(pattern);
    expect(await nonceOf()).to.equal(nonceBefore);
    expect(fs.existsSync(recordPath)).to.equal(false);
    expect(pendingLib.pendingExists(pendingPath)).to.equal(false);
  }

  describe("target state of the predicted CREATE address", function () {
    it("refuses a balance-only target before the preview", async function () {
      const before = await nonceOf();
      await network.provider.send("hardhat_setBalance", [await targetOf(), "0x1"]);
      const outcome = await run();
      expect(outcome.confirmCalls).to.have.length(0);
      await expectRefused(outcome, before, /predicted address .* is not empty \(balance 1 wei\)/);
    });

    it("refuses a target that already has code before the preview", async function () {
      const before = await nonceOf();
      await network.provider.send("hardhat_setCode", [await targetOf(), "0x6001"]);
      const outcome = await run();
      await expectRefused(outcome, before, /is not empty \(.*bytes of code\)/);
    });

    it("refuses a target with a nonzero nonce before the preview", async function () {
      const before = await nonceOf();
      await network.provider.send("hardhat_setNonce", [await targetOf(), "0x1"]);
      const outcome = await run();
      await expectRefused(outcome, before, /is not empty \(nonce 1\)/);
    });

    it("refuses when the target is funded after the preview and before the send", async function () {
      const before = await nonceOf();
      const target = await targetOf();
      const outcome = await run({
        confirm: async () => {
          await network.provider.send("hardhat_setBalance", [target, "0x1"]);
          return true;
        },
      });
      expect(outcome.confirmCalls).to.have.length(1);
      await expectRefused(outcome, before, /is not empty \(balance 1 wei\)/);
    });
  });

  describe("provider estimate band (separate from the exact minimum)", function () {
    it("refuses a provider estimate one unit below the exact minimum", async function () {
      const before = await nonceOf();
      const outcome = await run({ gasOracle: { estimateDeployGas: async () => MIN - 1n } });
      await expectRefused(outcome, before, /below the exact minimum/);
    });

    it("refuses a provider estimate just above +10%", async function () {
      const before = await nonceOf();
      const outcome = await run({ gasOracle: { estimateDeployGas: async () => (MIN * 110n) / 100n + 1n } });
      await expectRefused(outcome, before, /more than 10% above the exact minimum/);
    });

    it("accepts a provider estimate at the exact +10% boundary", async function () {
      const boundary = (MIN * 110n) / 100n; // 479,118.2 -> 479,118 is the largest accepted value
      const outcome = await run({ gasOracle: { estimateDeployGas: async () => boundary } });
      expect(outcome.ok, outcome.error && outcome.error.message).to.equal(true);
      expect(outcome.result.status).to.equal("deployed");
    });
  });

  describe("exact minimum (eth_call search) is required and must not drift", function () {
    it("refuses when the probe is rate-limited, and sends nothing", async function () {
      const before = await nonceOf();
      const rpc = async (method, params) => {
        if (method === "eth_call") throw new Error("eth_call: HTTP 429");
        return ethers.provider.send(method, params);
      };
      const outcome = await run({ gasOracle: { rpc } });
      await expectRefused(outcome, before, /exact minimum was not established.*inconclusive/);
    });

    it("refuses when the exact minimum changes between the preview and the send", async function () {
      const before = await nonceOf();
      let armed = false;
      const rpc = async (method, params) => {
        if (method === "eth_call" && armed) throw new Error("eth_call: HTTP 429");
        return ethers.provider.send(method, params);
      };
      const outcome = await run({
        gasOracle: { rpc },
        confirm: async () => {
          armed = true;
          return true;
        },
      });
      expect(outcome.confirmCalls).to.have.length(1);
      await expectRefused(outcome, before, /exact minimum changed after the preview/);
    });
  });

  describe("send-time gas limit", function () {
    it("refuses when the gas limit needed at send time is above the approved limit", async function () {
      const before = await nonceOf();
      let estimateCalls = 0;
      // First read: the minimum (inside the band). Second read, at send time: still inside the band,
      // but its gas limit (ceil(estimate x 1.2)) is above the approved limit.
      const estimateDeployGas = async () => {
        estimateCalls += 1;
        return estimateCalls === 1 ? MIN : (MIN * 105n) / 100n;
      };
      const outcome = await run({ gasOracle: { estimateDeployGas } });
      expect(outcome.confirmCalls).to.have.length(1);
      await expectRefused(outcome, before, /gas limit needed now .* is above the approved limit/);
    });
  });

  describe("balance boundary", function () {
    // Fixed fees make the worst case exact: gasLimit = ceil(MIN x 1.2), and cost = gasLimit x maxFee.
    const MAX_FEE = 10n * GWEI;
    const feeData = async () => ({ maxFeePerGas: MAX_FEE, maxPriorityFeePerGas: GWEI, gasPrice: MAX_FEE });
    const gasLimit = (MIN * 120n + 99n) / 100n;
    const required = gasLimit * MAX_FEE;

    it("passes when the balance equals the worst case exactly", async function () {
      await network.provider.send("hardhat_setBalance", [deployer.address, ethers.toBeHex(required)]);
      const outcome = await run({ gasOracle: { getFeeData: feeData } });
      expect(outcome.ok, outcome.error && outcome.error.message).to.equal(true);
      expect(outcome.confirmCalls[0].gasLimit).to.equal(gasLimit.toString());
      expect(outcome.confirmCalls[0].requiredEth).to.equal(ethers.formatEther(required));
    });

    it("refuses when the balance is one wei below the worst case", async function () {
      const before = await nonceOf();
      await network.provider.send("hardhat_setBalance", [deployer.address, ethers.toBeHex(required - 1n)]);
      const outcome = await run({ gasOracle: { getFeeData: feeData } });
      expect(outcome.confirmCalls).to.have.length(0);
      await expectRefused(outcome, before, /Insufficient balance for deployment/);
    });
  });

  describe("test-only reference guard", function () {
    it("refuses the local test reference when the caller does not opt in", async function () {
      const before = await nonceOf();
      const outcome = await run({ allowTestReferences: false });
      expect(outcome.confirmCalls).to.have.length(0);
      await expectRefused(outcome, before, /is for local tests only/);
    });
  });
});
