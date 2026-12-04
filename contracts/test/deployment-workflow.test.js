/**
 * Deployment workflow integration tests (LOCAL Hardhat network only).
 *
 * These tests run the real deployment workflow (scripts/lib/deployment.js) against the
 * in-process Hardhat network. They do NOT connect to Sepolia, use no real key or RPC URL,
 * and send no live transaction. The expected target here is the local "hardhat" network,
 * injected by the test. The production entry point (scripts/deploy.js) is fixed to Sepolia;
 * a static test below checks that it stays that way.
 */
const { localWallet } = require("./support/local-wallet");
const { expect } = require("chai");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ethers, artifacts, network } = require("hardhat");
const { loadFixture } = require("@nomicfoundation/hardhat-network-helpers");
const lib = require("../scripts/lib/config");

async function expectReject(fn, pattern) {
  try {
    await fn();
  } catch (err) {
    expect(err).to.be.instanceOf(lib.ConfigError);
    expect(err.message).to.match(pattern);
    return;
  }
  throw new Error("expected a ConfigError rejection, but the call succeeded");
}
const { runDeployment } = require("../scripts/lib/deployment");

const FAKE_KEY = "0x" + "ab".repeat(32);
const FAKE_RPC = "https://sepolia.example-provider.invalid/v2/TEST_ONLY_PATH";
const LOCAL_CHAIN_ID = 31337;

const validEnv = () => ({ SEPOLIA_RPC_URL: FAKE_RPC, DEPLOYER_PRIVATE_KEY: FAKE_KEY });

async function localFixture() {
  const deployer = await localWallet();
  const [, outsider] = await ethers.getSigners();
  return { deployer, outsider };
}

describe("Deployment workflow (local integration, Hardhat network only)", function () {
  let tmpDir;
  let recordPath;
  let deployer;
  let outsider;
  let compilerVersion;

  beforeEach(async function () {
    ({ deployer, outsider } = await loadFixture(localFixture));
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-wf-"));
    recordPath = path.join(tmpDir, "local-test.json");
    compilerVersion = (await artifacts.getBuildInfo("contracts/CertificateRegistry.sol:CertificateRegistry")).solcVersion;
  });

  afterEach(function () {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function run(overrides = {}) {
    return runDeployment({ allowTestReferences: true,
      env: validEnv(),
      networkName: "hardhat",
      expectedNetworkName: "hardhat",
      expectedChainId: LOCAL_CHAIN_ID,
      ethers,
      signer: deployer,
      compilerVersion,
      recordPath,
      confirm: async () => true,
      ...overrides,
    });
  }

  it("runs the successful path end to end and writes metadata", async function () {
    const logged = [];
    const { status, record } = await run({ log: (p) => logged.push(p) });

    expect(status).to.equal("deployed");
    expect(logged).to.have.length(1);
    expect(logged[0].deployer).to.equal(deployer.address);
    expect(fs.existsSync(recordPath)).to.equal(true);
    expect(lib.validateRecordShape(record)).to.deep.equal([]);
  });

  it("deploys the actual CertificateRegistry with bytecode at the recorded address", async function () {
    const { record } = await run();
    const code = await ethers.provider.getCode(record.contractAddress);
    expect(code).to.not.equal("0x");

    const artifact = await artifacts.readArtifact("CertificateRegistry");
    const deployed = await ethers.getContractAt("CertificateRegistry", record.contractAddress);
    expect(await deployed.admin()).to.equal(deployer.address);
    expect(code.length).to.equal(artifact.deployedBytecode.length);
  });

  it("makes the deployer the admin, and admin cannot be changed by any function", async function () {
    const { record } = await run();
    const deployed = await ethers.getContractAt("CertificateRegistry", record.contractAddress);

    expect(record.adminAddress).to.equal(deployer.address);
    expect(await deployed.admin()).to.equal(deployer.address);

    const artifact = await artifacts.readArtifact("CertificateRegistry");
    const fnNames = artifact.abi.filter((f) => f.type === "function").map((f) => f.name);
    for (const forbidden of ["setAdmin", "transferAdmin", "changeAdmin", "transferOwnership"]) {
      expect(fnNames).to.not.include(forbidden);
    }

    // A non-admin cannot approve issuers, and admin stays the same afterwards.
    await expect(deployed.connect(outsider).addIssuer(outsider.address)).to.be.reverted;
    expect(await deployed.admin()).to.equal(deployer.address);
  });

  it("writes metadata with the correct address, admin, chain ID, tx hash, block and compiler version", async function () {
    const { record } = await run();
    const onDisk = lib.readDeploymentRecord(recordPath);

    expect(onDisk).to.deep.equal(record);
    expect(onDisk.contractAddress).to.equal(ethers.getAddress(onDisk.contractAddress));

    const deployed = await ethers.getContractAt("CertificateRegistry", onDisk.contractAddress);
    expect(onDisk.adminAddress).to.equal(await deployed.admin());
    expect(onDisk.chainId).to.equal(LOCAL_CHAIN_ID);
    expect(onDisk.network).to.equal("hardhat");

    const receipt = await ethers.provider.getTransactionReceipt(onDisk.deploymentTxHash);
    expect(receipt).to.not.be.null;
    expect(receipt.blockNumber).to.equal(onDisk.deploymentBlockNumber);
    expect(receipt.contractAddress).to.equal(onDisk.contractAddress);
    expect(receipt.from).to.equal(deployer.address);

    expect(onDisk.compilerVersion).to.equal("0.8.24");
    expect(onDisk.compilerVersion).to.equal(compilerVersion);
    expect(Number.isNaN(Date.parse(onDisk.deploymentTimestamp))).to.equal(false);
  });

  it("does not overwrite an existing record, and sends no transaction when it refuses", async function () {
    await run();
    const before = fs.readFileSync(recordPath, "utf8");
    const nonceBefore = await ethers.provider.getTransactionCount(deployer.address);

    let thrown;
    try {
      await run();
    } catch (err) {
      thrown = err;
    }
    expect(thrown).to.be.instanceOf(lib.ConfigError);
    expect(thrown.message).to.include("already exists");

    expect(fs.readFileSync(recordPath, "utf8")).to.equal(before);
    expect(await ethers.provider.getTransactionCount(deployer.address)).to.equal(nonceBefore);
  });

  it("sends nothing when the operator does not confirm", async function () {
    const nonceBefore = await ethers.provider.getTransactionCount(deployer.address);
    const { status } = await run({ confirm: async () => false });
    expect(status).to.equal("aborted");
    expect(fs.existsSync(recordPath)).to.equal(false);
    expect(await ethers.provider.getTransactionCount(deployer.address)).to.equal(nonceBefore);
  });

  it("refuses a network name other than the expected one, before any transaction", async function () {
    const nonceBefore = await ethers.provider.getTransactionCount(deployer.address);
    await expectReject(() => run({ networkName: "localhost" }), /requires "hardhat"/);
    expect(await ethers.provider.getTransactionCount(deployer.address)).to.equal(nonceBefore);
    expect(fs.existsSync(recordPath)).to.equal(false);
  });

  it("refuses a wrong chain ID before any transaction", async function () {
    const nonceBefore = await ethers.provider.getTransactionCount(deployer.address);
    await expectReject(() => run({ expectedChainId: 11155111 }), /does not match expected 11155111/);
    expect(await ethers.provider.getTransactionCount(deployer.address)).to.equal(nonceBefore);
    expect(fs.existsSync(recordPath)).to.equal(false);
  });

  it("refuses missing or malformed configuration before any transaction", async function () {
    const nonceBefore = await ethers.provider.getTransactionCount(deployer.address);
    await expectReject(() => run({ env: { DEPLOYER_PRIVATE_KEY: FAKE_KEY } }), /SEPOLIA_RPC_URL is missing/);
    await expectReject(() => run({ env: { SEPOLIA_RPC_URL: FAKE_RPC, DEPLOYER_PRIVATE_KEY: "0x12" } }), /malformed/);
    expect(await ethers.provider.getTransactionCount(deployer.address)).to.equal(nonceBefore);
  });

  it("does not obtain a signer before config and chain checks pass", async function () {
    let called = false;
    const getSigner = async () => {
      called = true;
      return deployer;
    };
    await expectReject(() => run({ signer: undefined, getSigner, env: {} }), /SEPOLIA_RPC_URL is missing/);
    expect(called).to.equal(false);
    await expectReject(() => run({ signer: undefined, getSigner, expectedChainId: 11155111 }), /does not match expected 11155111/);
    expect(called).to.equal(false);
  });

  it("refuses when there is no deployer signer", async function () {
    await expectReject(() => run({ signer: undefined }), /No deployer signer/);
  });

  it("does not write a record when admin() read-back is not the deployer, and keeps the pending marker", async function () {
    const realEthers = ethers;
    const wrapped = Object.create(realEthers);
    // The read-back reads admin() through getContractAt. Simulate a wrong admin there only.
    wrapped.getContractAt = async (...args) => {
      const real = await realEthers.getContractAt(...args);
      return new Proxy(real, {
        get(target, prop) {
          if (prop === "admin") return async () => outsider.address; // simulated wrong admin
          const v = target[prop];
          return typeof v === "function" ? v.bind(target) : v;
        },
      });
    };

    let thrown;
    try {
      await run({ ethers: wrapped });
    } catch (err) {
      thrown = err;
    }
    expect(thrown).to.be.instanceOf(lib.ConfigError);
    expect(thrown.message).to.include("admin() read-back");
    expect(thrown.message).to.include("No deployment record was written");
    expect(fs.existsSync(recordPath)).to.equal(false);
    // The transaction was broadcast, so the marker must remain for the next run to refuse.
    expect(fs.existsSync(recordPath.replace(/\.json$/, ".pending.json"))).to.equal(true);
  });

  it("uses only the injected Sepolia-independent target: the test never reaches Sepolia", function () {
    expect(network.name).to.equal("hardhat");
    expect(network.config.chainId).to.equal(LOCAL_CHAIN_ID);
  });
});

describe("Production entry points keep the Sepolia target fixed", function () {
  const scriptsDir = path.join(__dirname, "..", "scripts");

  it("deploy.js targets sepolia and the Sepolia chain ID, with no environment override", function () {
    const src = fs.readFileSync(path.join(scriptsDir, "deploy.js"), "utf8");
    expect(src).to.match(/const TARGET_NETWORK_NAME = "sepolia";/);
    expect(src).to.match(/const TARGET_CHAIN_ID = lib\.SEPOLIA_CHAIN_ID;/);
    expect(src).to.not.match(/process\.env\.(NETWORK|CHAIN_ID|TARGET)/);
  });

  it("verify-deployment.js targets sepolia and the Sepolia chain ID", function () {
    const src = fs.readFileSync(path.join(scriptsDir, "verify-deployment.js"), "utf8");
    expect(src).to.match(/const TARGET_NETWORK_NAME = "sepolia";/);
    expect(src).to.match(/const TARGET_CHAIN_ID = lib\.SEPOLIA_CHAIN_ID;/);
  });

  it("SEPOLIA_CHAIN_ID is 11155111", function () {
    expect(lib.SEPOLIA_CHAIN_ID).to.equal(11155111);
  });
});
