/**
 * Verification service selection tests. LOCAL ONLY. No network request.
 *
 * Rules under test:
 * - No ETHERSCAN_API_KEY: Sourcify only (no account or key needed), Etherscan disabled.
 * - ETHERSCAN_API_KEY set: Etherscan only, Sourcify disabled (previous behaviour).
 * - Deployment never reads the Etherscan key, so a missing key does not block deployment.
 */
const { expect } = require("chai");
const hre = require("hardhat");
const { TASK_VERIFY_GET_VERIFICATION_SUBTASKS } = require("@nomicfoundation/hardhat-verify/internal/task-names");
const lib = require("../scripts/lib/config");

describe("Verification service selection (pure)", function () {
  it("uses Sourcify and disables Etherscan when no key is configured", function () {
    expect(lib.resolveVerificationServices(undefined)).to.deep.equal({ etherscanEnabled: false, sourcifyEnabled: true });
    expect(lib.resolveVerificationServices("")).to.deep.equal({ etherscanEnabled: false, sourcifyEnabled: true });
  });

  it("uses Etherscan and disables Sourcify when a key is set", function () {
    expect(lib.resolveVerificationServices("ABCDEFGHIJKLMNOPQRST")).to.deep.equal({
      etherscanEnabled: true,
      sourcifyEnabled: false,
    });
  });

  it("keeps Etherscan on for a malformed key so the guard reports it, instead of switching silently", function () {
    const result = lib.resolveVerificationServices("bad key!");
    expect(result.etherscanEnabled).to.equal(true);
    expect(result.sourcifyEnabled).to.equal(false);
  });

  it("never returns or includes the key value", function () {
    const key = "ABCDEFGHIJKLMNOPQRST";
    expect(JSON.stringify(lib.resolveVerificationServices(key))).to.not.include(key);
  });
});

describe("Verification service selection (Hardhat config)", function () {
  it("matches the resolver for the current environment", function () {
    const expected = lib.resolveVerificationServices(process.env.ETHERSCAN_API_KEY);
    expect(hre.config.etherscan.enabled).to.equal(expected.etherscanEnabled);
    expect(hre.config.sourcify.enabled).to.equal(expected.sourcifyEnabled);
  });

  it("keeps exactly one verification service enabled", function () {
    expect(hre.config.etherscan.enabled !== hre.config.sourcify.enabled).to.equal(true);
  });

  it("lists only the enabled verification subtasks", async function () {
    const subtasks = await hre.run(TASK_VERIFY_GET_VERIFICATION_SUBTASKS);
    const labels = subtasks.map((s) => s.label);
    if (hre.config.sourcify.enabled) {
      expect(labels).to.include("Sourcify");
      expect(labels).to.not.include("Etherscan");
    } else {
      expect(labels).to.include("Etherscan");
      expect(labels).to.not.include("Sourcify");
    }
  });

  it("does not require an Etherscan key for deployment config", function () {
    expect(() => lib.loadDeployConfig({ SEPOLIA_RPC_URL: "https://example-sepolia.test/v1", DEPLOYER_PRIVATE_KEY: "0x" + "11".repeat(32) }, { needPrivateKey: true, needApiKey: false })).to.not.throw();
  });
});
