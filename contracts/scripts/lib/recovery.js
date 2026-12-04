/**
 * Recovery for a pending deployment marker (see pending.js).
 *
 * Read-only by default. The only file it can write is the deployment record, and only when the
 * chain proves the deployment: code at the predicted address, admin equal to the deployer, a
 * successful creation receipt at that exact address, and a record that passes the shape check.
 * It never sends a transaction, never deletes a record, and never guesses.
 */
const fs = require("fs");
const lib = require("./config");
const pendingLib = require("./pending");

/** Upper bound for the block scan used when no transaction hash was saved. */
const MAX_SCAN_BLOCKS = 2000;

function sameAddress(a, b) {
  return typeof a === "string" && typeof b === "string" && a.toLowerCase() === b.toLowerCase();
}

/**
 * Looks for the creation transaction from the deployer with the pending nonce, between the block
 * recorded before broadcast and the latest block. Returns null if it is not found in range.
 */
async function findCreationTx(chain, pending) {
  const start = Number(pending.startBlockNumber);
  const latest = Number(await chain.getBlockNumber());
  if (!Number.isSafeInteger(start) || latest - start > MAX_SCAN_BLOCKS) return null;
  for (let n = start; n <= latest; n++) {
    const block = await chain.getBlockWithTxs(n);
    // ethers v6 lists hashes in `transactions`; full objects are in `prefetchedTransactions`.
    const entries = (block && (block.prefetchedTransactions || block.transactions)) || [];
    for (const entry of entries) {
      const tx = typeof entry === "string" ? await chain.getTransaction(entry) : entry;
      if (tx && tx.to == null && sameAddress(tx.from, pending.deployer) && Number(tx.nonce) === Number(pending.nonce)) {
        return { hash: tx.hash };
      }
    }
  }
  return null;
}

/**
 * @param {object} args
 * @param {string} args.recordPath
 * @param {string} args.pendingPath
 * @param {string} args.network               expected network name (e.g. "sepolia")
 * @param {number} args.expectedChainId
 * @param {string} args.compilerVersion       from build info, written into the record
 * @param {object} args.chain                 read-only adapter (see providerChainAdapter)
 * @param {number} [args.expectedRuntimeLength] deployed runtime length in bytes, from the artifact
 * @param {Function} [args.writeRecord]       defaults to the never-overwrite writer
 * @param {boolean} [args.apply=true]         false = report only, write nothing
 * @returns {Promise<{state: string, detail: string, recorded: boolean, record?: object}>}
 */
async function recoverDeployment({
  recordPath,
  pendingPath,
  network,
  expectedChainId,
  compilerVersion,
  chain,
  expectedRuntimeLength,
  writeRecord = lib.writeDeploymentRecordSafe,
  apply = true,
  discardUnmined = false,
}) {
  const result = (state, detail, extra = {}) => ({ state, detail, recorded: false, ...extra });

  const pending = pendingLib.readPending(pendingPath);
  const recordExists = fs.existsSync(recordPath);
  if (!pending) {
    return recordExists
      ? result("record-only", "A deployment record exists and there is no pending marker. Nothing to recover.")
      : result("no-pending", "No pending marker and no record. Nothing to recover.");
  }

  if (recordExists) {
    const existing = lib.readDeploymentRecord(recordPath);
    if (sameAddress(existing.contractAddress, pending.predictedAddress)) {
      if (apply) pendingLib.removePending(pendingPath);
      return result(
        "already-recorded",
        apply
          ? "The record already matches the pending marker. The marker was removed."
          : "The record already matches the pending marker. Would remove the marker."
      );
    }
    return result("conflict", "A record exists and does not match the pending marker. Nothing was changed.");
  }

  if (pending.network !== network || Number(pending.chainId) !== Number(expectedChainId)) {
    return result("wrong-network", "The pending marker belongs to another network or chain. Nothing was changed.");
  }
  const liveChainId = Number(await chain.getChainId());
  if (liveChainId !== Number(expectedChainId)) {
    return result("wrong-chain", `The RPC reports chain ID ${liveChainId}, expected ${Number(expectedChainId)}. Nothing was changed.`);
  }

  const code = await chain.getCode(pending.predictedAddress);
  if (!code || code === "0x") {
    const currentNonce = Number(await chain.getNonce(pending.deployer));
    if (currentNonce > Number(pending.nonce)) {
      return result(
        "nonce-used-no-contract",
        "The deployer nonce was used, but no contract exists at the predicted address. Review the deployer's transactions before any retry. Nothing was written."
      );
    }
    if (discardUnmined && apply) {
      // Explicit operator choice: only for a send the node rejected before broadcast.
      // Never automatic. The caller must have confirmed the transaction is not in the mempool.
      pendingLib.removePending(pendingPath);
      return result("discarded", "The unmined marker was removed on explicit request. No record was written.");
    }
    return result(
      "not-deployed",
      "No contract at the predicted address and the nonce is unused. The earlier transaction is not mined. Nothing was written. Wait, or confirm it was dropped, before any new deployment."
    );
  }

  if (expectedRuntimeLength !== undefined && (code.length - 2) / 2 !== expectedRuntimeLength) {
    return result("code-mismatch", "Code at the predicted address does not have the expected length. Nothing was written.");
  }
  const admin = await chain.getAdmin(pending.predictedAddress);
  if (!sameAddress(admin, pending.deployer)) {
    return result("admin-mismatch", "The on-chain admin is not the pending deployer. Nothing was written. Investigate before any further action.");
  }

  let txHash = pending.txHash || null;
  let receipt = txHash ? await chain.getTxReceipt(txHash) : null;
  if (!receipt) {
    const found = await findCreationTx(chain, pending);
    if (!found) {
      return result(
        "tx-not-found",
        "The contract exists, but the creation transaction was not found in the scanned block range, and no hash was saved. Add the transaction hash from a block explorer, then run again. Nothing was written."
      );
    }
    txHash = found.hash;
    receipt = await chain.getTxReceipt(txHash);
  }
  if (!receipt || Number(receipt.status) !== 1) {
    return result("tx-failed", "The creation transaction did not succeed on-chain. Nothing was written.");
  }
  if (!sameAddress(receipt.contractAddress, pending.predictedAddress)) {
    return result("address-mismatch", "The receipt's contract address differs from the predicted address. Nothing was written.");
  }

  const block = await chain.getBlockWithTxs(receipt.blockNumber);
  const record = lib.buildDeploymentRecord({
    network,
    chainId: expectedChainId,
    contractAddress: pending.predictedAddress,
    adminAddress: admin,
    deploymentTxHash: txHash,
    deploymentBlockNumber: receipt.blockNumber,
    compilerVersion,
    deploymentTimestamp: new Date(Number(block.timestamp) * 1000).toISOString(),
  });
  const problems = lib.validateRecordShape(record);
  if (problems.length) {
    return result("record-invalid", problems.join("; "));
  }

  if (!apply) {
    return result("verified", "The deployment is verified on-chain. Would write the record and remove the marker.", { record });
  }
  // Written only after every check above has passed. The marker is removed only after the write.
  writeRecord(recordPath, record);
  pendingLib.removePending(pendingPath);
  return { state: "recovered", detail: "Record written from on-chain data. The pending marker was removed.", recorded: true, record };
}

/**
 * Read-only chain adapter over a Hardhat/ethers v6 object. Used by scripts and tests.
 * Only read methods are exposed; there is no send method.
 */
function providerChainAdapter(ethers) {
  return {
    getChainId: async () => Number((await ethers.provider.getNetwork()).chainId),
    getCode: (address) => ethers.provider.getCode(address),
    getNonce: (address) => ethers.provider.getTransactionCount(address),
    getBlockNumber: () => ethers.provider.getBlockNumber(),
    getBlockWithTxs: (n) => ethers.provider.getBlock(n, true),
    getTxReceipt: (hash) => ethers.provider.getTransactionReceipt(hash),
    getTransaction: (hash) => ethers.provider.getTransaction(hash),
    getAdmin: async (address) => (await ethers.getContractAt("CertificateRegistry", address)).admin(),
  };
}

module.exports = { recoverDeployment, findCreationTx, providerChainAdapter, MAX_SCAN_BLOCKS };
