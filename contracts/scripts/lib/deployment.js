/**
 * Deployment workflow logic, with all external dependencies injected.
 *
 * The production entry point (scripts/deploy.js) passes the Sepolia target and the
 * real Hardhat objects. Tests pass a local target and Hardhat's local signers.
 * This module never reads a network name or chain ID from the environment.
 */
const fs = require("fs");
const lib = require("./config");
const { GAS_MARGIN_PERCENT, requiredDeploymentWei, evaluateBalance } = require("./gas");

/**
 * Default gas oracle: reads from the Hardhat provider. Only read-only RPC methods are used
 * (eth_getBalance, eth_getTransactionCount, eth_estimateGas, fee data). None sends a transaction.
 */
function providerGasOracle(ethers) {
  return {
    getBalance: (address) => ethers.provider.getBalance(address),
    getNonce: (address) => ethers.provider.getTransactionCount(address),
    estimateDeployGas: (tx) => ethers.provider.estimateGas(tx),
    getFeeData: () => ethers.provider.getFeeData(),
  };
}

/**
 * Runs one read-only preflight step. Any failure aborts with a ConfigError that names the
 * step, never the secret values. The caller stops, so no transaction is attempted.
 */
async function preflightStep(label, secrets, fn) {
  try {
    return await fn();
  } catch (err) {
    const reason = lib.redact(err && err.message ? err.message : String(err), secrets);
    throw new lib.ConfigError([
      `Preflight stopped: could not ${label}. No transaction was sent.`,
      `Reason: ${reason}`,
    ]);
  }
}

function assertExpectedNetwork(networkName, expectedNetworkName) {
  if (networkName !== expectedNetworkName) {
    throw new lib.ConfigError([
      `Refusing to run on network "${networkName}". This workflow requires "${expectedNetworkName}".`,
    ]);
  }
}

function assertExpectedChain(chainId, expectedChainId) {
  if (Number(chainId) !== Number(expectedChainId)) {
    throw new lib.ConfigError([
      `Wrong network: connected chain ID ${Number(chainId)} does not match expected ${Number(expectedChainId)}. Stop.`,
    ]);
  }
}

/**
 * Runs the deployment workflow.
 *
 * @param {object} opts
 * @param {object} opts.env                  environment object (e.g. process.env)
 * @param {string} opts.networkName          Hardhat network name in use
 * @param {string} opts.expectedNetworkName  required network name
 * @param {number} opts.expectedChainId      required chain ID
 * @param {object} opts.ethers               Hardhat ethers (or compatible)
 * @param {object} [opts.signer]            deployer signer; its address becomes admin
 * @param {() => Promise<object>} [opts.getSigner]  lazy alternative to signer; called only after all checks pass
 * @param {string} opts.compilerVersion      compiler version read from build info
 * @param {string} opts.recordPath           where the deployment record is written
 * @param {(preview: object) => Promise<boolean>} opts.confirm  must return true to send
 * @param {(preview: object) => void} [opts.log]
 * @returns {Promise<{status: "deployed"|"aborted", record: object|null}>}
 */
async function runDeployment(opts) {
  const {
    env,
    networkName,
    expectedNetworkName,
    expectedChainId,
    ethers,
    compilerVersion,
    recordPath,
    confirm,
    log = () => {},
  } = opts;

  assertExpectedNetwork(networkName, expectedNetworkName);

  // Validates RPC URL and deployer key shape. Throws ConfigError without values.
  lib.loadDeployConfig(env, { needPrivateKey: true, needApiKey: false });

  if (fs.existsSync(recordPath)) {
    throw new lib.ConfigError([
      "A deployment record already exists. Nothing was deployed and the record was not changed.",
      "If you intend a new deployment, move the old record aside manually first.",
    ]);
  }

  const { chainId } = await ethers.provider.getNetwork();
  assertExpectedChain(chainId, expectedChainId);

  // Obtained only after config and chain checks, so no provider is contacted before validation.
  const signer = opts.signer !== undefined ? opts.signer : opts.getSigner ? await opts.getSigner() : undefined;
  if (!signer) {
    throw new lib.ConfigError(["No deployer signer is available. Check DEPLOYER_PRIVATE_KEY."]);
  }

  // Every network read goes through the gas oracle. Tests inject a failing oracle to
  // prove that no deployment is sent when a read or an estimate fails.
  const oracle = opts.gasOracle || providerGasOracle(ethers);
  const secrets = [env.DEPLOYER_PRIVATE_KEY, env.SEPOLIA_RPC_URL, env.ETHERSCAN_API_KEY];
  const Factory = await ethers.getContractFactory("CertificateRegistry", signer);
  const deployData = (await Factory.getDeployTransaction()).data;

  const balance = await preflightStep("read the deployer balance", secrets, () => oracle.getBalance(signer.address));
  const nonce = await preflightStep("read the deployer nonce", secrets, () => oracle.getNonce(signer.address));
  const gasEstimate = await preflightStep("estimate deployment gas", secrets, () =>
    oracle.estimateDeployGas({ from: signer.address, data: deployData })
  );
  const fee = await preflightStep("read current fee data", secrets, () => oracle.getFeeData());

  let cost;
  try {
    cost = requiredDeploymentWei({
      gasEstimate,
      maxFeePerGas: fee ? fee.maxFeePerGas : null,
      gasPrice: fee ? fee.gasPrice : null,
    });
  } catch (err) {
    throw new lib.ConfigError([
      `Preflight stopped: ${err.message}. No transaction was sent.`,
    ]);
  }
  const affordability = evaluateBalance(balance, cost.requiredWei);

  const predicted = ethers.getCreateAddress({ from: signer.address, nonce });

  const preview = {
    networkName,
    chainId: Number(chainId),
    deployer: signer.address,
    balanceEth: ethers.formatEther(balance),
    predictedAddress: predicted,
    nonce,
    compilerVersion,
    estimatedGas: gasEstimate.toString(),
    gasLimit: cost.gasLimit.toString(),
    maxFeePerGasWei: cost.feePerGas.toString(),
    marginPercent: GAS_MARGIN_PERCENT.toString(),
    requiredEth: ethers.formatEther(cost.requiredWei),
  };
  log(preview);

  if (balance === 0n) {
    throw new lib.ConfigError(["Deployer balance is 0. Fund the admin test wallet first. No transaction was sent."]);
  }

  if (!affordability.sufficient) {
    throw new lib.ConfigError([
      `Insufficient balance for deployment. Required about ${preview.requiredEth} ETH ` +
        `(gas limit ${preview.gasLimit} with a ${GAS_MARGIN_PERCENT}% margin, at the current fee cap), ` +
        `balance ${preview.balanceEth} ETH, short by ${ethers.formatEther(affordability.shortfallWei)} ETH.`,
      "Fund the deployer address with more Sepolia test ETH, then run again. No transaction was sent.",
    ]);
  }

  const approved = await confirm(preview);
  if (!approved) {
    return { status: "aborted", record: null };
  }

  const contract = await Factory.deploy();
  const deployTx = contract.deploymentTransaction();
  await contract.waitForDeployment();
  const receipt = await deployTx.wait();
  const contractAddress = await contract.getAddress();

  // Read-back: the on-chain admin must be the deployer.
  const onChainAdmin = await contract.admin();
  if (onChainAdmin.toLowerCase() !== signer.address.toLowerCase()) {
    throw new lib.ConfigError([
      `admin() read-back is ${onChainAdmin}, not the deployer. No deployment record was written.`,
      `Contract ${contractAddress} (transaction ${deployTx.hash}) exists. Investigate before any further action.`,
    ]);
  }

  const record = lib.buildDeploymentRecord({
    network: networkName,
    chainId,
    contractAddress,
    adminAddress: onChainAdmin,
    deploymentTxHash: deployTx.hash,
    deploymentBlockNumber: receipt.blockNumber,
    compilerVersion,
    deploymentTimestamp: new Date().toISOString(),
  });

  try {
    lib.writeDeploymentRecordSafe(recordPath, record);
  } catch (err) {
    // The contract exists. Say so, so nobody redeploys by mistake.
    throw new lib.ConfigError([
      `Contract deployed at ${contractAddress} (transaction ${deployTx.hash}), but the record was not written: ${err.message}`,
      "Do not redeploy. Record these values manually and investigate.",
    ]);
  }

  return { status: "deployed", record };
}

module.exports = { runDeployment, assertExpectedNetwork, assertExpectedChain, providerGasOracle };
