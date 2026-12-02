/**
 * Read-only check of a recorded Sepolia deployment.
 *
 * Reads contracts/deployments/<network>.json and checks, against the live chain:
 *   - connected chain ID is 11155111 and matches the record
 *   - the address has deployed bytecode with the expected size
 *   - admin() equals the recorded admin
 *   - the admin is not an issuer (informational)
 *
 * This script sends NO transactions. It needs no private key.
 * It never issues or revokes certificates.
 *
 * Usage:
 *   npx hardhat run scripts/verify-deployment.js --network sepolia
 */
const { ethers, network, artifacts } = require("hardhat");
const lib = require("./lib/config");

async function main() {
  const secrets = [process.env.SEPOLIA_RPC_URL, process.env.ETHERSCAN_API_KEY];

  if (network.name !== "sepolia") {
    throw new lib.ConfigError([`Refusing to check network "${network.name}". Use --network sepolia.`]);
  }

  // Needs only the RPC URL. The deployer key is not required for read-only checks.
  lib.loadDeployConfig(process.env, { needPrivateKey: false, needApiKey: false });

  const { chainId } = await ethers.provider.getNetwork();
  lib.assertSepolia(chainId);

  const record = lib.readDeploymentRecord(lib.recordPathFor(network.name));
  const artifact = await artifacts.readArtifact("CertificateRegistry");
  const contract = new ethers.Contract(record.contractAddress || ethers.ZeroAddress, artifact.abi, ethers.provider);

  const { checks, passed } = await lib.runDeploymentChecks({
    record,
    expectedChainId: lib.SEPOLIA_CHAIN_ID,
    getChainId: async () => (await ethers.provider.getNetwork()).chainId,
    getCode: (address) => ethers.provider.getCode(address),
    readAdmin: () => contract.admin(),
    readIsIssuer: (address) => contract.isIssuer(address),
    expectedRuntimeBytecode: artifact.deployedBytecode,
  });

  console.log("=== Deployment verification (read-only) ===");
  for (const c of checks) {
    const label = c.name.startsWith("INFO") ? "INFO" : c.pass ? "PASS" : "FAIL";
    console.log(`[${label}] ${c.name}: ${lib.redact(c.detail, secrets)}`);
  }
  console.log(`Overall: ${passed ? "PASS" : "FAIL"}`);
  if (!passed) process.exitCode = 1;
}

main().catch((err) => {
  console.error("Verification stopped with an error:");
  console.error(lib.redact(err && err.message ? err.message : String(err), [
    process.env.SEPOLIA_RPC_URL,
    process.env.ETHERSCAN_API_KEY,
  ]));
  process.exitCode = 1;
});
