/**
 * Etherscan verification key guard tests. LOCAL ONLY.
 *
 * No test sends a request to Etherscan. The guard is tested with a missing, empty and
 * malformed key. The only "valid-looking" value is a test string, and it is never passed
 * through the hook, because the hook would continue to the real verification request.
 * Values are checked by message content, and no test prints a key.
 */
const { expect } = require("chai");
const hre = require("hardhat");
const { TASK_VERIFY_ETHERSCAN } = require("@nomicfoundation/hardhat-verify/internal/task-names");
const lib = require("../scripts/lib/config");

describe("Etherscan verification key guard (pure)", function () {
  it("rejects a missing key with a verification-specific message that names the variable", function () {
    expect(() => lib.assertEtherscanVerificationKey(undefined)).to.throw(lib.ConfigError, /Etherscan verification stopped/);
    expect(() => lib.assertEtherscanVerificationKey(undefined)).to.throw(lib.ConfigError, /ETHERSCAN_API_KEY is missing/);
  });

  it("rejects an empty key instead of passing an empty string to the plugin", function () {
    expect(() => lib.assertEtherscanVerificationKey("")).to.throw(lib.ConfigError, /ETHERSCAN_API_KEY is missing/);
  });

  it("rejects a malformed key without echoing the value", function () {
    const bad = "not a key!";
    let message = "";
    try {
      lib.assertEtherscanVerificationKey(bad);
    } catch (err) {
      message = err.message;
    }
    expect(message).to.match(/ETHERSCAN_API_KEY is malformed/);
    expect(message).to.not.include(bad);
  });

  it("accepts a key of the expected shape (test string only, never sent anywhere)", function () {
    expect(() => lib.assertEtherscanVerificationKey("A".repeat(34))).to.not.throw();
  });
});

describe("Etherscan verification hook (Hardhat task)", function () {
  let saved;

  beforeEach(function () {
    saved = hre.config.etherscan.apiKey;
  });

  afterEach(function () {
    hre.config.etherscan.apiKey = saved;
  });

  it("stops verification with a clear error when the configured key is empty", async function () {
    hre.config.etherscan.apiKey = "";
    let caught;
    try {
      // Hardhat validates required parameters before the hook runs. The address is a dummy
      // value, and the guard throws before any request is made.
      await hre.run(TASK_VERIFY_ETHERSCAN, { address: "0x" + "11".repeat(20), constructorArgsParams: [] });
    } catch (err) {
      caught = err;
    }
    expect(caught).to.be.instanceOf(lib.ConfigError);
    expect(caught.message).to.match(/Etherscan verification stopped/);
    expect(caught.message).to.match(/No verification request was sent/);
    expect(caught.message).to.match(/ETHERSCAN_API_KEY is missing/);
  });

  it("deployment does not need an Etherscan key: the deploy path passes with none set", async function () {
    // Config check used by runDeployment. needApiKey is false, so a missing key is not an error.
    const env = { SEPOLIA_RPC_URL: "https://sepolia.example-provider.invalid/v2/TEST_ONLY_PATH", DEPLOYER_PRIVATE_KEY: "0x" + "cd".repeat(32) };
    expect(() => lib.loadDeployConfig(env, { needPrivateKey: true, needApiKey: false })).to.not.throw();
  });
});
