/**
 * Read-only check of the recorded Sepolia deployment.
 *
 * Checks, against the live chain: chain ID, deployed bytecode (size), admin(), and
 * issuer status (informational). Sends NO transactions, needs NO private key,
 * and never issues or revokes certificates.
 *
 * PHASE 4A: prepared and tested locally. Not run against Sepolia.
 *
 * Usage:
 *   npx hardhat run scripts/verify-deployment.js --network sepolia
 */
const { ethers, network, artifacts } = require("hardhat");
const lib = require("./lib/config");
const { runVerification } = require("./lib/verification");

const TARGET_NETWORK_NAME = "sepolia";
const TARGET_CHAIN_ID = lib.SEPOLIA_CHAIN_ID;

async function main() {
  const artifact = await artifacts.readArtifact("CertificateRegistry");

  const result = await runVerification({
    env: process.env,
    networkName: network.name,
    expectedNetworkName: TARGET_NETWORK_NAME,
    expectedChainId: TARGET_CHAIN_ID,
    ethers,
    artifact,
    recordPath: lib.recordPathFor(TARGET_NETWORK_NAME),
  });

  console.log("=== Deployment verification (read-only) ===");
  for (const c of result.checks) {
    const label = c.name.startsWith("INFO") ? "INFO" : c.pass ? "PASS" : "FAIL";
    console.log(`[${label}] ${c.name}: ${lib.redact(c.detail, [process.env.SEPOLIA_RPC_URL, process.env.ETHERSCAN_API_KEY])}`);
  }
  console.log(`Overall: ${result.passed ? "PASS" : "FAIL"}`);
  if (!result.passed) process.exitCode = 1;
}

main().catch((err) => {
  console.error("Verification stopped with an error:");
  console.error(lib.redact(err && err.message ? err.message : String(err), [
    process.env.SEPOLIA_RPC_URL,
    process.env.ETHERSCAN_API_KEY,
  ]));
  process.exitCode = 1;
});
