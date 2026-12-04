/**
 * Signed-transaction parity through the real deployment workflow. LOCAL ONLY (chain 31337).
 *
 * Every refusal case injects a broadcast function that FAILS THE TEST if it is called. So a tampered
 * transaction that reaches the broadcast step is caught, and no refused case can reach a chain.
 */
const { expect } = require("chai");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ethers, network, artifacts } = require("hardhat");
const lib = require("../scripts/lib/config");
const pendingLib = require("../scripts/lib/pending");
const { runDeployment } = require("../scripts/lib/deployment");
const { localWallet, otherLocalWallet } = require("./support/local-wallet");

const FAKE_KEY = "0x" + "ab".repeat(32);
const FAKE_RPC = "https://sepolia.example-provider.invalid/v2/TEST_ONLY_PATH";
const LOCAL_CHAIN_ID = 31337;
const forbidden = async () => {
  throw new Error("TEST FAILURE: broadcast was called for a transaction that must be refused");
};

/** A signer whose signing step applies `mutate(tx)` to the approved request before signing. */
function tamperedSigner(wallet, mutate) {
  return {
    address: wallet.address,
    signTransaction: async (tx) => wallet.signTransaction({ ...tx, ...mutate(tx) }),
  };
}

describe("Signed-transaction parity through the deployment workflow (local Hardhat only)", function () {
  let snapshot;
  let tmpDir;
  let recordPath;
  let pendingPath;
  let deployer;
  let outsider;
  let compilerVersion;
  let artifact;

  beforeEach(async function () {
    deployer = await localWallet();
    [, outsider] = await ethers.getSigners();
    snapshot = await network.provider.send("evm_snapshot");
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-signing-"));
    recordPath = path.join(tmpDir, "local-signing.json");
    pendingPath = pendingLib.pendingPathForRecord(recordPath);
    compilerVersion = (await artifacts.getBuildInfo("contracts/CertificateRegistry.sol:CertificateRegistry")).solcVersion;
    artifact = await artifacts.readArtifact("CertificateRegistry");
  });

  afterEach(async function () {
    await network.provider.send("evm_revert", [snapshot]);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  async function run(overrides = {}) {
    const { signer, broadcast, ...rest } = overrides;
    return runDeployment({
      allowTestReferences: true,
      env: { SEPOLIA_RPC_URL: FAKE_RPC, DEPLOYER_PRIVATE_KEY: FAKE_KEY },
      networkName: "hardhat",
      expectedNetworkName: "hardhat",
      expectedChainId: LOCAL_CHAIN_ID,
      ethers,
      signer: signer || deployer,
      compilerVersion,
      recordPath,
      broadcast: broadcast || forbidden,
      confirm: async () => true,
      ...rest,
    }).then(
      (result) => ({ ok: true, result }),
      (error) => ({ ok: false, error })
    );
  }

  const nonceOf = () => ethers.provider.getTransactionCount(deployer.address);

  /** A refusal sends nothing: same nonce, no record, no marker. */
  async function expectRefused(outcome, nonceBefore, pattern) {
    expect(outcome.ok, "the workflow must refuse").to.equal(false);
    expect(outcome.error).to.be.instanceOf(lib.ConfigError);
    expect(outcome.error.message).to.match(pattern);
    expect(await nonceOf()).to.equal(nonceBefore);
    expect(fs.existsSync(recordPath)).to.equal(false);
    expect(pendingLib.pendingExists(pendingPath)).to.equal(false);
  }

  it("verifies the signed bytes, broadcasts exactly those bytes once, and records the deployment", async function () {
    const broadcasts = [];
    const outcome = await run({
      broadcast: async (raw) => {
        broadcasts.push(raw);
        return ethers.provider.broadcastTransaction(raw);
      },
    });
    expect(outcome.ok, outcome.error && outcome.error.message).to.equal(true);
    expect(outcome.result.status).to.equal("deployed");
    expect(broadcasts.length).to.equal(1);
    const sentTx = ethers.Transaction.from(broadcasts[0]);
    expect(sentTx.data).to.equal(artifact.bytecode);
    expect(sentTx.to).to.equal(null);
    expect(sentTx.value).to.equal(0n);
    expect(sentTx.gasLimit).to.be.at.most(16777216n);
    expect(outcome.result.record.deploymentTxHash).to.equal(sentTx.hash);
    expect(fs.existsSync(recordPath)).to.equal(true);
    expect(pendingLib.pendingExists(pendingPath)).to.equal(false);
  });

  const tampers = [
    ["value", (tx) => ({ value: 1n })],
    ["to (a recipient instead of a creation)", () => ({ to: outsider.address })],
    ["chainId", () => ({ chainId: 1 })],
    ["nonce", (tx) => ({ nonce: tx.nonce + 1 })],
    ["bytecode", (tx) => ({ data: tx.data + "00" })],
    ["gasLimit", (tx) => ({ gasLimit: tx.gasLimit + 1n })],
    ["maxFeePerGas", (tx) => ({ maxFeePerGas: tx.maxFeePerGas + 1n })],
    ["maxPriorityFeePerGas", (tx) => ({ maxPriorityFeePerGas: tx.maxPriorityFeePerGas + 1n })],
    ["gasLimit above the transaction ceiling", () => ({ gasLimit: 16777217n })],
    ["accessList (an unexpected entry added)", () => ({ accessList: [{ address: outsider.address, storageKeys: [] }] })],
  ];
  for (const [field, mutate] of tampers) {
    it(`refuses a signed transaction whose ${field} was tampered with, and broadcasts nothing`, async function () {
      const before = await nonceOf();
      const outcome = await run({ signer: tamperedSigner(deployer, mutate) });
      await expectRefused(outcome, before, /does not match the approved preview\. Nothing was broadcast/);
      expect(outcome.error.message).to.match(new RegExp(field.split(" ")[0].replace(/[()]/g, "")));
    });
  }

  it("refuses a transaction signed by a different key than the approved deployer, and broadcasts nothing", async function () {
    const before = await nonceOf();
    const other = await otherLocalWallet();
    const signer = { address: deployer.address, signTransaction: (tx) => other.signTransaction(tx) };
    const outcome = await run({ signer });
    await expectRefused(outcome, before, /sender: approved/);
  });

  it("refuses a signer that cannot sign locally, and broadcasts nothing", async function () {
    const before = await nonceOf();
    const outcome = await run({ signer: outsider });
    await expectRefused(outcome, before, /Signing failed|cannot sign locally/);
  });

  it("keeps the marker, with the verified hash, when the broadcast request fails", async function () {
    const before = await nonceOf();
    let captured = null;
    const outcome = await run({
      broadcast: async (raw) => {
        captured = raw;
        throw new Error("request timed out after 30000 ms");
      },
    });
    expect(outcome.ok).to.equal(false);
    expect(outcome.error.message).to.match(/outcome is unknown/);
    const verifiedHash = ethers.Transaction.from(captured).hash;
    expect(outcome.error.message).to.include(verifiedHash);
    expect(outcome.error.message).to.not.include(captured.slice(2, 80));
    expect(fs.existsSync(recordPath)).to.equal(false);
    expect(pendingLib.pendingExists(pendingPath)).to.equal(true);
    const marker = JSON.parse(fs.readFileSync(pendingPath, "utf8"));
    expect(marker.txHash).to.equal(verifiedHash);
    expect(await nonceOf()).to.equal(before);
  });

  it("keeps the marker when the node reports a different hash from the verified one", async function () {
    const fakeHash = "0x" + "ab".repeat(32);
    const outcome = await run({
      broadcast: async () => ({ hash: fakeHash, wait: async () => null }),
    });
    expect(outcome.ok).to.equal(false);
    expect(outcome.error.message).to.match(/different transaction hash/);
    expect(fs.existsSync(recordPath)).to.equal(false);
    expect(pendingLib.pendingExists(pendingPath)).to.equal(true);
  });

  it("never broadcasts when the broadcast function is the refusing spy (proves the spy works)", async function () {
    let calls = 0;
    const outcome = await run({
      signer: tamperedSigner(deployer, () => ({ value: 1n })),
      broadcast: async () => {
        calls += 1;
        throw new Error("must not be called");
      },
    });
    expect(outcome.ok).to.equal(false);
    expect(calls).to.equal(0);
  });
});
