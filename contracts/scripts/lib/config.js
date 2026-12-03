/**
 * Shared, pure helpers for the Sepolia deployment workflow.
 *
 * Nothing in this file talks to the network or reads a private key from disk.
 * Every function that handles a secret avoids returning or printing it.
 * Error messages name the missing or malformed variable, never its value.
 */
const fs = require("fs");
const path = require("path");

/** Sepolia testnet chain ID. Deployment is refused on any other chain. */
const SEPOLIA_CHAIN_ID = 11155111;

/** Folder for deployment records. Records contain public data only (no secrets). */
const DEPLOYMENTS_DIR = path.join(__dirname, "..", "..", "deployments");

const PRIVATE_KEY_RE = /^0x[0-9a-fA-F]{64}$/;
const ETHERSCAN_KEY_RE = /^[A-Za-z0-9]{20,64}$/;
const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

class ConfigError extends Error {
  constructor(messages) {
    super(messages.join("\n"));
    this.name = "ConfigError";
    this.problems = messages;
  }
}

function isValidPrivateKey(value) {
  return typeof value === "string" && PRIVATE_KEY_RE.test(value);
}

function isValidAddress(value) {
  return typeof value === "string" && ADDRESS_RE.test(value);
}

/**
 * Returns an error message string, or null if the RPC URL is acceptable.
 * Accepts only public https endpoints. Rejects localhost and mainnet-looking hosts.
 */
function checkRpcUrl(value) {
  if (!value) return "SEPOLIA_RPC_URL is missing. Add it to contracts/.env (see docs/DEPLOYMENT_GUIDE.md).";
  let url;
  try {
    url = new URL(value);
  } catch {
    return "SEPOLIA_RPC_URL is not a valid URL. Expected https://<provider-sepolia-endpoint>.";
  }
  if (url.protocol !== "https:") {
    return "SEPOLIA_RPC_URL must start with https://. Plain http is not accepted for deployment.";
  }
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
    return "SEPOLIA_RPC_URL points to localhost. Deployment needs a public Sepolia endpoint.";
  }
  if (/mainnet/.test(host + url.pathname.toLowerCase())) {
    return "SEPOLIA_RPC_URL looks like a mainnet endpoint. Use a Sepolia endpoint only.";
  }
  return null;
}

function checkPrivateKey(value) {
  if (!value) return "DEPLOYER_PRIVATE_KEY is missing. Add it to contracts/.env. It must never be committed.";
  if (!isValidPrivateKey(value)) {
    // Do not echo the value, even partially.
    return "DEPLOYER_PRIVATE_KEY is malformed. Expected 0x followed by 64 hexadecimal characters. The value was not printed.";
  }
  return null;
}

function checkEtherscanKey(value) {
  if (!value) return "ETHERSCAN_API_KEY is missing. It is required for Etherscan verification (see docs/DEPLOYMENT_GUIDE.md).";
  if (!ETHERSCAN_KEY_RE.test(value)) {
    return "ETHERSCAN_API_KEY is malformed. Expected 20 to 64 letters or digits. The value was not printed.";
  }
  return null;
}

/**
 * Verification-only key check, used by the Etherscan verification hook in hardhat.config.js.
 * Deployment does not call this, so deploying never depends on an Etherscan key.
 * The message names the variable and never prints its value.
 *
 * @param {unknown} apiKey  the apiKey value the verify plugin would use
 * @throws {ConfigError} with a verification-specific message when the key is unusable
 */
function assertEtherscanVerificationKey(apiKey) {
  const problem = checkEtherscanKey(apiKey);
  if (problem) {
    throw new ConfigError([
      "Etherscan verification stopped. No verification request was sent. The deployment itself is unaffected.",
      problem,
    ]);
  }
}

/**
 * Chooses which verification services `hardhat verify` may use. Pure, no network, no logging.
 *
 * - ETHERSCAN_API_KEY empty or unset: Etherscan is disabled and Sourcify is enabled.
 *   Sourcify needs no account and no API key, so verification works without any sign-up.
 * - ETHERSCAN_API_KEY set (valid or not): Etherscan stays enabled and Sourcify is disabled.
 *   A malformed key is not silently replaced by Sourcify. The Etherscan guard in
 *   hardhat.config.js reports it instead, so the problem is visible.
 *
 * Deployment does not call this. Only verification does.
 *
 * @param {unknown} apiKey  the value of ETHERSCAN_API_KEY (never printed)
 * @returns {{etherscanEnabled: boolean, sourcifyEnabled: boolean}}
 */
function resolveVerificationServices(apiKey) {
  const keyPresent = typeof apiKey === "string" && apiKey.length > 0;
  return { etherscanEnabled: keyPresent, sourcifyEnabled: !keyPresent };
}

/**
 * Reads and validates deployment configuration from an env-like object.
 *
 * @param {object} env                 e.g. process.env
 * @param {object} opts
 * @param {boolean} opts.needPrivateKey  deployment needs the deployer key
 * @param {boolean} opts.needApiKey      verification needs the Etherscan key
 * @returns {{rpcUrl: string, privateKey: string|undefined, etherscanKey: string|undefined}}
 * @throws {ConfigError} with one message per problem (no secret values)
 */
function loadDeployConfig(env, { needPrivateKey = true, needApiKey = false } = {}) {
  const problems = [];

  const rpcProblem = checkRpcUrl(env.SEPOLIA_RPC_URL);
  if (rpcProblem) problems.push(rpcProblem);

  if (needPrivateKey) {
    const keyProblem = checkPrivateKey(env.DEPLOYER_PRIVATE_KEY);
    if (keyProblem) problems.push(keyProblem);
  }

  if (needApiKey) {
    const apiProblem = checkEtherscanKey(env.ETHERSCAN_API_KEY);
    if (apiProblem) problems.push(apiProblem);
  }

  if (problems.length > 0) throw new ConfigError(problems);

  return {
    rpcUrl: env.SEPOLIA_RPC_URL,
    privateKey: needPrivateKey ? env.DEPLOYER_PRIVATE_KEY : undefined,
    etherscanKey: needApiKey ? env.ETHERSCAN_API_KEY : undefined,
  };
}

/**
 * Throws unless the chain ID is Sepolia. Accepts number or bigint.
 */
function assertSepolia(chainId) {
  if (Number(chainId) !== SEPOLIA_CHAIN_ID) {
    throw new ConfigError([
      `Wrong network: chain ID ${Number(chainId)} is not Sepolia (${SEPOLIA_CHAIN_ID}). ` +
        "Stop. Check SEPOLIA_RPC_URL and the --network flag.",
    ]);
  }
}

/**
 * Removes secrets and private endpoint details from text before it is printed.
 * - Replaces each known secret value with [REDACTED].
 * - Replaces anything shaped like a 32-byte hex private key with [REDACTED_KEY].
 * - Keeps only protocol and host of any URL, so API keys in URL paths are removed.
 */
function redact(text, secrets = []) {
  let out = String(text);
  for (const secret of secrets) {
    if (typeof secret === "string" && secret.length >= 8) {
      out = out.split(secret).join("[REDACTED]");
    }
  }
  out = out.replace(/0x[0-9a-fA-F]{64}/g, "[REDACTED_KEY]");
  out = out.replace(/https?:\/\/[^\s"'`)]+/g, (match) => {
    try {
      const url = new URL(match);
      return `${url.protocol}//${url.host}/[REDACTED_PATH]`;
    } catch {
      return "[REDACTED_URL]";
    }
  });
  return out;
}

function recordPathFor(networkName) {
  if (!/^[a-z]+$/.test(networkName)) throw new Error("Invalid network name for deployment record.");
  return path.join(DEPLOYMENTS_DIR, `${networkName}.json`);
}

/**
 * Builds the deployment metadata object. Contains public data only.
 */
function buildDeploymentRecord({
  network,
  chainId,
  contractAddress,
  adminAddress,
  deploymentTxHash,
  deploymentBlockNumber,
  compilerVersion,
  deploymentTimestamp,
}) {
  return {
    schemaVersion: 1,
    network,
    chainId: Number(chainId),
    contractAddress,
    adminAddress,
    deploymentTxHash,
    deploymentBlockNumber: Number(deploymentBlockNumber),
    compilerVersion,
    deploymentTimestamp,
  };
}

const REQUIRED_RECORD_FIELDS = [
  "schemaVersion",
  "network",
  "chainId",
  "contractAddress",
  "adminAddress",
  "deploymentTxHash",
  "deploymentBlockNumber",
  "compilerVersion",
  "deploymentTimestamp",
];

/** Returns a list of missing or malformed record fields. Empty list means the shape is valid. */
function validateRecordShape(record) {
  const problems = [];
  if (!record || typeof record !== "object") return ["Deployment record is not a JSON object."];
  for (const field of REQUIRED_RECORD_FIELDS) {
    if (record[field] === undefined || record[field] === null || record[field] === "") {
      problems.push(`Deployment record is missing field: ${field}`);
    }
  }
  if (problems.length) return problems;
  if (!isValidAddress(record.contractAddress)) problems.push("Deployment record: contractAddress is not a valid address.");
  if (!isValidAddress(record.adminAddress)) problems.push("Deployment record: adminAddress is not a valid address.");
  if (!/^0x[0-9a-fA-F]{64}$/.test(record.deploymentTxHash)) problems.push("Deployment record: deploymentTxHash is malformed.");
  return problems;
}

/**
 * Writes a deployment record only if no record exists yet. Never overwrites.
 * Uses the 'wx' flag, which fails if the file exists.
 */
function writeDeploymentRecordSafe(filePath, record) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (fs.existsSync(filePath)) {
    throw new ConfigError([
      `A deployment record already exists: ${path.basename(filePath)}. ` +
        "It was not overwritten. Review it, then move it aside manually before a new deployment (see docs/DEPLOYMENT_GUIDE.md).",
    ]);
  }
  const body = JSON.stringify(record, null, 2) + "\n";
  fs.writeFileSync(filePath, body, { flag: "wx" });
}

function readDeploymentRecord(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new ConfigError([`No deployment record found at ${path.basename(filePath)}. Deploy first, or check the network name.`]);
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    throw new ConfigError([`Deployment record ${path.basename(filePath)} is not valid JSON. It was not modified.`]);
  }
}

/**
 * Runs the post-deployment checks. All network access is injected, so this is testable.
 *
 * @param {object} args
 * @param {object} args.record          parsed deployment record
 * @param {bigint|number} args.expectedChainId
 * @param {() => Promise<bigint|number>} args.getChainId
 * @param {(address: string) => Promise<string>} args.getCode
 * @param {() => Promise<string>} args.readAdmin
 * @param {(address: string) => Promise<boolean>} [args.readIsIssuer]
 * @param {string} [args.expectedRuntimeBytecode] compiled deployedBytecode (0x-hex) from the artifact
 * @returns {Promise<{checks: Array<{name: string, pass: boolean, detail: string}>, passed: boolean}>}
 */
async function runDeploymentChecks({
  record,
  expectedChainId,
  getChainId,
  getCode,
  readAdmin,
  readIsIssuer,
  expectedRuntimeBytecode,
}) {
  const checks = [];
  const add = (name, pass, detail) => checks.push({ name, pass: Boolean(pass), detail });

  const shapeProblems = validateRecordShape(record);
  add("Record has all required fields", shapeProblems.length === 0, shapeProblems.length ? shapeProblems.join("; ") : "OK");
  if (shapeProblems.length) return { checks, passed: false };

  const chainId = await getChainId();
  add(
    `Connected chain ID is ${expectedChainId}`,
    Number(chainId) === Number(expectedChainId) && Number(record.chainId) === Number(expectedChainId),
    `connected=${Number(chainId)}, record=${record.chainId}, expected=${Number(expectedChainId)}`
  );

  const code = await getCode(record.contractAddress);
  const hasCode = typeof code === "string" && code !== "0x" && code.length > 2;
  add(
    "Contract address has deployed bytecode",
    hasCode,
    hasCode ? "bytecode present" : "no bytecode at this address"
  );

  if (hasCode && expectedRuntimeBytecode) {
    // Length check only. Immutable values (admin) are patched into the deployed code,
    // so an exact byte comparison would fail. Full source-level verification is done by
    // Etherscan (docs/DEPLOYMENT_GUIDE.md, not submitted in Phase 4A).
    add(
      "Deployed code size matches compiled artifact",
      code.length === expectedRuntimeBytecode.length,
      `deployed=${(code.length - 2) / 2} bytes, artifact=${(expectedRuntimeBytecode.length - 2) / 2} bytes`
    );
  }

  // A read that throws (for example, no contract code at the address) is a failed check, not a crash.
  let onChainAdmin;
  try {
    onChainAdmin = await readAdmin();
  } catch {
    onChainAdmin = undefined;
  }
  add(
    "admin() matches the recorded admin",
    onChainAdmin !== undefined && String(onChainAdmin).toLowerCase() === String(record.adminAddress).toLowerCase(),
    onChainAdmin === undefined
      ? "admin() could not be read at this address"
      : `on-chain=${onChainAdmin}, record=${record.adminAddress}`
  );

  if (readIsIssuer) {
    // Informational: the admin is not an issuer unless explicitly approved (D11).
    let adminIsIssuer = null;
    try {
      adminIsIssuer = await readIsIssuer(record.adminAddress);
    } catch {
      adminIsIssuer = null;
    }
    checks.push({
      name: "INFO: admin approved as issuer?",
      pass: true,
      detail:
        adminIsIssuer === null
          ? "could not be read"
          : adminIsIssuer
          ? "yes. Review this: the production deployment should not approve the admin as an issuer (SECURITY.md SR-05)."
          : "no (expected)",
    });
  }

  const passed = checks.filter((c) => !c.name.startsWith("INFO")).every((c) => c.pass);
  return { checks, passed };
}

module.exports = {
  SEPOLIA_CHAIN_ID,
  DEPLOYMENTS_DIR,
  ConfigError,
  isValidPrivateKey,
  isValidAddress,
  checkRpcUrl,
  checkPrivateKey,
  checkEtherscanKey,
  assertEtherscanVerificationKey,
  resolveVerificationServices,
  loadDeployConfig,
  assertSepolia,
  redact,
  recordPathFor,
  buildDeploymentRecord,
  validateRecordShape,
  writeDeploymentRecordSafe,
  readDeploymentRecord,
  runDeploymentChecks,
};
