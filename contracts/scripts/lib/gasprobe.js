/**
 * Exact-minimum measurement for a creation transaction, by eth_call binary search. Read-only.
 *
 * This is a DIFFERENT measurement from the provider's eth_estimateGas. It answers one question:
 * what is the lowest gas limit at which the creation call succeeds on this chain? It never uses
 * the provider's estimator, and it never uses the ±10% band. Its result must equal a pinned
 * reference exactly (see scripts/lib/estimate.js: checkExactMinimum).
 *
 * Classification of each eth_call failure:
 *   - "insufficient-gas": only confirmed out-of-gas or intrinsic-gas wording. This is the only
 *     outcome that moves the search up.
 *   - "reverted": the creation itself reverted. It is NOT read as insufficient gas.
 *   - "inconclusive": anything else (HTTP 429, timeout, transport error, malformed body, empty
 *     result, text matching both patterns). It stops the measurement. It is never read as gas.
 */

/** Default search ceiling: the current per-transaction cap (2^24). Callers may pass another value. */
const TX_GAS_CAP = 16777216n;

/** Node wording that means the call ran out of gas or lacks intrinsic gas. */
const INSUFFICIENT_GAS = /\bout of gas\b|\bran out of gas\b|\boutofgas\b|intrinsic gas too low|requires at least \d+ gas|gas required exceeds allowance/i;
/** Node wording that means the creation itself reverted or hit an invalid instruction. */
const REVERTED = /\brevert|vm exception|invalid opcode|execution reverted/i;

function toHex(n) {
  return "0x" + BigInt(n).toString(16);
}

function errorText(err) {
  return err && err.message ? String(err.message) : String(err);
}

function shorten(text) {
  const s = String(text);
  return s.length > 160 ? s.slice(0, 160) + "..." : s;
}

/**
 * @param {string} text  error text from the RPC wrapper (node message, or a transport description)
 * @returns {"insufficient-gas"|"reverted"|"ambiguous"|"unknown"}
 */
function classifyCallError(text) {
  const oog = INSUFFICIENT_GAS.test(text);
  const rev = REVERTED.test(text);
  if (oog && rev) return "ambiguous";
  if (oog) return "insufficient-gas";
  if (rev) return "reverted";
  return "unknown";
}

/**
 * One probe at one gas value.
 * @returns {Promise<{kind: "ok", runtimeBytes: number}|{kind: "insufficient-gas"}|{kind: "reverted", text: string}|{kind: "inconclusive", text: string}>}
 */
async function probe(call, { from, data, value }, gas) {
  let result;
  try {
    result = await call("eth_call", [{ from, data, value, gas: toHex(gas) }, "latest"]);
  } catch (err) {
    // Classify the FULL text. Shortening first could hide a "revert" after the cut and read an
    // ambiguous error as confirmed out-of-gas.
    const full = errorText(err);
    const kind = classifyCallError(full);
    const text = shorten(full);
    if (kind === "insufficient-gas") return { kind: "insufficient-gas" };
    if (kind === "reverted") return { kind: "reverted", text };
    return { kind: "inconclusive", text: kind === "ambiguous" ? `ambiguous error: ${text}` : text };
  }
  if (typeof result !== "string" || !/^0x([0-9a-fA-F]{2})*$/.test(result)) {
    return { kind: "inconclusive", text: "malformed eth_call result" };
  }
  const bytes = (result.length - 2) / 2;
  if (bytes === 0) {
    return { kind: "inconclusive", text: "eth_call returned no runtime code without an error" };
  }
  return { kind: "ok", runtimeBytes: bytes };
}

/**
 * Finds the smallest gas value at which the creation call succeeds.
 *
 * Steps:
 *   1. Probe at the ceiling. Insufficient gas there means the minimum is above the ceiling
 *      ("above-ceiling"). A revert there means the creation fails ("creation-reverts").
 *   2. Binary search on [lo, ceiling]. Only "ok" and "insufficient-gas" move the bounds. Any
 *      other answer stops the search as "inconclusive".
 *   3. Boundary check: the minimum must succeed, and one unit below it must fail with
 *      insufficient gas. Otherwise the result is "inconclusive".
 *
 * @param {(method: string, params: any[]) => Promise<any>} call   one JSON-RPC request
 * @param {object} opts
 * @param {string} opts.from                 sender (the admin for the deployment)
 * @param {string} opts.data                 creation bytecode (no constructor arguments)
 * @param {string} [opts.value="0x0"]        value sent with the creation (the deployment sends 0)
 * @param {bigint} [opts.ceiling=TX_GAS_CAP] highest gas value tried
 * @param {bigint} [opts.lo=21000n]          lowest gas value tried
 * @returns {Promise<{status: "minimum"|"above-ceiling"|"creation-reverts"|"inconclusive",
 *                    minGas: bigint|null, runtimeBytes: number|null, probes: number, detail: string}>}
 */
async function measureExactMinimum(call, { from, data, value = "0x0", ceiling = TX_GAS_CAP, lo = 21000n }) {
  const ceil = BigInt(ceiling);
  const floor = BigInt(lo);
  if (ceil < floor) throw new Error("search ceiling is below the lowest gas value");

  let probes = 0;
  const at = async (gas) => {
    probes += 1;
    return probe(call, { from, data, value }, gas);
  };
  const result = (status, minGas, runtimeBytes, detail) => ({ status, minGas, runtimeBytes, probes, detail });
  const inconclusive = (detail) => result("inconclusive", null, null, `inconclusive: ${detail}. No minimum was recorded.`);

  // 1. Ceiling.
  const top = await at(ceil);
  if (top.kind === "insufficient-gas") {
    return result("above-ceiling", null, null, `the creation needs more gas than the search ceiling ${ceil}`);
  }
  if (top.kind === "reverted") {
    return result("creation-reverts", null, null, `the creation reverts even at the ceiling ${ceil}: ${top.text}`);
  }
  if (top.kind === "inconclusive") return inconclusive(`the probe at the ceiling is not a clean answer (${top.text})`);

  // 2. Binary search.
  let low = floor;
  let high = ceil;
  while (low < high) {
    const mid = (low + high) / 2n;
    const r = await at(mid);
    if (r.kind === "ok") {
      high = mid;
    } else if (r.kind === "insufficient-gas") {
      low = mid + 1n;
    } else {
      return inconclusive(`the probe at ${mid} gas is not a clean answer (${r.kind}: ${r.text})`);
    }
  }

  // 3. Boundary check.
  const atMinimum = await at(high);
  if (atMinimum.kind !== "ok") {
    return inconclusive(`the minimum ${high} does not succeed when re-checked (${atMinimum.kind})`);
  }
  if (high - 1n >= floor) {
    const below = await at(high - 1n);
    if (below.kind !== "insufficient-gas") {
      return inconclusive(`one unit below the minimum is not a clean out-of-gas answer (${below.kind})`);
    }
  }
  return result("minimum", high, atMinimum.runtimeBytes, `smallest successful gas value ${high}, confirmed at its boundary in ${probes} probes`);
}

module.exports = { TX_GAS_CAP, toHex, classifyCallError, probe, measureExactMinimum };
