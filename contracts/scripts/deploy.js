/**
 * Sepolia deployment script for CertificateRegistry.
 *
 * PHASE 4A: this file is prepared but has NOT been run against Sepolia.
 * Running it spends real Sepolia test ETH and creates a contract. Do not run it
 * until Phase 4B is explicitly authorised (docs/DEPLOYMENT_GUIDE.md).
 *
 * Usage (only after Phase 4B approval):
 *   npx hardhat run scripts/deploy.js --network sepolia
 *
 * Safety properties:
 *  - Refuses any network other than "sepolia".
 *  - Refuses if SEPOLIA_RPC_URL or DEPLOYER_PRIVATE_KEY is missing or malformed.
 *  - Refuses unless the connected chain ID is 11155111.
 *  - The deployer becomes the immutable admin. Issuers are NOT approved by this script.
 *  - Asks for typed confirmation. Non-interactive runs abort.
 *  - Refuses to start if a deployment record already exists, and never overwrites one.
 *  - Never prints the private key, RPC URL, or API key.
 */
const readline = require("readline/promises");
const fs = require("fs");
const { ethers, network, config } = require("hardhat");
const lib = require("./lib/config");

const CONTRACT_NAME = "CertificateRegistry";

async function confirmTyped(question) {
  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(question);
    return answer.trim() === "DEPLOY";
  } finally {
    rl.close();
  }
}

async function main() {
  // Hardhat itself never prints these, but errors from providers might. Used for redaction.
  const secrets = [process.env.DEPLOYER_PRIVATE_KEY, process.env.SEPOLIA_RPC_URL, process.env.ETHERSCAN_API_KEY];

  if (network.name !== "sepolia") {
    throw new lib.ConfigError([
      `Refusing to deploy on network "${network.name}". This script runs only with --network sepolia.`,
    ]);
  }

  // Throws ConfigError with one line per problem. No values are included.
  lib.loadDeployConfig(process.env, { needPrivateKey: true, needApiKey: false });

  const recordPath = lib.recordPathFor(network.name);
  if (fs.existsSync(recordPath)) {
    throw new lib.ConfigError([
      "A Sepolia deployment record already exists (contracts/deployments/sepolia.json). Nothing was deployed.",
      "If you intend a new deployment, move the old record aside manually first. Do not delete it silently.",
    ]);
  }

  const { chainId } = await ethers.provider.getNetwork();
  lib.assertSepolia(chainId);

  const [deployer] = await ethers.getSigners();
  if (!deployer) {
    throw new lib.ConfigError(["No deployer signer. Check DEPLOYER_PRIVATE_KEY."]);
  }

  const balance = await ethers.provider.getBalance(deployer.address);
  const nonce = await ethers.provider.getTransactionCount(deployer.address);
  const predicted = ethers.getCreateAddress({ from: deployer.address, nonce });

  console.log("=== Sepolia deployment preview (no transaction sent yet) ===");
  console.log(`Network:            ${network.name}`);
  console.log(`Chain ID:           ${chainId}`);
  console.log(`Deployer (admin):   ${deployer.address}`);
  console.log(`Deployer balance:   ${ethers.formatEther(balance)} ETH`);
  console.log(`Predicted address:  ${predicted} (nonce ${nonce})`);
  console.log(`Compiler:           ${config.solidity.version}`);
  console.log("Issuers:            none approved by this script (approve later, explicitly).");

  if (balance === 0n) {
    throw new lib.ConfigError(["Deployer balance is 0. Fund the admin test wallet from a Sepolia faucet first."]);
  }

  const ok = await confirmTyped('Type DEPLOY to send the transaction, anything else aborts: ');
  if (!ok) {
    console.log("Aborted. No transaction was sent.");
    return;
  }

  const Factory = await ethers.getContractFactory(CONTRACT_NAME, deployer);
  const contract = await Factory.deploy();
  const deployTx = contract.deploymentTransaction();
  console.log(`Submitted deployment transaction: ${deployTx.hash}`);

  await contract.waitForDeployment();
  const receipt = await deployTx.wait();
  const contractAddress = await contract.getAddress();

  // Read-back: the admin recorded on-chain must be the deployer.
  const onChainAdmin = await contract.admin();
  if (onChainAdmin.toLowerCase() !== deployer.address.toLowerCase()) {
    // Do not write a record for a contract whose admin is wrong.
    throw new lib.ConfigError([
      `admin() read-back is ${onChainAdmin}, not the deployer. No deployment record was written.`,
      `Contract address ${contractAddress} exists on Sepolia. Investigate before any further action.`,
    ]);
  }

  const record = lib.buildDeploymentRecord({
    network: network.name,
    chainId,
    contractAddress,
    adminAddress: onChainAdmin,
    deploymentTxHash: deployTx.hash,
    deploymentBlockNumber: receipt.blockNumber,
    compilerVersion: config.solidity.version,
    deploymentTimestamp: new Date().toISOString(),
  });

  lib.writeDeploymentRecordSafe(recordPath, record);

  console.log("=== Deployment complete ===");
  console.log(`Contract address:   ${contractAddress}`);
  console.log(`Admin (read-back):  ${onChainAdmin}`);
  console.log(`Transaction hash:   ${deployTx.hash}`);
  console.log(`Block number:       ${receipt.blockNumber}`);
  console.log(`Record written:     contracts/deployments/${network.name}.json`);
  console.log("Next: npx hardhat run scripts/verify-deployment.js --network sepolia");
}

main().catch((err) => {
  console.error("Deployment stopped with an error:");
  console.error(lib.redact(err && err.message ? err.message : String(err), [
    process.env.DEPLOYER_PRIVATE_KEY,
    process.env.SEPOLIA_RPC_URL,
    process.env.ETHERSCAN_API_KEY,
  ]));
  process.exitCode = 1;
});
