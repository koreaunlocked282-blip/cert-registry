/**
 * Sepolia deployment entry point for CertificateRegistry.
 *
 * PHASE 4A: prepared and tested locally. NOT run against Sepolia.
 * Running it spends real Sepolia test ETH and creates a contract. Do not run it
 * until Phase 4B is explicitly authorised (docs/DEPLOYMENT_GUIDE.md).
 *
 * Usage (Phase 4B only):
 *   npx hardhat run scripts/deploy.js --network sepolia
 *
 * The target is fixed in this file. There is no environment variable or flag that
 * changes the network or chain ID. Logic lives in scripts/lib/deployment.js.
 */
const readline = require("readline/promises");
const { ethers, network, artifacts } = require("hardhat");
const lib = require("./lib/config");
const { runDeployment } = require("./lib/deployment");

// Fixed deployment target. Do not make these configurable.
const TARGET_NETWORK_NAME = "sepolia";
const TARGET_CHAIN_ID = lib.SEPOLIA_CHAIN_ID;
const CONTRACT_FQN = "contracts/CertificateRegistry.sol:CertificateRegistry";

async function confirmTyped(preview) {
  console.log("=== Sepolia deployment preview (no transaction sent yet) ===");
  console.log(`Network:            ${preview.networkName}`);
  console.log(`Chain ID:           ${preview.chainId}`);
  console.log(`Deployer (admin):   ${preview.deployer}`);
  console.log(`Deployer balance:   ${preview.balanceEth} ETH`);
  console.log(`Predicted address:  ${preview.predictedAddress} (nonce ${preview.nonce})`);
  console.log(`Estimated gas:      ${preview.estimatedGas} (gas limit ${preview.gasLimit}, +${preview.marginPercent}% margin)`);
  console.log(`Fee cap (maxFee):   ${preview.maxFeePerGasWei} wei`);
  console.log(`Required (worst):   ${preview.requiredEth} ETH`);
  console.log(`Compiler:           ${preview.compilerVersion}`);
  console.log("Issuers:            none approved by this script.");

  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question("Type DEPLOY to send the transaction, anything else aborts: ");
    return answer.trim() === "DEPLOY";
  } finally {
    rl.close();
  }
}

async function main() {
  const build = await artifacts.getBuildInfo(CONTRACT_FQN);
  const compilerVersion = build.solcVersion;

  const result = await runDeployment({
    env: process.env,
    networkName: network.name,
    expectedNetworkName: TARGET_NETWORK_NAME,
    expectedChainId: TARGET_CHAIN_ID,
    ethers,
    getSigner: async () => (await ethers.getSigners())[0],
    compilerVersion,
    recordPath: lib.recordPathFor(TARGET_NETWORK_NAME),
    confirm: confirmTyped,
  });

  if (result.status === "aborted") {
    console.log("Aborted. No transaction was sent.");
    return;
  }

  const r = result.record;
  console.log("=== Deployment complete ===");
  console.log(`Contract address:   ${r.contractAddress}`);
  console.log(`Admin (read-back):  ${r.adminAddress}`);
  console.log(`Transaction hash:   ${r.deploymentTxHash}`);
  console.log(`Block number:       ${r.deploymentBlockNumber}`);
  console.log(`Record written:     contracts/deployments/${TARGET_NETWORK_NAME}.json`);
  console.log("Next: npm run verify:deployment (read-only).");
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
