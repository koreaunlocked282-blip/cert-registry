/**
 * Pure gas-cost arithmetic for the deployment preflight. No network access here.
 *
 * The worst-case cost is computed as: gasLimit x maxFeePerGas, where gasLimit is the
 * node's estimate plus a safety margin. maxFeePerGas is the fee cap the transaction would
 * carry, so it is an upper bound on the per-gas price. Using the cap instead of the
 * current base fee keeps the check conservative if fees rise before the transaction lands.
 *
 * No fixed ETH amount is assumed. The required balance is recomputed from live estimates
 * on every run.
 */

/** Percent added on top of the node's gas estimate. Documented in SECURITY.md and the guide. */
const GAS_MARGIN_PERCENT = 20n;

/**
 * @param {object} args
 * @param {bigint} args.gasEstimate      node estimate for the deployment transaction
 * @param {bigint|null} args.maxFeePerGas  EIP-1559 fee cap (preferred)
 * @param {bigint|null} args.gasPrice    legacy gas price, used only if maxFeePerGas is absent
 * @param {bigint} [args.marginPercent]  safety margin on the gas estimate
 * @returns {{ gasLimit: bigint, feePerGas: bigint, requiredWei: bigint }}
 * @throws {Error} if any input is missing, non-positive, or not a bigint
 */
function requiredDeploymentWei({ gasEstimate, maxFeePerGas, gasPrice, marginPercent = GAS_MARGIN_PERCENT }) {
  if (typeof gasEstimate !== "bigint" || gasEstimate <= 0n) {
    throw new Error("gas estimate is missing or not a positive number");
  }
  const feePerGas = maxFeePerGas ?? gasPrice ?? null;
  if (typeof feePerGas !== "bigint" || feePerGas <= 0n) {
    throw new Error("fee data is missing: no positive maxFeePerGas or gasPrice");
  }
  if (typeof marginPercent !== "bigint" || marginPercent < 0n) {
    throw new Error("safety margin must be a non-negative bigint");
  }
  // Round up so the margin never rounds down to zero.
  const gasLimit = (gasEstimate * (100n + marginPercent) + 99n) / 100n;
  return { gasLimit, feePerGas, requiredWei: gasLimit * feePerGas };
}

/**
 * @param {bigint} balance
 * @param {bigint} requiredWei
 * @returns {{ sufficient: boolean, shortfallWei: bigint }}
 */
function evaluateBalance(balance, requiredWei) {
  if (typeof balance !== "bigint" || balance < 0n) {
    throw new Error("balance is missing or not a non-negative bigint");
  }
  if (typeof requiredWei !== "bigint" || requiredWei <= 0n) {
    throw new Error("required amount is missing or not a positive bigint");
  }
  return {
    sufficient: balance >= requiredWei,
    shortfallWei: balance >= requiredWei ? 0n : requiredWei - balance,
  };
}

module.exports = { GAS_MARGIN_PERCENT, requiredDeploymentWei, evaluateBalance };
