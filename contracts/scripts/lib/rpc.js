/**
 * Read-only connectivity check for a Sepolia JSON-RPC endpoint.
 *
 * Calls only two read methods: eth_chainId and eth_blockNumber. It sends no transaction,
 * needs no private key, and needs no API key (public endpoints such as PublicNode work).
 *
 * Output rules:
 * - The full URL is never returned or printed. Only the host is shown, because many providers
 *   put the API key in the path.
 * - Errors are generic. Low-level network errors can contain the URL, so they are not echoed.
 *
 * fetchImpl is injected so tests can run without network access.
 */
const lib = require("./config");

const DEFAULT_TIMEOUT_MS = 10000;
const HEX_QUANTITY_RE = /^0x[0-9a-fA-F]+$/;

async function jsonRpcRead(url, method, fetchImpl, timeoutMs) {
  let res;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: [] }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err && (err.name === "TimeoutError" || err.name === "AbortError")) {
      throw new Error(`${method}: no response within ${Math.round(timeoutMs / 1000)} seconds`);
    }
    throw new Error(`${method}: the request could not reach the endpoint`);
  }
  if (!res.ok) throw new Error(`${method}: the endpoint answered with HTTP ${res.status}`);

  let body;
  try {
    body = await res.json();
  } catch {
    throw new Error(`${method}: the endpoint did not return JSON`);
  }
  if (body && body.error) {
    // Keep only the numeric code. The provider message is not echoed.
    throw new Error(`${method}: the endpoint returned a JSON-RPC error (code ${Number(body.error.code)})`);
  }
  if (!body || typeof body.result !== "string" || !HEX_QUANTITY_RE.test(body.result)) {
    throw new Error(`${method}: the result is not a hex quantity`);
  }
  return BigInt(body.result);
}

/**
 * @param {object} opts
 * @param {string} opts.url                       SEPOLIA_RPC_URL (https only, public endpoint)
 * @param {Function} [opts.fetchImpl]             fetch-compatible function (default: global fetch)
 * @param {number} [opts.timeoutMs]
 * @returns {Promise<{ok: boolean, host: string, chainId?: number, blockNumber?: number, problems: string[]}>}
 */
async function checkSepoliaRpc({ url, fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  const urlProblem = lib.checkRpcUrl(url);
  if (urlProblem) return { ok: false, host: "(not set)", problems: [urlProblem] };

  const host = new URL(url).host;
  const problems = [];

  let chainId;
  let blockNumber;
  try {
    chainId = Number(await jsonRpcRead(url, "eth_chainId", fetchImpl, timeoutMs));
    blockNumber = Number(await jsonRpcRead(url, "eth_blockNumber", fetchImpl, timeoutMs));
  } catch (err) {
    return { ok: false, host, problems: [err.message] };
  }

  if (chainId !== lib.SEPOLIA_CHAIN_ID) {
    problems.push(
      `Wrong chain: the endpoint reports chain ID ${chainId}, expected ${lib.SEPOLIA_CHAIN_ID} (Sepolia). Do not deploy through this endpoint.`
    );
  }
  if (!Number.isSafeInteger(blockNumber) || blockNumber <= 0) {
    problems.push("The endpoint returned an implausible block number.");
  }

  return { ok: problems.length === 0, host, chainId, blockNumber, problems };
}

module.exports = { checkSepoliaRpc, DEFAULT_TIMEOUT_MS };
