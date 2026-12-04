/**
 * Deployment gas and fee policy. Pure functions: no network access and no file access.
 *
 * Two separate measurements, two separate checks:
 *   1. The EXACT MINIMUM: the lowest gas at which the creation succeeds on the chain, measured by
 *      eth_call binary search (scripts/lib/gasprobe.js). It must equal the chain's pinned reference
 *      exactly. checkExactMinimum does this check.
 *   2. The PROVIDER ESTIMATE: eth_estimateGas from the RPC. It must not be below the exact minimum,
 *      and must be at most ESTIMATE_TOLERANCE_PERCENT above it. checkProviderEstimate does this check.
 * The two checks never share a threshold.
 *
 * References are keyed by chain ID (referenceForChain). A reference is only valid for its chain
 * and for the rules that chain runs. The Sepolia reference is measured under Glamsterdam (EIP-8037)
 * rules; the local Osaka reference is for local tests only.
 */
const crypto = require("crypto");
const lib = require("./config");

/**
 * SHA-256 of the CODE part of the creation bytecode: the bytes before the trailing CBOR metadata.
 * The metadata trailer carries a hash that depends on the build environment, so it is excluded.
 * Verified: the sandbox build and the PC build differ only in that trailer, and their code parts
 * and calldata costs (27,800 gas) are identical.
 */
const REFERENCE_CODE_SHA256 = "656b2c7819561e62bac0b3157189ee157d72b5d08412113df2fa6ba4f2f9bda8";
/**
 * Pinned exact-minimum references, keyed by chain ID. Each entry records the evidence for its value.
 *
 * Sepolia (11155111): 2,945,928 is the exact minimum measured by eth_call on ONE Sepolia endpoint
 * (PublicNode). A second, independent live endpoint has NOT been checked. The same value is the gasUsed
 * of the creation under Hardhat's `amsterdam` hardfork (test-amsterdam/), which is local evidence only.
 * Measured 2026-12-04. Re-measure if the chain's rules change.
 *
 * Local Hardhat (31337): 435,562 is gasUsed under Osaka rules. It is for local tests only and is
 * refused for any other use (referenceForChain).
 */
const REFERENCES_BY_CHAIN = Object.freeze({
  11155111: Object.freeze({
    chainId: 11155111,
    name: "Sepolia (Glamsterdam, EIP-8037 state-gas rules)",
    deployGas: 2945928n,
    runtimeBytes: 1771,
    searchCeiling: 16777216n,
    testOnly: false,
    evidence: Object.freeze([
      "eth_call exact minimum on ONE live endpoint (PublicNode Sepolia): 2,945,928 (2026-12-04). No second endpoint checked.",
      "Local only: Hardhat hardfork amsterdam, gasUsed of the same bytecode: 2,945,928 (test-amsterdam/)",
      "Provider estimate on the same endpoint: 2,970,476 (0.83% above the minimum)",
    ]),
  }),
  31337: Object.freeze({
    chainId: 31337,
    name: "local Hardhat (Osaka rules), tests only",
    deployGas: 435562n,
    runtimeBytes: 1771,
    searchCeiling: 16777216n,
    testOnly: true,
    evidence: Object.freeze(["Hardhat hardfork osaka, gasUsed of the same bytecode: 435,562"]),
  }),
});

/**
 * Gas-limit ceiling check: the gas limit that will be sent must not exceed the search ceiling
 * (the per-transaction cap for this reference). Used before preview, before send, and on the signed bytes.
 * @returns {{ok: boolean, detail: string}}
 */
function checkGasLimitCeiling(gasLimit, ceiling) {
  if (typeof gasLimit !== "bigint" || gasLimit <= 0n) {
    return { ok: false, detail: "gas limit is not a positive number. No transaction was sent." };
  }
  const cap = BigInt(ceiling);
  const ok = gasLimit <= cap;
  return {
    ok,
    detail: ok
      ? `gas limit ${gasLimit} is within the ceiling ${cap}`
      : `gas limit ${gasLimit} is above the ceiling ${cap}. No transaction was sent.`,
  };
}

/** A provider estimate may be at most this percentage above the exact minimum. It may never be below it. */
const ESTIMATE_TOLERANCE_PERCENT = 10n;
/**
 * Policy ceiling for the approved EIP-1559 maxFeePerGas (wei). 50 gwei is far above the
 * current Sepolia fee, so it only blocks a runaway fee. Raising it needs review.
 */
const MAX_FEE_PER_GAS_CEILING_WEI = 50n * 10n ** 9n;

/**
 * Removes the trailing CBOR metadata of solc output. The last two bytes hold the big-endian
 * length of the metadata (excluding those two bytes). If that length does not fit, the input is
 * returned unchanged, so a non-standard trailer still changes the hash and is refused.
 */
function stripMetadataTrailer(buf) {
  if (buf.length < 3) return buf;
  const cut = buf.readUInt16BE(buf.length - 2) + 2;
  return cut < buf.length ? buf.subarray(0, buf.length - cut) : buf;
}

/**
 * Parses 0x-hex creation bytecode. Throws a ConfigError if the input is not 0x-hex.
 * @returns {{codeSha256: string, fullSha256: string, codeBytes: number, fullBytes: number}}
 */
function bytecodeFingerprint(hex) {
  if (typeof hex !== "string" || !/^0x([0-9a-fA-F]{2})+$/.test(hex)) {
    throw new lib.ConfigError(["Deployment bytecode is missing or not 0x-hex. No transaction was sent."]);
  }
  const full = Buffer.from(hex.slice(2), "hex");
  const code = stripMetadataTrailer(full);
  const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");
  return { codeSha256: sha(code), fullSha256: sha(full), codeBytes: code.length, fullBytes: full.length };
}

/** @returns {{ok: boolean, codeSha256: string, fullSha256: string, detail: string}} */
function checkBytecodeReference(hex) {
  const fp = bytecodeFingerprint(hex);
  if (fp.codeSha256 !== REFERENCE_CODE_SHA256) {
    return {
      ok: false,
      codeSha256: fp.codeSha256,
      fullSha256: fp.fullSha256,
      detail:
        `contract code SHA-256 ${fp.codeSha256} does not match the measured reference ${REFERENCE_CODE_SHA256}. ` +
        "The contract changed. Re-measure the local gas reference before deploying.",
    };
  }
  return {
    ok: true,
    codeSha256: fp.codeSha256,
    fullSha256: fp.fullSha256,
    detail: `contract code matches the measured reference (code SHA-256 ${fp.codeSha256}, ${fp.codeBytes} bytes)`,
  };
}

/**
 * The pinned reference for a chain. Throws a ConfigError for an unknown chain, and for a test-only
 * reference unless the caller explicitly allows test references (local tests only).
 * @returns {object} the frozen reference entry
 */
function referenceForChain(chainId, { allowTestReferences = false } = {}) {
  const ref = REFERENCES_BY_CHAIN[Number(chainId)];
  if (!ref) {
    throw new lib.ConfigError([`No gas reference is pinned for chain ID ${Number(chainId)}. No transaction was sent.`]);
  }
  if (ref.testOnly && !allowTestReferences) {
    throw new lib.ConfigError([
      `The gas reference for chain ID ${Number(chainId)} is for local tests only. No transaction was sent.`,
    ]);
  }
  return ref;
}

/**
 * Exact-minimum check. The measurement must be a clean "minimum" result, equal to the pinned
 * deployGas exactly, and the runtime must have the pinned length. There is no tolerance here.
 * @param {{status: string, minGas: bigint|null, runtimeBytes: number|null, detail: string}} measurement
 * @param {object} reference  an entry from referenceForChain
 * @returns {{ok: boolean, detail: string}}
 */
function checkExactMinimum(measurement, reference) {
  if (!measurement || measurement.status !== "minimum") {
    const why = measurement ? `${measurement.status}: ${measurement.detail}` : "no measurement";
    return { ok: false, detail: `exact minimum was not established (${why}). No transaction was sent.` };
  }
  if (measurement.minGas !== reference.deployGas) {
    return {
      ok: false,
      detail:
        `exact minimum ${measurement.minGas} differs from the pinned ${reference.name} reference ${reference.deployGas}. ` +
        "The chain's rules or the contract code differ from the measurement. No transaction was sent.",
    };
  }
  if (measurement.runtimeBytes !== reference.runtimeBytes) {
    return {
      ok: false,
      detail: `runtime is ${measurement.runtimeBytes} bytes, but the pinned reference is ${reference.runtimeBytes}. No transaction was sent.`,
    };
  }
  return {
    ok: true,
    detail: `exact minimum ${measurement.minGas} equals the pinned ${reference.name} reference, runtime ${reference.runtimeBytes} bytes`,
  };
}

/**
 * Provider-estimate check. Compared with the exact minimum, not with the reference constant.
 * The estimate must not be below the minimum (an undershoot is the dangerous direction) and must be
 * at most ESTIMATE_TOLERANCE_PERCENT above it.
 * @param {{liveEstimate: bigint|null, minimum: bigint|null}} args
 * @returns {{ok: boolean, detail: string}}
 */
function checkProviderEstimate({ liveEstimate, minimum }) {
  if (typeof liveEstimate !== "bigint" || liveEstimate <= 0n) {
    return { ok: false, detail: "provider gas estimate is unavailable or not a positive number. No transaction was sent." };
  }
  if (typeof minimum !== "bigint" || minimum <= 0n) {
    return { ok: false, detail: "there is no exact minimum to compare the provider estimate with. No transaction was sent." };
  }
  if (liveEstimate < minimum) {
    return {
      ok: false,
      detail: `provider estimate ${liveEstimate} is below the exact minimum ${minimum}. An undershoot is refused. No transaction was sent.`,
    };
  }
  if (liveEstimate * 100n > minimum * (100n + ESTIMATE_TOLERANCE_PERCENT)) {
    return {
      ok: false,
      detail:
        `provider estimate ${liveEstimate} is more than ${ESTIMATE_TOLERANCE_PERCENT}% above the exact minimum ${minimum}. ` +
        "The RPC and the chain disagree about this transaction. No transaction was sent.",
    };
  }
  return {
    ok: true,
    detail: `provider estimate ${liveEstimate} is ${liveEstimate - minimum} gas above the exact minimum ${minimum}, within ${ESTIMATE_TOLERANCE_PERCENT}%`,
  };
}

/**
 * EIP-1559 fees only. Throws a ConfigError if the node did not report both fields.
 * The priority fee is clamped so it never exceeds the cap.
 * @returns {{maxFeePerGas: bigint, maxPriorityFeePerGas: bigint}}
 */
function planFees(fee) {
  const maxFee = fee ? fee.maxFeePerGas : null;
  const priority = fee ? fee.maxPriorityFeePerGas : null;
  if (typeof maxFee !== "bigint" || maxFee <= 0n) {
    throw new lib.ConfigError(["fee data is missing: the node did not report a positive maxFeePerGas (EIP-1559). No transaction was sent."]);
  }
  if (typeof priority !== "bigint" || priority < 0n) {
    throw new lib.ConfigError(["fee data is missing: the node did not report maxPriorityFeePerGas (EIP-1559). No transaction was sent."]);
  }
  return { maxFeePerGas: maxFee, maxPriorityFeePerGas: priority > maxFee ? maxFee : priority };
}

/** @returns {{ok: boolean, detail: string}} */
function checkFeeCeiling(maxFeePerGas) {
  const ok = maxFeePerGas <= MAX_FEE_PER_GAS_CEILING_WEI;
  return {
    ok,
    detail: ok
      ? `fee cap ${maxFeePerGas} wei is within the policy ceiling`
      : `fee cap ${maxFeePerGas} wei exceeds the policy ceiling ${MAX_FEE_PER_GAS_CEILING_WEI} wei. No transaction was sent.`,
  };
}

/**
 * The fee cap that was approved in the preview must not be exceeded at send time.
 * Any increase refuses; the fee is never raised silently.
 * @returns {{ok: boolean, detail: string}}
 */
function checkFeeDrift(approvedMaxFeePerGas, liveMaxFeePerGas) {
  const ok = typeof liveMaxFeePerGas === "bigint" && liveMaxFeePerGas <= approvedMaxFeePerGas;
  return {
    ok,
    detail: ok
      ? "live fee cap has not risen above the approved preview"
      : `live fee cap ${liveMaxFeePerGas} wei is above the approved ${approvedMaxFeePerGas} wei. ` +
        "Fees rose after the preview. No transaction was sent. Run again to see a new preview.",
  };
}

module.exports = {
  REFERENCE_CODE_SHA256,
  REFERENCES_BY_CHAIN,
  ESTIMATE_TOLERANCE_PERCENT,
  MAX_FEE_PER_GAS_CEILING_WEI,
  stripMetadataTrailer,
  bytecodeFingerprint,
  checkBytecodeReference,
  referenceForChain,
  checkExactMinimum,
  checkProviderEstimate,
  checkGasLimitCeiling,
  planFees,
  checkFeeCeiling,
  checkFeeDrift,
};
