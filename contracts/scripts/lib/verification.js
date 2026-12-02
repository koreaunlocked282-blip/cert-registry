/**
 * Read-only verification of a recorded deployment.
 *
 * This module must stay read-only. It holds no wallet, never deploys, and never calls
 * a state-changing function (addIssuer, removeIssuer, issue, revoke). Tests enforce this.
 * Dependencies are injected so tests can use the local Hardhat network.
 */
const lib = require("./config");
const { assertExpectedNetwork, assertExpectedChain } = require("./deployment");

/**
 * @param {object} opts
 * @param {object} opts.env                  environment object (RPC URL needed, key not needed)
 * @param {string} opts.networkName
 * @param {string} opts.expectedNetworkName
 * @param {number} opts.expectedChainId
 * @param {object} opts.ethers               Hardhat ethers or compatible; only provider and Contract are used
 * @param {object} opts.artifact             compiled artifact (abi, deployedBytecode)
 * @param {string} opts.recordPath           deployment record to check
 * @param {string[]} [opts.extraIssuers]     addresses to report as INFO for isIssuer
 * @returns {Promise<{checks: Array<{name: string, pass: boolean, detail: string}>, passed: boolean}>}
 * @throws {ConfigError} for wrong network, wrong chain, missing config, or missing record
 */
async function runVerification(opts) {
  const { env, networkName, expectedNetworkName, expectedChainId, ethers, artifact, recordPath, extraIssuers = [] } = opts;

  assertExpectedNetwork(networkName, expectedNetworkName);
  lib.loadDeployConfig(env, { needPrivateKey: false, needApiKey: false });

  // Fails if the record is missing or not valid JSON. Nothing is written.
  const record = lib.readDeploymentRecord(recordPath);

  const { chainId } = await ethers.provider.getNetwork();
  assertExpectedChain(chainId, expectedChainId);

  // Use the record address only if it is well-formed; otherwise a placeholder that has no code.
  const address = record.contractAddress && lib.isValidAddress(record.contractAddress)
    ? record.contractAddress
    : ethers.ZeroAddress;
  const contract = new ethers.Contract(address, artifact.abi, ethers.provider);

  const result = await lib.runDeploymentChecks({
    record,
    expectedChainId,
    getChainId: async () => (await ethers.provider.getNetwork()).chainId,
    getCode: (a) => ethers.provider.getCode(a),
    readAdmin: () => contract.admin(),
    readIsIssuer: (a) => contract.isIssuer(a),
    expectedRuntimeBytecode: artifact.deployedBytecode,
  });

  for (const issuer of extraIssuers) {
    let detail;
    try {
      const approved = await contract.isIssuer(issuer);
      detail = `${issuer} is ${approved ? "an approved issuer" : "not an approved issuer"}`;
    } catch {
      detail = `${issuer}: issuer status could not be read at this address`;
    }
    result.checks.push({ name: "INFO: issuer status", pass: true, detail });
  }

  return result;
}

module.exports = { runVerification };
