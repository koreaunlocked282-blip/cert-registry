/**
 * Status and recovery for a pending deployment marker. Sepolia only.
 *
 * Usage (from the contracts folder):
 *   npm run recover:sepolia
 *
 * What it does:
 *   - Reads the pending marker. If there is none, it says so and stops.
 *   - Checks the chain (read-only). It writes the deployment record ONLY when the chain proves
 *     the deployment: code at the predicted address, admin equal to the deployer, a successful
 *     receipt at that address, and a record that passes the shape check. Then it removes the marker.
 *   - It never sends a transaction and never overwrites a record.
 *
 * Optional, explicit switches (set in the same PowerShell session before running):
 *   $env:RECOVER_REPORT_ONLY = "1"       report only; write nothing
 *   $env:RECOVER_DISCARD_UNMINED = "1"   remove the marker when the node REJECTED the send before
 *                                        broadcast (nonce unused, no contract). Use only after you
 *                                        have confirmed the transaction is not in the mempool.
 */
const fs = require("fs");
const path = require("path");
const { ethers, network, artifacts } = require("hardhat");
const lib = require("./lib/config");
const pendingLib = require("./lib/pending");
const { recoverDeployment, providerChainAdapter } = require("./lib/recovery");

const ENV_FILE = path.join(__dirname, "..", ".env");
if (fs.existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE);
}

const SUCCESS_STATES = new Set(["no-pending", "record-only", "already-recorded", "recovered", "discarded", "verified"]);

async function main() {
  if (network.name !== "sepolia") {
    throw new Error(`Refusing to run on network "${network.name}". Use --network sepolia.`);
  }
  const recordPath = lib.recordPathFor("sepolia");
  const pendingPath = pendingLib.pendingPathForRecord(recordPath);
  const artifact = await artifacts.readArtifact("CertificateRegistry");
  const build = await artifacts.getBuildInfo("contracts/CertificateRegistry.sol:CertificateRegistry");

  const result = await recoverDeployment({
    recordPath,
    pendingPath,
    network: "sepolia",
    expectedChainId: lib.SEPOLIA_CHAIN_ID,
    compilerVersion: build.solcVersion,
    chain: providerChainAdapter(ethers),
    expectedRuntimeLength: (artifact.deployedBytecode.length - 2) / 2,
    apply: process.env.RECOVER_REPORT_ONLY !== "1",
    discardUnmined: process.env.RECOVER_DISCARD_UNMINED === "1",
  });

  console.log("=== Sepolia deployment recovery ===");
  console.log(`State:  ${result.state}`);
  console.log(result.detail);
  if (result.recorded) {
    console.log(`Record written: contracts/deployments/sepolia.json (contract ${result.record.contractAddress})`);
  }
  if (!SUCCESS_STATES.has(result.state)) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("Recovery stopped with an error. Nothing was sent.");
  console.error(lib.redact(err && err.message ? err.message : String(err), [
    process.env.DEPLOYER_PRIVATE_KEY,
    process.env.SEPOLIA_RPC_URL,
    process.env.ETHERSCAN_API_KEY,
  ]));
  process.exitCode = 1;
});
