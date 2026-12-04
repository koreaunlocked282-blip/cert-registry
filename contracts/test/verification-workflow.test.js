/**
 * Read-only verification workflow tests (LOCAL Hardhat network only).
 *
 * Uses the real CertificateRegistry and Hardhat's local accounts. No Sepolia connection,
 * no real key, no real RPC URL. Each test starts from a fresh fixture.
 */
const { localWallet } = require("./support/local-wallet");
const { expect } = require("chai");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ethers, artifacts } = require("hardhat");
const lib = require("../scripts/lib/config");
const { runDeployment } = require("../scripts/lib/deployment");
const { runVerification } = require("../scripts/lib/verification");

const FAKE_RPC = "https://sepolia.example-provider.invalid/v2/TEST_ONLY_PATH";
const FAKE_KEY = "0x" + "ab".repeat(32);
const LOCAL_CHAIN_ID = 31337;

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

async function fixture() {
  const deployer = await localWallet();
  const [, outsider, issuer] = await ethers.getSigners();
  const artifact = await artifacts.readArtifact("CertificateRegistry");
  const compilerVersion = (await artifacts.getBuildInfo("contracts/CertificateRegistry.sol:CertificateRegistry")).solcVersion;

  // A real deployment, recorded with the real workflow, into a temp folder.
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-wf-"));
  const recordPath = path.join(tmpDir, "local-test.json");
  const { record } = await runDeployment({ allowTestReferences: true,
    env: { SEPOLIA_RPC_URL: FAKE_RPC, DEPLOYER_PRIVATE_KEY: FAKE_KEY },
    networkName: "hardhat",
    expectedNetworkName: "hardhat",
    expectedChainId: LOCAL_CHAIN_ID,
    ethers,
    signer: deployer,
    compilerVersion,
    recordPath,
    confirm: async () => true,
  });

  // A second, different contract with a different admin, to act as "wrong address".
  const Factory = await ethers.getContractFactory("CertificateRegistry", outsider);
  const other = await Factory.deploy();
  await other.waitForDeployment();

  return { deployer, outsider, issuer, artifact, record, recordPath, tmpDir, otherAddress: await other.getAddress() };
}

function verify(f, overrides = {}) {
  return runVerification({
    env: { SEPOLIA_RPC_URL: FAKE_RPC },
    networkName: "hardhat",
    expectedNetworkName: "hardhat",
    expectedChainId: LOCAL_CHAIN_ID,
    ethers,
    artifact: f.artifact,
    recordPath: f.recordPath,
    ...overrides,
  });
}

function check(result, prefix) {
  const c = result.checks.find((x) => x.name.startsWith(prefix));
  expect(c, `check "${prefix}" present`).to.not.be.undefined;
  return c;
}

describe("Verification workflow (local, read-only)", function () {
  let f;

  beforeEach(async function () {
    f = await fixture();
  });

  afterEach(function () {
    fs.rmSync(f.tmpDir, { recursive: true, force: true });
  });

  it("passes for a correct chain ID, bytecode, admin, and valid metadata", async function () {
    const result = await verify(f);
    expect(result.passed).to.equal(true);
    expect(check(result, "Connected chain ID").pass).to.equal(true);
    expect(check(result, "Contract address has deployed bytecode").pass).to.equal(true);
    expect(check(result, "Deployed code size").pass).to.equal(true);
    expect(check(result, "admin() matches").pass).to.equal(true);
    expect(check(result, "Record has all required fields").pass).to.equal(true);
  });

  it("refuses a wrong chain ID (fail-fast, before reading contract state)", async function () {
    await expectReject(() => verify(f, { expectedChainId: 11155111 }), /does not match expected 11155111/);
  });

  it("refuses a wrong network name", async function () {
    await expectReject(() => verify(f, { networkName: "localhost" }), /requires "hardhat"/);
  });

  it("reports a FAIL for missing contract bytecode, without crashing", async function () {
    const badRecord = { ...f.record, contractAddress: f.outsider.address };
    fs.writeFileSync(f.recordPath, JSON.stringify(badRecord));
    const result = await verify(f);
    expect(result.passed).to.equal(false);
    expect(check(result, "Contract address has deployed bytecode").pass).to.equal(false);
    expect(check(result, "admin() matches").pass).to.equal(false);
  });

  it("reports PASS for existing contract bytecode at the recorded address", async function () {
    const result = await verify(f);
    expect(check(result, "Contract address has deployed bytecode").detail).to.equal("bytecode present");
  });

  it("reports a FAIL when the recorded admin is incorrect", async function () {
    fs.writeFileSync(f.recordPath, JSON.stringify({ ...f.record, adminAddress: f.outsider.address }));
    const result = await verify(f);
    expect(result.passed).to.equal(false);
    expect(check(result, "admin() matches").pass).to.equal(false);
    expect(check(result, "Contract address has deployed bytecode").pass).to.equal(true);
  });

  it("reports the correct admin as PASS", async function () {
    const result = await verify(f);
    expect(check(result, "admin() matches").detail).to.include(f.deployer.address);
  });

  it("reports missing deployment metadata as an error", async function () {
    const missingPath = path.join(f.tmpDir, "does-not-exist.json");
    await expectReject(() => verify(f, { recordPath: missingPath }), /No deployment record found/);
  });

  it("fails on incomplete metadata without touching the chain", async function () {
    fs.writeFileSync(f.recordPath, JSON.stringify({ network: "hardhat", contractAddress: f.record.contractAddress }));
    const result = await verify(f);
    expect(result.passed).to.equal(false);
    expect(result.checks).to.have.length(1);
    expect(check(result, "Record has all required fields").pass).to.equal(false);
  });

  it("reports malformed metadata JSON as an error and leaves the file unchanged", async function () {
    fs.writeFileSync(f.recordPath, "{ broken");
    await expectReject(() => verify(f), /not valid JSON/);
    expect(fs.readFileSync(f.recordPath, "utf8")).to.equal("{ broken");
  });

  it("reports a FAIL for an incorrect contract address (a different deployed contract)", async function () {
    fs.writeFileSync(f.recordPath, JSON.stringify({ ...f.record, contractAddress: f.otherAddress }));
    const result = await verify(f);
    expect(result.passed).to.equal(false);
    // Different contract has a different admin (outsider), so the admin check catches it.
    expect(check(result, "admin() matches").pass).to.equal(false);
  });

  it("reports a FAIL for a malformed contract address without crashing", async function () {
    fs.writeFileSync(f.recordPath, JSON.stringify({ ...f.record, contractAddress: "0x1234" }));
    const result = await verify(f);
    expect(result.passed).to.equal(false);
    expect(check(result, "Record has all required fields").pass).to.equal(false);
  });

  it("reports issuer status as INFO: admin not an issuer by default", async function () {
    const result = await verify(f);
    const info = check(result, "INFO: admin approved as issuer?");
    expect(info.pass).to.equal(true);
    expect(info.detail).to.include("no (expected)");
  });

  it("reports issuer status as INFO: admin flagged when approved as issuer", async function () {
    const Deployed = await ethers.getContractAt("CertificateRegistry", f.record.contractAddress, f.deployer);
    await Deployed.addIssuer(f.deployer.address);
    const result = await verify(f);
    expect(result.passed).to.equal(true); // INFO does not change pass/fail
    expect(check(result, "INFO: admin approved as issuer?").detail).to.include("Review this");
  });

  it("reports issuer status for extra addresses as INFO lines", async function () {
    const Deployed = await ethers.getContractAt("CertificateRegistry", f.record.contractAddress, f.deployer);
    await Deployed.addIssuer(f.issuer.address);
    const result = await verify(f, { extraIssuers: [f.issuer.address, f.outsider.address] });
    const infos = result.checks.filter((c) => c.name === "INFO: issuer status");
    expect(infos).to.have.length(2);
    expect(infos[0].detail).to.include("an approved issuer");
    expect(infos[1].detail).to.include("not an approved issuer");
  });

  it("is read-only: no transaction, nonce unchanged, and no state change", async function () {
    const blockBefore = await ethers.provider.getBlockNumber();
    const nonceBefore = await ethers.provider.getTransactionCount(f.deployer.address);
    const recordBefore = fs.readFileSync(f.recordPath, "utf8");

    await verify(f, { extraIssuers: [f.issuer.address] });

    expect(await ethers.provider.getBlockNumber()).to.equal(blockBefore);
    expect(await ethers.provider.getTransactionCount(f.deployer.address)).to.equal(nonceBefore);
    expect(fs.readFileSync(f.recordPath, "utf8")).to.equal(recordBefore);
    const deployed = await ethers.getContractAt("CertificateRegistry", f.record.contractAddress);
    expect(await deployed.isIssuer(f.issuer.address)).to.equal(false);
  });

  it("verification module source contains no signer, deployment, or state-changing calls", function () {
    const src = fs.readFileSync(path.join(__dirname, "..", "scripts", "lib", "verification.js"), "utf8");
    const forbidden = /getSigners|getContractFactory|\.deploy\(|sendTransaction|\.addIssuer\(|\.removeIssuer\(|\.issue\(|\.revoke\(|\bsigner\b/;
    expect(src).to.not.match(forbidden);
  });

  it("verify-deployment.js sends nothing and needs no private key", function () {
    const src = fs.readFileSync(path.join(__dirname, "..", "scripts", "verify-deployment.js"), "utf8");
    expect(src).to.not.match(/DEPLOYER_PRIVATE_KEY/);
    expect(src).to.not.match(/getSigners|getContractFactory|\.deploy\(|sendTransaction/);
  });
});
