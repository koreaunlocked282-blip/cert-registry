/**
 * ONE read-only command to run after contracts/.env is configured.
 *
 * Checks: network, RPC shape, admin key (address derived locally), issuer address,
 * admin != issuer, no existing record, chain ID 11155111, admin and issuer balances,
 * live deployment gas estimate and fees, and an Etherscan key presence note.
 *
 * Sends NO transaction. Writes NO file. Prints no private key, recovery phrase,
 * RPC URL path, or API key. Addresses are public and are shown.
 *
 * Usage (from the contracts folder):
 *   npm run preflight:sepolia
 */
const fs = require("fs");
const path = require("path");
const { ethers, network, artifacts } = require("hardhat");
const lib = require("./lib/config");
const { runSepoliaPreflight } = require("./lib/preflight");

const ENV_FILE = path.join(__dirname, "..", ".env");
if (fs.existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE);
}

async function main() {
  const artifact = await artifacts.readArtifact("CertificateRegistry");

  const result = await runSepoliaPreflight({
    env: process.env,
    ethers,
    networkName: network.name,
    expectedNetworkName: "sepolia",
    expectedChainId: lib.SEPOLIA_CHAIN_ID,
    recordPath: lib.recordPathFor("sepolia"),
    deployData: artifact.bytecode,
  });

  const secrets = [process.env.DEPLOYER_PRIVATE_KEY, process.env.SEPOLIA_RPC_URL, process.env.ETHERSCAN_API_KEY];
  console.log("=== Sepolia preflight (read-only, no transaction) ===");
  if (result.adminAddress) console.log(`Admin address:  ${result.adminAddress}`);
  if (result.issuerAddress) console.log(`Issuer address: ${result.issuerAddress}`);
  for (const c of result.checks) {
    const label = c.name.startsWith("INFO") ? "INFO" : c.pass ? "PASS" : "FAIL";
    console.log(`[${label}] ${c.name.replace(/^INFO: /, "")}: ${lib.redact(c.detail, secrets)}`);
  }
  console.log(`Overall: ${result.passed ? "PASS" : "FAIL"}`);
  if (result.passed) {
    console.log("Next: fund any short wallet (see docs/DEPLOYMENT_GUIDE.md section 4.4), then re-run this command.");
    console.log("Deployment is NOT started. It needs your explicit approval phrase.");
  } else {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("Preflight stopped with an error:");
  console.error(lib.redact(err && err.message ? err.message : String(err), [
    process.env.DEPLOYER_PRIVATE_KEY,
    process.env.SEPOLIA_RPC_URL,
    process.env.ETHERSCAN_API_KEY,
  ]));
  process.exitCode = 1;
});
