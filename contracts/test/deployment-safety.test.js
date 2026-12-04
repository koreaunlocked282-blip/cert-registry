/**
 * Deployment safety tests (LOCAL ONLY, in-process Hardhat network).
 *
 * Covers: the exact transaction fields that were approved, refusal on a bad estimate or a fee rise,
 * the pending-deployment marker, and recovery of a deployment whose record write failed.
 * No test reaches Sepolia, no test uses a real key, and every check confirms the chain state.
 */
const { localWallet } = require("./support/local-wallet");
const { expect } = require("chai");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ethers, artifacts } = require("hardhat");
const lib = require("../scripts/lib/config");
const estimate = require("../scripts/lib/estimate");
const pendingLib = require("../scripts/lib/pending");
const { runDeployment, providerGasOracle } = require("../scripts/lib/deployment");
const { recoverDeployment, providerChainAdapter } = require("../scripts/lib/recovery");

const FAKE_KEY = "0x" + "ab".repeat(32);
const FAKE_RPC = "https://sepolia.example-provider.invalid/v2/TEST_ONLY_PATH";
const LOCAL_CHAIN_ID = 31337;
const GWEI = 10n ** 9n;

describe("Deployment safety (local Hardhat network, no Sepolia)", function () {
  let tmpDir;
  let recordPath;
  let pendingPath;
  let deployer;
  let outsider;
  let compilerVersion;
  let runtimeLength;

  beforeEach(async function () {
    deployer = await localWallet();
    [, outsider] = await ethers.getSigners();
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-safety-"));
    recordPath = path.join(tmpDir, "local-safety.json");
    pendingPath = pendingLib.pendingPathForRecord(recordPath);
    compilerVersion = (await artifacts.getBuildInfo("contracts/CertificateRegistry.sol:CertificateRegistry")).solcVersion;
    const artifact = await artifacts.readArtifact("CertificateRegistry");
    runtimeLength = (artifact.deployedBytecode.length - 2) / 2;
  });

  afterEach(function () {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  const validEnv = () => ({ SEPOLIA_RPC_URL: FAKE_RPC, DEPLOYER_PRIVATE_KEY: FAKE_KEY });
  const nonceOf = () => ethers.provider.getTransactionCount(deployer.address);

  /** Runs the real workflow on the local network with an optional oracle or writer override. */
  async function run(overrides = {}) {
    const confirmCalls = [];
    const { gasOracle, ...rest } = overrides;
    const outcome = await runDeployment({ allowTestReferences: true,
      env: validEnv(),
      networkName: "hardhat",
      expectedNetworkName: "hardhat",
      expectedChainId: LOCAL_CHAIN_ID,
      ethers,
      signer: deployer,
      compilerVersion,
      recordPath,
      gasOracle: { ...providerGasOracle(ethers), ...(gasOracle || {}) },
      confirm: async (preview) => {
        confirmCalls.push(preview);
        return true;
      },
      ...rest,
    }).then(
      (result) => ({ ok: true, result }),
      (error) => ({ ok: false, error })
    );
    return { ...outcome, confirmCalls };
  }

  function recoveryArgs(overrides = {}) {
    return {
      recordPath,
      pendingPath,
      network: "hardhat",
      expectedChainId: LOCAL_CHAIN_ID,
      compilerVersion,
      chain: providerChainAdapter(ethers),
      expectedRuntimeLength: runtimeLength,
      ...overrides,
    };
  }

  /** Simulates a failed record write after a successful send. Returns the marker contents. */
  async function failAfterBroadcast() {
    const before = await nonceOf();
    const failing = await run({
      writeRecord: () => {
        throw new Error("disk full (simulated)");
      },
    });
    expect(failing.ok).to.equal(false);
    expect(failing.error.message).to.match(/record was not written/);
    expect(failing.error.message).to.match(/npm run recover:sepolia/);
    expect(await nonceOf()).to.equal(before + 1); // the transaction WAS broadcast
    const marker = pendingLib.readPending(pendingPath);
    expect(marker).to.not.equal(null);
    expect(fs.existsSync(recordPath)).to.equal(false);
    return marker;
  }

  describe("the approved transaction is exactly what was previewed", function () {
    it("sends the previewed gas limit, fee cap, priority fee and nonce, and clears the marker", async function () {
      const outcome = await run();
      expect(outcome.ok).to.equal(true);
      const preview = outcome.confirmCalls[0];

      const tx = await ethers.provider.getTransaction(outcome.result.record.deploymentTxHash);
      expect(tx.gasLimit).to.equal(BigInt(preview.gasLimit));
      expect(tx.maxFeePerGas).to.equal(BigInt(preview.maxFeePerGasWei));
      expect(tx.maxPriorityFeePerGas).to.equal(BigInt(preview.maxPriorityFeePerGasWei));
      expect(tx.nonce).to.equal(preview.nonce);

      expect(BigInt(preview.gasLimit)).to.equal((BigInt(preview.estimatedGas) * 120n + 99n) / 100n);
      expect(preview.estimatedGas).to.equal(estimateRef().toString());
      expect(fs.existsSync(pendingPath)).to.equal(false);
      expect(fs.existsSync(recordPath)).to.equal(true);
    });
  });

  describe("refusals send nothing, show no prompt, and leave no marker", function () {
    async function expectRefusal(outcome, nonceBefore, messagePart) {
      expect(outcome.ok).to.equal(false);
      expect(outcome.error).to.be.instanceOf(lib.ConfigError);
      expect(outcome.error.message).to.match(messagePart);
      expect(await nonceOf()).to.equal(nonceBefore);
      expect(fs.existsSync(pendingPath)).to.equal(false);
      expect(fs.existsSync(recordPath)).to.equal(false);
    }

    it("refuses a live estimate of 2,970,476 before any prompt", async function () {
      const before = await nonceOf();
      const outcome = await run({
        gasOracle: { estimateDeployGas: async () => 2970476n },
      });
      await expectRefusal(outcome, before, /more than 10% above the exact minimum/);
      expect(outcome.confirmCalls).to.have.length(0);
    });

    it("refuses when the fee cap rises between the preview and the send", async function () {
      const before = await nonceOf();
      let feeCalls = 0;
      const base = providerGasOracle(ethers);
      const outcome = await run({
        gasOracle: {
          getFeeData: async () => {
            feeCalls += 1;
            const fee = await base.getFeeData();
            // First read builds the preview. The second read (just before sending) is higher.
            return feeCalls === 1 ? fee : { ...fee, maxFeePerGas: fee.maxFeePerGas * 2n + 1n };
          },
        },
      });
      expect(feeCalls).to.equal(2);
      expect(outcome.confirmCalls).to.have.length(1); // the operator saw the preview...
      await expectRefusal(outcome, before, /Fees rose after the preview/); // ...and the send was refused
    });

    it("refuses altered bytecode before any read, prompt, or broadcast", async function () {
      const before = await nonceOf();
      const artifact = await artifacts.readArtifact("CertificateRegistry");
      const { codeBytes } = estimate.bytecodeFingerprint(artifact.bytecode);
      const bytes = Buffer.from(artifact.bytecode.slice(2), "hex");
      bytes[1 + Math.floor(codeBytes / 2)] ^= 0x01; // one flipped bit inside the code part
      const alteredData = "0x" + bytes.toString("hex");

      // The factory returns the altered init code. Every other part of the workflow is the real one.
      const alteredEthers = Object.create(ethers);
      alteredEthers.getContractFactory = async () => ({
        getDeployTransaction: async () => ({ data: alteredData }),
      });

      const base = providerGasOracle(ethers);
      const oracleCalls = [];
      const spiedOracle = Object.fromEntries(
        Object.entries(base).map(([name, fn]) => [
          name,
          async (...args) => {
            oracleCalls.push(name);
            return fn(...args);
          },
        ])
      );
      let broadcasts = 0;

      const outcome = await run({
        ethers: alteredEthers,
        gasOracle: spiedOracle,
        broadcast: async () => {
          broadcasts += 1;
          throw new Error("broadcast must not be reached");
        },
      });

      expect(outcome.ok).to.equal(false);
      expect(outcome.error).to.be.instanceOf(lib.ConfigError);
      expect(outcome.error.message).to.match(/does not match the measured reference/);
      expect(outcome.error.message).to.match(/No transaction was sent/);
      expect(oracleCalls).to.deep.equal([]); // refused before any network read
      expect(outcome.confirmCalls).to.have.length(0); // no prompt shown
      expect(broadcasts).to.equal(0); // nothing sent
      expect(await nonceOf()).to.equal(before);
      expect(fs.existsSync(pendingPath)).to.equal(false);
      expect(fs.existsSync(recordPath)).to.equal(false);
    });

    it("refuses a fee cap above the policy ceiling before the prompt", async function () {
      const before = await nonceOf();
      const outcome = await run({
        gasOracle: {
          getFeeData: async () => ({ maxFeePerGas: 51n * GWEI, maxPriorityFeePerGas: 1n, gasPrice: 51n * GWEI }),
        },
      });
      await expectRefusal(outcome, before, /policy ceiling/);
      expect(outcome.confirmCalls).to.have.length(0);
    });

    it("refuses when the node reports no EIP-1559 priority fee", async function () {
      const before = await nonceOf();
      const outcome = await run({
        gasOracle: { getFeeData: async () => ({ maxFeePerGas: 2n * GWEI, maxPriorityFeePerGas: null, gasPrice: GWEI }) },
      });
      await expectRefusal(outcome, before, /fee data is missing/);
    });

    it("refuses when the nonce moves between the preview and the send", async function () {
      const before = await nonceOf();
      let nonceCalls = 0;
      const base = providerGasOracle(ethers);
      const deployerAddress = (await ethers.getSigners())[0].address.toLowerCase();
      const outcome = await run({
        gasOracle: {
          getNonce: async (address) => {
            // Only the deployer's nonce moves. The predicted target's nonce is read separately.
            if (address.toLowerCase() !== deployerAddress) return base.getNonce(address);
            nonceCalls += 1;
            const n = await base.getNonce(address);
            return nonceCalls === 1 ? n : n + 1;
          },
        },
      });
      expect(outcome.confirmCalls).to.have.length(1);
      await expectRefusal(outcome, before, /nonce changed after the preview/);
    });
  });

  describe("pending deployment marker", function () {
    it("refuses to start while a marker exists, before any read or send", async function () {
      pendingLib.createPending(pendingPath, { network: "hardhat", chainId: LOCAL_CHAIN_ID, note: "test" });
      const before = await nonceOf();
      const outcome = await run({
        gasOracle: {
          getBalance: async () => {
            throw new Error("must not be reached");
          },
        },
      });
      expect(outcome.ok).to.equal(false);
      expect(outcome.error.message).to.match(/pending deployment marker exists/);
      expect(outcome.confirmCalls).to.have.length(0);
      expect(await nonceOf()).to.equal(before);
    });

    it("refuses to overwrite an existing marker", function () {
      pendingLib.createPending(pendingPath, { schemaVersion: 1, note: "first" });
      expect(() => pendingLib.createPending(pendingPath, { note: "second" })).to.throw(/pending deployment marker exists/);
      expect(pendingLib.readPending(pendingPath).note).to.equal("first");
    });

    it("refuses a malformed marker without modifying it", function () {
      fs.writeFileSync(pendingPath, "{ not json");
      expect(() => pendingLib.readPending(pendingPath)).to.throw(/not valid JSON/);
      expect(fs.readFileSync(pendingPath, "utf8")).to.equal("{ not json");
    });

    it("keeps the marker, with the transaction hash, after a failed record write", async function () {
      const marker = await failAfterBroadcast();
      expect(marker.status).to.equal("broadcast");
      expect(marker.txHash).to.match(/^0x[0-9a-fA-F]{64}$/);
      const code = await ethers.provider.getCode(marker.predictedAddress);
      expect(code).to.not.equal("0x");
    });

    it("a second run refuses after a failed record write, and sends nothing", async function () {
      await failAfterBroadcast();
      const before = await nonceOf();
      const second = await run();
      expect(second.ok).to.equal(false);
      expect(second.error.message).to.match(/pending deployment marker exists/);
      expect(second.confirmCalls).to.have.length(0);
      expect(await nonceOf()).to.equal(before);
    });
  });

  describe("recovery of a deployment whose record write failed", function () {
    it("writes the record from on-chain data, removes the marker, and blocks a second deployment", async function () {
      const marker = await failAfterBroadcast();

      const result = await recoverDeployment(recoveryArgs({ compilerVersion }));
      expect(result.state).to.equal("recovered");
      expect(result.recorded).to.equal(true);
      expect(result.record.contractAddress).to.equal(marker.predictedAddress);
      expect(result.record.adminAddress).to.equal(deployer.address);
      expect(result.record.deploymentTxHash).to.equal(marker.txHash);
      expect(lib.validateRecordShape(result.record)).to.deep.equal([]);
      expect(fs.existsSync(pendingPath)).to.equal(false);
      expect(fs.existsSync(recordPath)).to.equal(true);

      const again = await run();
      expect(again.ok).to.equal(false);
      expect(again.error.message).to.match(/deployment record already exists/);
    });

    it("report-only mode checks the chain but writes nothing", async function () {
      await failAfterBroadcast();
      const result = await recoverDeployment(recoveryArgs({ apply: false }));
      expect(result.state).to.equal("verified");
      expect(result.recorded).to.equal(false);
      expect(fs.existsSync(recordPath)).to.equal(false);
      expect(fs.existsSync(pendingPath)).to.equal(true);
    });

    it("finds the creation transaction by block scan when no hash was saved", async function () {
      const marker = await failAfterBroadcast();
      // Simulate a crash after broadcast but before the hash was written to the marker.
      pendingLib.updatePending(pendingPath, { txHash: null });
      const result = await recoverDeployment(recoveryArgs());
      expect(result.state).to.equal("recovered");
      expect(result.record.deploymentTxHash).to.equal(marker.txHash);
    });

    it("refuses when the on-chain admin is not the recorded deployer, and writes nothing", async function () {
      await failAfterBroadcast();
      pendingLib.updatePending(pendingPath, { deployer: outsider.address });
      const result = await recoverDeployment(recoveryArgs());
      expect(result.state).to.equal("admin-mismatch");
      expect(result.recorded).to.equal(false);
      expect(fs.existsSync(recordPath)).to.equal(false);
      expect(fs.existsSync(pendingPath)).to.equal(true);
    });

    it("refuses a record that conflicts with the marker, and changes nothing", async function () {
      await failAfterBroadcast();
      lib.writeDeploymentRecordSafe(recordPath, {
        schemaVersion: 1,
        network: "hardhat",
        chainId: LOCAL_CHAIN_ID,
        contractAddress: "0x" + "33".repeat(20),
        adminAddress: deployer.address,
        deploymentTxHash: "0x" + "44".repeat(32),
        deploymentBlockNumber: 1,
        compilerVersion,
        deploymentTimestamp: new Date().toISOString(),
      });
      const result = await recoverDeployment(recoveryArgs());
      expect(result.state).to.equal("conflict");
      expect(fs.existsSync(pendingPath)).to.equal(true);
    });

    it("reports not-deployed when no contract exists and the nonce is unused, and writes nothing", async function () {
      const nonce = await nonceOf();
      const predicted = ethers.getCreateAddress({ from: deployer.address, nonce });
      pendingLib.createPending(pendingPath, {
        network: "hardhat",
        chainId: LOCAL_CHAIN_ID,
        deployer: deployer.address,
        nonce,
        predictedAddress: predicted,
        startBlockNumber: await ethers.provider.getBlockNumber(),
        txHash: null,
        status: "broadcasting",
      });
      const result = await recoverDeployment(recoveryArgs());
      expect(result.state).to.equal("not-deployed");
      expect(result.recorded).to.equal(false);
      expect(fs.existsSync(pendingPath)).to.equal(true);
    });

    it("discards an unmined marker only on explicit request", async function () {
      const nonce = await nonceOf();
      const predicted = ethers.getCreateAddress({ from: deployer.address, nonce });
      pendingLib.createPending(pendingPath, {
        network: "hardhat",
        chainId: LOCAL_CHAIN_ID,
        deployer: deployer.address,
        nonce,
        predictedAddress: predicted,
        startBlockNumber: await ethers.provider.getBlockNumber(),
        txHash: null,
        status: "broadcasting",
      });
      const result = await recoverDeployment(recoveryArgs({ discardUnmined: true }));
      expect(result.state).to.equal("discarded");
      expect(fs.existsSync(pendingPath)).to.equal(false);
      expect(fs.existsSync(recordPath)).to.equal(false);
    });

    it("reports nonce-used-no-contract when the nonce was spent by another transaction", async function () {
      const nonce = await nonceOf();
      const predicted = ethers.getCreateAddress({ from: deployer.address, nonce });
      pendingLib.createPending(pendingPath, {
        network: "hardhat",
        chainId: LOCAL_CHAIN_ID,
        deployer: deployer.address,
        nonce,
        predictedAddress: predicted,
        startBlockNumber: await ethers.provider.getBlockNumber(),
        txHash: null,
        status: "broadcasting",
      });
      // Spend that nonce with an ordinary transfer, which creates no contract.
      await (await deployer.sendTransaction({ to: outsider.address, value: 1n })).wait();
      const result = await recoverDeployment(recoveryArgs());
      expect(result.state).to.equal("nonce-used-no-contract");
      expect(result.recorded).to.equal(false);
      expect(fs.existsSync(pendingPath)).to.equal(true);
    });

    it("refuses a marker that names another network", async function () {
      pendingLib.createPending(pendingPath, { network: "sepolia", chainId: 11155111, deployer: deployer.address, nonce: 0, predictedAddress: "0x" + "55".repeat(20), startBlockNumber: 0, txHash: null });
      const result = await recoverDeployment(recoveryArgs());
      expect(result.state).to.equal("wrong-network");
      expect(fs.existsSync(recordPath)).to.equal(false);
    });
  });

  /** The measured reference, read from the policy module (not hardcoded in this test). */
  function estimateRef() {
    // The local test reference (Osaka rules). Sepolia uses its own pinned value.
    return require("../scripts/lib/estimate").referenceForChain(31337, { allowTestReferences: true }).deployGas;
  }
});
