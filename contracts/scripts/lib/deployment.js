/**
 * Deployment workflow logic, with all external dependencies injected.
 *
 * The production entry point (scripts/deploy.js) passes the Sepolia target and the
 * real Hardhat objects. Tests pass a local target and Hardhat's local signers.
 * This module never reads a network name or chain ID from the environment.
 *
 * Order of operations (each step can only refuse before the next one runs):
 *   1. config, network, chain, record absent, pending marker absent
 *   2. reads: balance, nonce, target state, provider estimate, EIP-1559 fees, block number
 *   3. policy: bytecode matches the measured reference; exact minimum equals the pinned reference;
 *      provider estimate within its band; gas limit within the ceiling; fee cap under the policy
 *      ceiling; balance covers the worst case
 *   4. preview and typed confirmation (no transaction yet)
 *   5. re-check fees, nonce, balance, bytecode, target, exact minimum, estimate and gas limit
 *   6. the transaction is built explicitly, signed LOCALLY, and the signed bytes are decoded and
 *      compared with every approved field. Any mismatch refuses before anything is broadcast.
 *   7. pending marker written (wx) with the verified hash, then the verified bytes are broadcast
 *   8. receipt, admin read-back, record written (wx), then the marker removed
 * Any failure after step 7 keeps the marker, so nothing can be redeployed by accident.
 */
const fs = require("fs");
const lib = require("./config");
const { GAS_MARGIN_PERCENT, requiredDeploymentWei, evaluateBalance } = require("./gas");
const estimate = require("./estimate");
const pendingLib = require("./pending");
const gasprobe = require("./gasprobe");
const parity = require("./parity");

const errMsg = (err) => (err && err.message ? err.message : String(err));

/**
 * Default gas oracle: reads from the Hardhat provider. Only read-only RPC methods are used
 * (eth_getBalance, eth_getTransactionCount, eth_getCode, eth_estimateGas, eth_call, fee data,
 * block number). None sends a transaction.
 * `rpc` is one raw JSON-RPC request; the exact-minimum search uses it for eth_call.
 */
function providerGasOracle(ethers) {
  return {
    rpc: (method, params) => ethers.provider.send(method, params),
    getBalance: (address) => ethers.provider.getBalance(address),
    getNonce: (address) => ethers.provider.getTransactionCount(address),
    getCode: (address) => ethers.provider.getCode(address),
    estimateDeployGas: (tx) => ethers.provider.estimateGas(tx),
    getFeeData: () => ethers.provider.getFeeData(),
    getBlockNumber: () => ethers.provider.getBlockNumber(),
  };
}

/**
 * Target state of the predicted CREATE address. The approved preview assumes an EMPTY target
 * (no balance, no nonce, no code). Any other state refuses; the workflow never recalculates
 * silently. See the design review: a balance-only target is refused by policy.
 */
async function readTargetState(oracle, target, secrets) {
  const [balance, nonce, code] = await Promise.all([
    preflightStep("read the predicted address balance", secrets, () => oracle.getBalance(target)),
    preflightStep("read the predicted address nonce", secrets, () => oracle.getNonce(target)),
    preflightStep("read the predicted address code", secrets, () => oracle.getCode(target)),
  ]);
  return { balance, nonce: Number(nonce), codeBytes: (String(code).length - 2) / 2 };
}

/** @returns {string|null} a refusal message, or null when the target is empty */
function targetProblem(state, target) {
  if (state.balance === 0n && state.nonce === 0 && state.codeBytes === 0) return null;
  const parts = [];
  if (state.balance !== 0n) parts.push(`balance ${state.balance} wei`);
  if (state.nonce !== 0) parts.push(`nonce ${state.nonce}`);
  if (state.codeBytes !== 0) parts.push(`${state.codeBytes} bytes of code`);
  return (
    `The predicted address ${target} is not empty (${parts.join(", ")}). ` +
    "The approved preview assumed an empty address. No transaction was sent. Run again to see a new preview."
  );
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
 * @param {object} [opts.signer]             deployer signer; its address becomes admin
 * @param {() => Promise<object>} [opts.getSigner]  lazy alternative to signer; called only after config and chain checks
 * @param {string} opts.compilerVersion      compiler version read from build info
 * @param {string} opts.recordPath           where the deployment record is written
 * @param {string} [opts.pendingPath]        pending marker path (default: beside the record)
 * @param {Function} [opts.writeRecord]      record writer (default: never-overwrite writer)
 * @param {boolean} [opts.allowTestReferences=false]  local tests only: allow the Osaka test reference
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
  const pendingPath = opts.pendingPath || pendingLib.pendingPathForRecord(recordPath);
  const writeRecord = opts.writeRecord || lib.writeDeploymentRecordSafe;
  // Sends the already-signed, already-verified bytes. Tests inject a spy here to prove that a
  // refused transaction is never broadcast.
  const broadcast = opts.broadcast || ((raw) => ethers.provider.broadcastTransaction(raw));

  assertExpectedNetwork(networkName, expectedNetworkName);

  // Validates RPC URL and deployer key shape. Throws ConfigError without values.
  lib.loadDeployConfig(env, { needPrivateKey: true, needApiKey: false });

  if (fs.existsSync(recordPath)) {
    throw new lib.ConfigError([
      "A deployment record already exists. Nothing was deployed and the record was not changed.",
      "If you intend a new deployment, move the old record aside manually first.",
    ]);
  }
  if (pendingLib.pendingExists(pendingPath)) {
    throw pendingLib.pendingBlockedError(pendingPath);
  }

  const { chainId } = await ethers.provider.getNetwork();
  assertExpectedChain(chainId, expectedChainId);
  // The pinned reference for this chain. Test-only references need an explicit opt-in (tests only).
  const reference = estimate.referenceForChain(chainId, { allowTestReferences: opts.allowTestReferences === true });

  // Obtained only after config and chain checks, so no provider is contacted before validation.
  const signer = opts.signer !== undefined ? opts.signer : opts.getSigner ? await opts.getSigner() : undefined;
  if (!signer) {
    throw new lib.ConfigError(["No deployer signer is available. Check DEPLOYER_PRIVATE_KEY."]);
  }

  // Every network read goes through the gas oracle. Tests inject failing or drifting oracles
  // to prove that no transaction is sent when a read, an estimate, or a fee check fails.
  const oracle = opts.gasOracle || providerGasOracle(ethers);
  const secrets = [env.DEPLOYER_PRIVATE_KEY, env.SEPOLIA_RPC_URL, env.ETHERSCAN_API_KEY];
  const Factory = await ethers.getContractFactory("CertificateRegistry", signer);
  const deployData = (await Factory.getDeployTransaction()).data;

  // 3a. The exact bytecode must be the one whose gas was measured.
  const bytecode = estimate.checkBytecodeReference(deployData);
  if (!bytecode.ok) {
    throw new lib.ConfigError([bytecode.detail, "No transaction was sent."]);
  }

  // 2. Reads.
  const balance = await preflightStep("read the deployer balance", secrets, () => oracle.getBalance(signer.address));
  const nonce = await preflightStep("read the deployer nonce", secrets, () => oracle.getNonce(signer.address));

  // Target state first: the predicted CREATE address must be empty, as the approved preview assumed.
  // Checked before any estimate, because a non-empty address makes the node refuse the estimate itself.
  const targetAddress = ethers.getCreateAddress({ from: signer.address, nonce });
  const targetIssue = targetProblem(await readTargetState(oracle, targetAddress, secrets), targetAddress);
  if (targetIssue) {
    throw new lib.ConfigError([targetIssue]);
  }

  const gasEstimate = await preflightStep("estimate deployment gas", secrets, () =>
    oracle.estimateDeployGas({ from: signer.address, data: deployData })
  );
  const fee = await preflightStep("read current fee data", secrets, () => oracle.getFeeData());
  const startBlockNumber = await preflightStep("read the current block number", secrets, () => oracle.getBlockNumber());

  // 3b. Exact minimum: the eth_call search with the same sender, bytecode and zero value.
  // It must equal the pinned reference exactly. A transport problem makes it inconclusive, which refuses.
  const measurement = await preflightStep("measure the exact gas minimum", secrets, () =>
    gasprobe.measureExactMinimum(oracle.rpc, {
      from: signer.address,
      data: deployData,
      value: "0x0",
      ceiling: reference.searchCeiling,
    })
  );
  const exactCheck = estimate.checkExactMinimum(measurement, reference);
  if (!exactCheck.ok) {
    throw new lib.ConfigError([exactCheck.detail]);
  }

  // 3d. The provider estimate is checked separately, against the exact minimum, with its own band.
  const providerCheck = estimate.checkProviderEstimate({ liveEstimate: gasEstimate, minimum: measurement.minGas });
  if (!providerCheck.ok) {
    throw new lib.ConfigError([providerCheck.detail]);
  }

  // 3c. EIP-1559 fees, the policy ceiling, and the explicit gas limit.
  const approvedFees = estimate.planFees(fee); // throws ConfigError if EIP-1559 fields are missing
  const ceiling = estimate.checkFeeCeiling(approvedFees.maxFeePerGas);
  if (!ceiling.ok) {
    throw new lib.ConfigError([ceiling.detail]);
  }
  const cost = requiredDeploymentWei({
    gasEstimate,
    maxFeePerGas: approvedFees.maxFeePerGas,
    gasPrice: null,
  });
  if (cost.gasLimit < measurement.minGas) {
    throw new lib.ConfigError([
      `The gas limit ${cost.gasLimit} is below the exact minimum ${measurement.minGas}. No transaction was sent.`,
    ]);
  }
  const ceilingNow = estimate.checkGasLimitCeiling(cost.gasLimit, reference.searchCeiling);
  if (!ceilingNow.ok) {
    throw new lib.ConfigError([ceilingNow.detail]);
  }
  const affordability = evaluateBalance(balance, cost.requiredWei);

  const predicted = ethers.getCreateAddress({ from: signer.address, nonce });

  // 4. Preview.
  const preview = {
    networkName,
    chainId: Number(chainId),
    deployer: signer.address,
    balanceEth: ethers.formatEther(balance),
    predictedAddress: predicted,
    nonce,
    compilerVersion,
    codeSha256: bytecode.codeSha256,
    referenceChain: reference.name,
    referenceGas: reference.deployGas.toString(),
    exactMinimum: measurement.minGas.toString(),
    targetAddress,
    estimatedGas: gasEstimate.toString(),
    gasLimit: cost.gasLimit.toString(),
    maxFeePerGasWei: approvedFees.maxFeePerGas.toString(),
    maxPriorityFeePerGasWei: approvedFees.maxPriorityFeePerGas.toString(),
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
        `(gas limit ${preview.gasLimit} with a ${GAS_MARGIN_PERCENT}% margin, at the approved fee cap), ` +
        `balance ${preview.balanceEth} ETH, short by ${ethers.formatEther(affordability.shortfallWei)} ETH.`,
      "Fund the deployer address with more Sepolia test ETH, then run again. No transaction was sent.",
    ]);
  }

  const approved = await confirm(preview);
  if (!approved) {
    return { status: "aborted", record: null };
  }

  // 5. Re-check immediately before sending. Anything that moved refuses; nothing is raised silently.
  const feeNow = await preflightStep("re-read fee data before sending", secrets, () => oracle.getFeeData());
  const drift = estimate.checkFeeDrift(approvedFees.maxFeePerGas, feeNow ? feeNow.maxFeePerGas : null);
  if (!drift.ok) {
    throw new lib.ConfigError([drift.detail]);
  }
  const nonceNow = await preflightStep("re-read the deployer nonce before sending", secrets, () =>
    oracle.getNonce(signer.address)
  );
  if (Number(nonceNow) !== Number(nonce)) {
    throw new lib.ConfigError([
      "The deployer nonce changed after the preview. No transaction was sent. Run again to see a new preview.",
    ]);
  }
  const balanceNow = await preflightStep("re-read the deployer balance before sending", secrets, () =>
    oracle.getBalance(signer.address)
  );
  if (!evaluateBalance(balanceNow, cost.requiredWei).sufficient) {
    throw new lib.ConfigError(["The balance is below the approved worst case. No transaction was sent."]);
  }

  // Send-time parity: the same bytecode, the same empty target, the same exact minimum, a provider
  // estimate that still passes, and a gas limit no larger than the one approved in the preview.
  const sendData = (await Factory.getDeployTransaction()).data;
  if (sendData !== deployData) {
    throw new lib.ConfigError(["The send data differs from the measured bytecode. No transaction was sent."]);
  }
  const targetNow = targetProblem(await readTargetState(oracle, targetAddress, secrets), targetAddress);
  if (targetNow) {
    throw new lib.ConfigError([targetNow]);
  }
  const measurementNow = await preflightStep("re-measure the exact gas minimum before sending", secrets, () =>
    gasprobe.measureExactMinimum(oracle.rpc, {
      from: signer.address,
      data: deployData,
      value: "0x0",
      ceiling: reference.searchCeiling,
    })
  );
  const exactNow = estimate.checkExactMinimum(measurementNow, reference);
  if (!exactNow.ok || measurementNow.minGas !== measurement.minGas) {
    throw new lib.ConfigError([
      "The exact minimum changed after the preview. No transaction was sent. Run again to see a new preview.",
      exactNow.detail,
    ]);
  }
  const estimateNow = await preflightStep("re-read the provider estimate before sending", secrets, () =>
    oracle.estimateDeployGas({ from: signer.address, data: deployData })
  );
  const providerNow = estimate.checkProviderEstimate({ liveEstimate: estimateNow, minimum: measurementNow.minGas });
  if (!providerNow.ok) {
    throw new lib.ConfigError([providerNow.detail]);
  }
  const costNow = requiredDeploymentWei({ gasEstimate: estimateNow, maxFeePerGas: approvedFees.maxFeePerGas, gasPrice: null });
  if (costNow.gasLimit > cost.gasLimit) {
    throw new lib.ConfigError([
      `The gas limit needed now (${costNow.gasLimit}) is above the approved limit (${cost.gasLimit}). ` +
        "No transaction was sent. Run again to see a new preview.",
    ]);
  }

  // 5b. Send-time gas limit: it must not exceed the ceiling, and must not be above the approved limit.
  const ceilingSend = estimate.checkGasLimitCeiling(cost.gasLimit, reference.searchCeiling);
  if (!ceilingSend.ok) {
    throw new lib.ConfigError([ceilingSend.detail, "No transaction was sent."]);
  }

  // 6. Build the transaction explicitly, sign it locally, then verify the SIGNED bytes field by field.
  // Nothing is broadcast unless every approved field matches. No RPC call is made to build it.
  if (typeof signer.signTransaction !== "function") {
    throw new lib.ConfigError(["The deployer cannot sign locally. No transaction was sent."]);
  }
  const txRequest = parity.buildDeployTx({
    data: deployData,
    nonce,
    chainId: Number(chainId),
    gasLimit: cost.gasLimit,
    maxFeePerGas: approvedFees.maxFeePerGas,
    maxPriorityFeePerGas: approvedFees.maxPriorityFeePerGas,
  });
  let signedRaw;
  try {
    signedRaw = await signer.signTransaction(txRequest);
  } catch (err) {
    throw new lib.ConfigError([
      `Signing failed: ${lib.redact(errMsg(err), secrets)}`,
      "No transaction was sent.",
    ]);
  }
  const verdict = parity.verifySignedDeployTx(ethers, signedRaw, {
    from: signer.address,
    chainId: Number(chainId),
    nonce,
    data: deployData,
    gasLimit: cost.gasLimit,
    maxFeePerGas: approvedFees.maxFeePerGas,
    maxPriorityFeePerGas: approvedFees.maxPriorityFeePerGas,
    gasLimitCeiling: reference.searchCeiling,
  });
  if (!verdict.ok) {
    throw new lib.ConfigError([
      "The signed deployment transaction does not match the approved preview. Nothing was broadcast.",
      ...verdict.mismatches.map((m) => `${m.field}: approved ${m.expected}, signed ${m.actual}`),
    ]);
  }

  // 7. Pending marker first, with the verified hash, so a failure at any later point is visible.
  pendingLib.createPending(pendingPath, {
    network: networkName,
    chainId: Number(chainId),
    deployer: signer.address,
    nonce,
    predictedAddress: predicted,
    startBlockNumber: Number(startBlockNumber),
    gasLimit: cost.gasLimit.toString(),
    maxFeePerGas: approvedFees.maxFeePerGas.toString(),
    maxPriorityFeePerGas: approvedFees.maxPriorityFeePerGas.toString(),
    codeSha256: bytecode.codeSha256,
    txHash: verdict.hash,
    status: "broadcasting",
    startedAt: new Date().toISOString(),
  });

  let sent;
  try {
    sent = await broadcast(signedRaw);
  } catch (err) {
    throw new lib.ConfigError([
      "The broadcast request failed, so the outcome is unknown. The pending marker was kept.",
      `Reason: ${lib.redact(errMsg(err), secrets)}`,
      `Transaction hash ${verdict.hash}, predicted address ${predicted}. Run: npm run recover:sepolia (read-only). Do not redeploy yet.`,
    ]);
  }
  if (!sent || sent.hash !== verdict.hash) {
    throw new lib.ConfigError([
      `The node reported a different transaction hash from the verified one (${verdict.hash}). The pending marker was kept.`,
      "Run: npm run recover:sepolia (read-only). Do not redeploy yet.",
    ]);
  }
  pendingLib.updatePending(pendingPath, { txHash: verdict.hash, status: "broadcast" });
  const deployTx = sent;

  // Everything below runs after broadcast. Any failure keeps the marker.
  const pendingNote = `Pending marker kept (transaction ${deployTx.hash}, predicted address ${predicted}). Run: npm run recover:sepolia.`;
  let receipt;
  let contractAddress;
  let onChainAdmin;
  try {
    receipt = await deployTx.wait();
    if (!receipt || receipt.status !== 1) {
      throw new lib.ConfigError([`Transaction ${deployTx.hash} did not succeed on-chain. ${pendingNote}`]);
    }
    contractAddress = receipt.contractAddress;
    if (contractAddress.toLowerCase() !== predicted.toLowerCase()) {
      throw new lib.ConfigError([`Receipt address ${contractAddress} differs from the predicted address. ${pendingNote}`]);
    }
    const deployed = await ethers.getContractAt("CertificateRegistry", contractAddress);
    onChainAdmin = await deployed.admin();
  } catch (err) {
    if (err instanceof lib.ConfigError) throw err;
    throw new lib.ConfigError([
      `Could not confirm the deployment: ${lib.redact(err && err.message ? err.message : String(err), secrets)}`,
      pendingNote,
    ]);
  }

  // Read-back: the on-chain admin must be the deployer.
  if (onChainAdmin.toLowerCase() !== signer.address.toLowerCase()) {
    throw new lib.ConfigError([
      `admin() read-back is ${onChainAdmin}, not the deployer. No deployment record was written.`,
      `Contract ${contractAddress} (transaction ${deployTx.hash}) exists. ${pendingNote}`,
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
    writeRecord(recordPath, record);
  } catch (err) {
    // The contract exists. Keep the marker so the next run refuses, and say how to recover.
    throw new lib.ConfigError([
      `Contract deployed at ${contractAddress} (transaction ${deployTx.hash}), but the record was not written: ${err.message}`,
      "Do not redeploy. Run: npm run recover:sepolia to write the record from on-chain data.",
    ]);
  }
  // Only after the record is safely written.
  pendingLib.removePending(pendingPath);

  return { status: "deployed", record };
}

module.exports = { runDeployment, assertExpectedNetwork, assertExpectedChain, providerGasOracle };
