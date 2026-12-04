/**
 * Read-only diagnostics for the deployment gas. No transaction is sent or signed.
 *
 * Every function takes an injected `call(method, params)` that performs one JSON-RPC request.
 * Only read methods are used: eth_estimateGas, eth_call, eth_chainId, eth_blockNumber,
 * eth_getBlockByNumber, eth_getTransactionReceipt.
 * Tests inject the local Hardhat network; the PC script injects an HTTPS endpoint.
 *
 * The exact-minimum search itself lives in scripts/lib/gasprobe.js and is re-exported here.
 */
const estimate = require("./estimate");
const { TX_GAS_CAP, toHex, measureExactMinimum, classifyCallError } = require("./gasprobe");

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

function errorText(err) {
  return err && err.message ? String(err.message) : String(err);
}

/**
 * Asks the endpoint to estimate the same creation transaction in several ways.
 * Each variant is reported separately, so a single odd answer is visible.
 * @returns {Promise<Record<string, bigint|string>>}  bigint on success, error text on failure
 */
async function estimateVariants(call, { from, data }) {
  const variants = {
    admin_from_latest: { from, data },
    zero_address_from: { from: ZERO_ADDRESS, data },
    explicit_value_zero: { from, data, value: "0x0" },
  };
  const out = {};
  for (const [label, tx] of Object.entries(variants)) {
    try {
      out[label] = BigInt(await call("eth_estimateGas", [tx, "latest"]));
    } catch (err) {
      out[label] = `error: ${errorText(err)}`;
    }
  }
  return out;
}

/**
 * Compares the provider estimate with the exact minimum and the pinned reference.
 * It uses the two separate checks from estimate.js. It only explains; it changes no guard.
 * @param {{liveEstimate: bigint|null, measurement: object, reference: object}} args
 * @returns {string[]} plain-language observations
 */
function assessEstimate({ liveEstimate, measurement, reference }) {
  const obs = [];
  const minimum = measurement && measurement.status === "minimum" ? measurement.minGas : null;
  const exact = estimate.checkExactMinimum(measurement, reference);
  const provider = estimate.checkProviderEstimate({ liveEstimate: typeof liveEstimate === "bigint" ? liveEstimate : null, minimum });

  obs.push(exact.ok ? `Exact minimum: ${exact.detail}.` : `Exact minimum: ${exact.detail}`);
  obs.push(provider.ok ? `Provider estimate: ${provider.detail}.` : `Provider estimate: ${provider.detail}`);
  return obs;
}

/**
 * Calibration: finds a recent successful contract creation on this endpoint, then compares the
 * endpoint's eth_estimateGas for that exact transaction with the gas it actually used. Read-only.
 * If estimates for real creations are close to gasUsed, the endpoint is reliable in general.
 * Returns null if no suitable creation is found in the scanned blocks.
 */
async function calibrateWithRecentCreation(call, { maxBlocks = 30, minInputChars = 2000, maxInputChars = 12000 } = {}) {
  const latest = Number(BigInt(await call("eth_blockNumber", [])));
  for (let n = latest; n >= 0 && n > latest - maxBlocks; n--) {
    const block = await call("eth_getBlockByNumber", ["0x" + n.toString(16), true]);
    for (const tx of (block && block.transactions) || []) {
      if (tx.to !== null || typeof tx.input !== "string") continue;
      if (tx.input.length < minInputChars || tx.input.length > maxInputChars) continue;
      const receipt = await call("eth_getTransactionReceipt", [tx.hash]);
      if (!receipt || receipt.status !== "0x1") continue;
      const endpointEstimate = BigInt(await call("eth_estimateGas", [{ from: tx.from, data: tx.input }, "latest"]));
      const gasUsed = BigInt(receipt.gasUsed);
      return {
        blockNumber: n,
        txHash: tx.hash,
        gasUsed,
        endpointEstimate,
        ratio: Number((endpointEstimate * 10000n) / gasUsed) / 10000,
      };
    }
  }
  return null;
}

module.exports = {
  ZERO_ADDRESS,
  TX_GAS_CAP,
  toHex,
  classifyCallError,
  measureExactMinimum,
  estimateVariants,
  assessEstimate,
  calibrateWithRecentCreation,
};
