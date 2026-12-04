/**
 * Signed-transaction parity for the deployment transaction. Pure: no network, no file access.
 *
 * buildDeployTx(expected)                -> the explicit transaction request. No RPC call is made.
 * verifySignedDeployTx(ethers, raw, exp) -> decodes the SIGNED bytes and compares every field with
 *                                          the approved values. Returns { ok, mismatches, hash }.
 *
 * The raw signed transaction and any private key are never placed in a result or a message.
 * Mismatch messages name the field and show the approved and signed values only.
 */

/** The explicit EIP-1559 deployment request: no `to`, no value, the approved nonce and fees. */
function buildDeployTx(expected) {
  return {
    to: null,
    data: expected.data,
    value: 0n,
    nonce: expected.nonce,
    chainId: expected.chainId,
    type: 2,
    gasLimit: expected.gasLimit,
    maxFeePerGas: expected.maxFeePerGas,
    maxPriorityFeePerGas: expected.maxPriorityFeePerGas,
    // Absent and empty are the same: the approved deployment carries no access list by default.
    accessList: expected.accessList ?? [],
  };
}

/**
 * Canonical form of an access list, so that absent, null and empty all compare equal, and
 * addresses and storage keys compare case-insensitively. Throws on malformed input.
 */
function normalizeAccessList(ethers, list) {
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) throw new Error("access list is not an array");
  return list.map((item) => {
    if (!item || typeof item.address !== "string" || !Array.isArray(item.storageKeys)) {
      throw new Error("access list entry is malformed");
    }
    return {
      address: ethers.getAddress(item.address),
      storageKeys: item.storageKeys.map((k) => String(k).toLowerCase()),
    };
  });
}

/**
 * @param {object} ethers  the ethers v6 namespace (Hardhat's `ethers` also works)
 * @param {string} raw     the signed, serialized transaction (0x-hex, type 2)
 * @param {object} expected
 * @param {string} expected.from             approved sender address
 * @param {number} expected.chainId
 * @param {number} expected.nonce
 * @param {string} expected.data             approved creation bytecode (0x-hex)
 * @param {bigint} expected.gasLimit
 * @param {bigint} expected.maxFeePerGas
 * @param {bigint} expected.maxPriorityFeePerGas
 * @param {bigint} expected.gasLimitCeiling  highest gas limit that may be sent
 * @param {Array<{address: string, storageKeys: string[]}>} [expected.accessList]
 *                                           approved access list; absent means an empty list
 * @returns {{ok: boolean, mismatches: Array<{field: string, expected: string, actual: string}>, hash: string|null}}
 */
function verifySignedDeployTx(ethers, raw, expected) {
  if (typeof raw !== "string" || !/^0x02[0-9a-fA-F]+$/.test(raw)) {
    return {
      ok: false,
      mismatches: [{ field: "signed transaction", expected: "a type 2 signed transaction", actual: "not a type 2 signed transaction" }],
      hash: null,
    };
  }

  let tx;
  try {
    tx = ethers.Transaction.from(raw);
  } catch (err) {
    // The decoder message is not repeated: it can echo input.
    return {
      ok: false,
      mismatches: [{ field: "decode", expected: "a decodable signed transaction", actual: "decoding failed" }],
      hash: null,
    };
  }

  const mismatches = [];
  const check = (field, exp, act) => {
    if (exp !== act) mismatches.push({ field, expected: String(exp), actual: String(act) });
  };

  check("sender", ethers.getAddress(expected.from), tx.from ? ethers.getAddress(tx.from) : null);
  check("to (must be a creation)", null, tx.to);
  check("value", 0n, tx.value);
  check("chainId", BigInt(expected.chainId), tx.chainId);
  check("type", 2, tx.type);
  check("nonce", expected.nonce, tx.nonce);
  check("bytecode", expected.data.toLowerCase(), String(tx.data).toLowerCase());
  check("gasLimit", expected.gasLimit, tx.gasLimit);
  check("maxFeePerGas", expected.maxFeePerGas, tx.maxFeePerGas);
  check("maxPriorityFeePerGas", expected.maxPriorityFeePerGas, tx.maxPriorityFeePerGas);

  // Access list: an unexpected entry is refused before broadcast. Absent and empty compare equal.
  let approvedAccess = null;
  let signedAccess = null;
  try {
    approvedAccess = normalizeAccessList(ethers, expected.accessList);
  } catch (err) {
    mismatches.push({ field: "accessList", expected: "a well-formed approved access list", actual: "approved list unreadable" });
  }
  try {
    signedAccess = normalizeAccessList(ethers, tx.accessList);
  } catch (err) {
    mismatches.push({ field: "accessList", expected: "a well-formed access list", actual: "signed list unreadable" });
  }
  if (approvedAccess !== null && signedAccess !== null) {
    if (JSON.stringify(approvedAccess) !== JSON.stringify(signedAccess)) {
      mismatches.push({
        field: "accessList",
        expected: `${approvedAccess.length} approved entr${approvedAccess.length === 1 ? "y" : "ies"}`,
        actual: `${signedAccess.length} signed entr${signedAccess.length === 1 ? "y" : "ies"} (contents differ from the approved list)`,
      });
    }
  }

  if (tx.gasLimit > expected.gasLimitCeiling) {
    mismatches.push({
      field: "gasLimit ceiling",
      expected: `at most ${expected.gasLimitCeiling}`,
      actual: String(tx.gasLimit),
    });
  }

  return { ok: mismatches.length === 0, mismatches, hash: tx.hash };
}

module.exports = { buildDeployTx, verifySignedDeployTx };
