/**
 * Tests for the Sepolia deployment workflow (Phase 4A).
 *
 * - No real private key, RPC URL or API key is used. Fake values have valid shape only.
 * - Network-facing checks run on the local Hardhat network with Hardhat's own accounts.
 * - No test sends a transaction to a public network.
 */
const { expect } = require("chai");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { ethers, artifacts } = require("hardhat");
const lib = require("../scripts/lib/config");

const FAKE_KEY = "0x" + "ab".repeat(32);
const FAKE_RPC = "https://sepolia.example-provider.invalid/v2/SECRET_PATH_TOKEN_12345";
const FAKE_API = "ABCDEFGHIJKLMNOPQRST1234";

function goodEnv(overrides = {}) {
  return { SEPOLIA_RPC_URL: FAKE_RPC, DEPLOYER_PRIVATE_KEY: FAKE_KEY, ETHERSCAN_API_KEY: FAKE_API, ...overrides };
}

function throwsConfigError(fn) {
  try {
    fn();
  } catch (err) {
    expect(err).to.be.instanceOf(lib.ConfigError);
    return err.message;
  }
  throw new Error("expected ConfigError, but nothing was thrown");
}

describe("Deployment config validation", function () {
  it("accepts a complete, well-formed environment", function () {
    const cfg = lib.loadDeployConfig(goodEnv(), { needPrivateKey: true, needApiKey: true });
    expect(cfg.rpcUrl).to.equal(FAKE_RPC);
    expect(cfg.privateKey).to.equal(FAKE_KEY);
    expect(cfg.etherscanKey).to.equal(FAKE_API);
  });

  it("rejects a missing RPC URL", function () {
    const msg = throwsConfigError(() => lib.loadDeployConfig(goodEnv({ SEPOLIA_RPC_URL: "" })));
    expect(msg).to.include("SEPOLIA_RPC_URL is missing");
  });

  it("rejects a missing deployer key", function () {
    const msg = throwsConfigError(() => lib.loadDeployConfig(goodEnv({ DEPLOYER_PRIVATE_KEY: "" })));
    expect(msg).to.include("DEPLOYER_PRIVATE_KEY is missing");
  });

  it("does not require the deployer key for read-only verification", function () {
    const cfg = lib.loadDeployConfig(goodEnv({ DEPLOYER_PRIVATE_KEY: "" }), { needPrivateKey: false });
    expect(cfg.privateKey).to.be.undefined;
  });

  it("requires the Etherscan key only when verification is requested", function () {
    lib.loadDeployConfig(goodEnv({ ETHERSCAN_API_KEY: "" }), { needApiKey: false });
    const msg = throwsConfigError(() => lib.loadDeployConfig(goodEnv({ ETHERSCAN_API_KEY: "" }), { needApiKey: true }));
    expect(msg).to.include("ETHERSCAN_API_KEY is missing");
  });

  it("rejects a malformed private key without echoing it", function () {
    const bad = "0x" + "zz".repeat(32);
    const msg = throwsConfigError(() => lib.loadDeployConfig(goodEnv({ DEPLOYER_PRIVATE_KEY: bad })));
    expect(msg).to.include("malformed");
    expect(msg).to.not.include(bad);
  });

  it("rejects a private key without the 0x prefix", function () {
    const msg = throwsConfigError(() => lib.loadDeployConfig(goodEnv({ DEPLOYER_PRIVATE_KEY: "ab".repeat(32) })));
    expect(msg).to.include("malformed");
  });

  it("rejects a malformed Etherscan key without echoing it", function () {
    const bad = "not-a-key!";
    const msg = throwsConfigError(() => lib.loadDeployConfig(goodEnv({ ETHERSCAN_API_KEY: bad }), { needApiKey: true }));
    expect(msg).to.include("ETHERSCAN_API_KEY is malformed");
    expect(msg).to.not.include(bad);
  });

  it("rejects plain http RPC URLs", function () {
    expect(lib.checkRpcUrl("http://sepolia.example.invalid")).to.include("https://");
  });

  it("rejects localhost RPC URLs", function () {
    expect(lib.checkRpcUrl("https://localhost:8545")).to.include("localhost");
    expect(lib.checkRpcUrl("https://127.0.0.1:8545")).to.include("localhost");
  });

  it("rejects URLs that look like mainnet endpoints", function () {
    expect(lib.checkRpcUrl("https://eth-mainnet.example.invalid/key")).to.include("mainnet");
  });

  it("rejects a string that is not a URL", function () {
    expect(lib.checkRpcUrl("not a url")).to.include("not a valid URL");
  });

  it("accepts a public https Sepolia endpoint", function () {
    expect(lib.checkRpcUrl(FAKE_RPC)).to.be.null;
  });

  it("does not read the environment when no config is supplied", function () {
    expect(() => lib.loadDeployConfig({}, { needPrivateKey: false })).to.throw(lib.ConfigError);
  });
});

describe("Wrong network and chain ID", function () {
  it("accepts Sepolia chain ID 11155111 as number and bigint", function () {
    expect(() => lib.assertSepolia(11155111)).to.not.throw();
    expect(() => lib.assertSepolia(11155111n)).to.not.throw();
  });

  it("refuses the local Hardhat chain ID 31337", function () {
    expect(() => lib.assertSepolia(31337)).to.throw(lib.ConfigError, /not Sepolia/);
  });

  it("refuses Ethereum mainnet chain ID 1", function () {
    expect(() => lib.assertSepolia(1)).to.throw(lib.ConfigError, /not Sepolia/);
  });

  it("refuses a chain ID that is one digit off", function () {
    expect(() => lib.assertSepolia(11155112)).to.throw(lib.ConfigError);
  });
});

describe("Secret redaction", function () {
  it("removes a known secret value", function () {
    const out = lib.redact(`failed with token ${FAKE_API} here`, [FAKE_API]);
    expect(out).to.not.include(FAKE_API);
    expect(out).to.include("[REDACTED]");
  });

  it("removes anything shaped like a 32-byte private key", function () {
    const out = lib.redact(`signer ${"0x" + "cd".repeat(32)} rejected`);
    expect(out).to.not.include("cd".repeat(32));
    expect(out).to.include("[REDACTED_KEY]");
  });

  it("keeps only protocol and host of URLs, dropping the path that may hold an API key", function () {
    const out = lib.redact(`could not reach ${FAKE_RPC}`);
    expect(out).to.include("https://sepolia.example-provider.invalid/[REDACTED_PATH]");
    expect(out).to.not.include("SECRET_PATH_TOKEN_12345");
  });

  it("leaves ordinary text unchanged", function () {
    expect(lib.redact("insufficient funds for gas")).to.equal("insufficient funds for gas");
  });
});

describe("Deployment record handling", function () {
  let tmpDir;

  beforeEach(function () {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-test-"));
  });

  afterEach(function () {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  function sampleRecord(overrides = {}) {
    return lib.buildDeploymentRecord({
      network: "sepolia",
      chainId: 11155111,
      contractAddress: "0x" + "11".repeat(20),
      adminAddress: "0x" + "22".repeat(20),
      deploymentTxHash: "0x" + "33".repeat(32),
      deploymentBlockNumber: 42,
      compilerVersion: "0.8.24",
      deploymentTimestamp: "2026-12-03T00:00:00.000Z",
      ...overrides,
    });
  }

  it("writes a new record once", function () {
    const file = path.join(tmpDir, "sepolia.json");
    lib.writeDeploymentRecordSafe(file, sampleRecord());
    const back = lib.readDeploymentRecord(file);
    expect(back.contractAddress).to.equal("0x" + "11".repeat(20));
    expect(back.chainId).to.equal(11155111);
  });

  it("refuses to overwrite an existing record and leaves it unchanged", function () {
    const file = path.join(tmpDir, "sepolia.json");
    lib.writeDeploymentRecordSafe(file, sampleRecord());
    const before = fs.readFileSync(file, "utf8");
    expect(() => lib.writeDeploymentRecordSafe(file, sampleRecord({ contractAddress: "0x" + "44".repeat(20) })))
      .to.throw(lib.ConfigError, /not overwritten/);
    expect(fs.readFileSync(file, "utf8")).to.equal(before);
  });

  it("reports malformed JSON without modifying the file", function () {
    const file = path.join(tmpDir, "sepolia.json");
    fs.writeFileSync(file, "{ not json");
    expect(() => lib.readDeploymentRecord(file)).to.throw(lib.ConfigError, /not valid JSON/);
    expect(fs.readFileSync(file, "utf8")).to.equal("{ not json");
  });

  it("reports a missing record file", function () {
    expect(() => lib.readDeploymentRecord(path.join(tmpDir, "nope.json"))).to.throw(lib.ConfigError, /No deployment record/);
  });

  it("flags missing fields in a record", function () {
    const problems = lib.validateRecordShape({ network: "sepolia" });
    expect(problems.join(" ")).to.include("missing field: contractAddress");
  });

  it("flags a malformed contract address in a record", function () {
    const problems = lib.validateRecordShape(sampleRecord({ contractAddress: "0x1234" }));
    expect(problems.join(" ")).to.include("contractAddress is not a valid address");
  });

  it("rejects a network name that could escape the deployments folder", function () {
    expect(() => lib.recordPathFor("../secrets")).to.throw(/Invalid network name/);
    expect(lib.recordPathFor("sepolia")).to.match(/deployments[\\/]sepolia\.json$/);
  });
});

describe("Post-deployment checks against a local deployment", function () {
  let contract;
  let admin;
  let outsider;
  let artifact;

  beforeEach(async function () {
    [admin, outsider] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("CertificateRegistry", admin);
    contract = await Factory.deploy();
    await contract.waitForDeployment();
    artifact = await artifacts.readArtifact("CertificateRegistry");
  });

  function recordFor(addr, adminAddr, chainId = 31337) {
    return lib.buildDeploymentRecord({
      network: "hardhat",
      chainId,
      contractAddress: addr,
      adminAddress: adminAddr,
      deploymentTxHash: "0x" + "55".repeat(32),
      deploymentBlockNumber: 1,
      compilerVersion: "0.8.24",
      deploymentTimestamp: "2026-12-03T00:00:00.000Z",
    });
  }

  function depsFor(record, expectedChainId = 31337) {
    return {
      record,
      expectedChainId,
      getChainId: async () => (await ethers.provider.getNetwork()).chainId,
      getCode: (a) => ethers.provider.getCode(a),
      readAdmin: () => contract.admin(),
      readIsIssuer: (a) => contract.isIssuer(a),
      expectedRuntimeBytecode: artifact.deployedBytecode,
    };
  }

  it("passes for a correct deployment with the recorded admin", async function () {
    const addr = await contract.getAddress();
    const res = await lib.runDeploymentChecks(depsFor(recordFor(addr, admin.address)));
    expect(res.passed).to.equal(true);
    expect(res.checks.every((c) => c.pass)).to.equal(true);
  });

  it("fails when admin() does not match the recorded admin", async function () {
    const addr = await contract.getAddress();
    const res = await lib.runDeploymentChecks(depsFor(recordFor(addr, outsider.address)));
    expect(res.passed).to.equal(false);
    expect(res.checks.find((c) => c.name.startsWith("admin()")).pass).to.equal(false);
  });

  it("fails when there is no bytecode at the recorded address", async function () {
    const res = await lib.runDeploymentChecks(depsFor(recordFor(outsider.address, admin.address)));
    expect(res.passed).to.equal(false);
    expect(res.checks.find((c) => c.name.startsWith("Contract address")).pass).to.equal(false);
  });

  it("fails when the chain ID is not the expected Sepolia chain", async function () {
    const addr = await contract.getAddress();
    const res = await lib.runDeploymentChecks(depsFor(recordFor(addr, admin.address, 11155111), 11155111));
    expect(res.passed).to.equal(false);
    const chainCheck = res.checks.find((c) => c.name.startsWith("Connected chain ID"));
    expect(chainCheck.pass).to.equal(false);
  });

  it("fails when the deployed code size does not match the artifact", async function () {
    const addr = await contract.getAddress();
    const deps = depsFor(recordFor(addr, admin.address));
    deps.expectedRuntimeBytecode = "0x6001";
    const res = await lib.runDeploymentChecks(deps);
    expect(res.passed).to.equal(false);
    expect(res.checks.find((c) => c.name.startsWith("Deployed code size")).pass).to.equal(false);
  });

  it("fails on a record with missing fields before touching the network", async function () {
    const res = await lib.runDeploymentChecks({ ...depsFor({ network: "hardhat" }) });
    expect(res.passed).to.equal(false);
    expect(res.checks).to.have.length(1);
  });

  it("reports the admin as an INFO line, not a pass/fail, and it is not an issuer by default", async function () {
    const addr = await contract.getAddress();
    const res = await lib.runDeploymentChecks(depsFor(recordFor(addr, admin.address)));
    const info = res.checks.find((c) => c.name.startsWith("INFO"));
    expect(info.detail).to.include("no");
  });

  it("does not approve or revoke anything during checks", async function () {
    const addr = await contract.getAddress();
    await lib.runDeploymentChecks(depsFor(recordFor(addr, admin.address)));
    expect(await contract.isIssuer(admin.address)).to.equal(false);
    expect(await contract.isIssuer(outsider.address)).to.equal(false);
  });
});

describe("Deployment script safety (Hardhat network, no transaction)", function () {
  it("the deploy script exists and is syntactically loadable", function () {
    expect(fs.existsSync(path.join(__dirname, "..", "scripts", "deploy.js"))).to.equal(true);
    expect(() => require("child_process").execFileSync(process.execPath, ["--check", path.join(__dirname, "..", "scripts", "deploy.js")])).to.not.throw();
  });

  it("the verify script exists and is syntactically loadable", function () {
    expect(fs.existsSync(path.join(__dirname, "..", "scripts", "verify-deployment.js"))).to.equal(true);
    expect(() => require("child_process").execFileSync(process.execPath, ["--check", path.join(__dirname, "..", "scripts", "verify-deployment.js")])).to.not.throw();
  });
});
