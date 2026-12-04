/**
 * READ-ONLY diagnostic for the deployment gas estimate. Sepolia only. Sends no transaction.
 *
 * Usage (from the contracts folder, Windows PowerShell):
 *   npm.cmd run diagnose:estimate
 *
 * Optional second endpoint, set only in the current PowerShell session (never written to .env):
 *   $env:SECOND_SEPOLIA_RPC_URL = "https://<second-public-endpoint>"
 *   npm.cmd run diagnose:estimate
 *
 * Prints addresses, hosts, chain ID, block data, gas values, and fingerprints. Never prints a
 * private key, a full RPC URL (only the host), or an API key. Changes no file.
 */
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");
const lib = require("./lib/config");
const estimate = require("./lib/estimate");
const diag = require("./lib/diagnostics");

const ENV_FILE = path.join(__dirname, "..", ".env");
if (fs.existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE);
}

const ARTIFACT = path.join(__dirname, "..", "artifacts", "contracts", "CertificateRegistry.sol", "CertificateRegistry.json");
const TIMEOUT_MS = 20000;

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return "(invalid URL)";
  }
}

/** Only HTTPS public endpoints, or a loopback address for local testing. */
function endpointProblem(url) {
  if (!url) return "not set";
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return "not a valid URL";
  }
  const local = parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost";
  if (parsed.protocol !== "https:" && !local) return "must be https";
  return null;
}

function makeCall(url) {
  let nextId = 1;
  return async (method, params) => {
    let res;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      // Network errors can echo the URL. Report only the method and the host.
      throw new Error(`${method}: no usable response from the endpoint`);
    }
    if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
    const body = await res.json();
    if (body.error) {
      // Keep the node message (it is needed to tell "too little gas" from other failures). Redact secrets.
      const msg = lib.redact(String(body.error.message || ""), [process.env.DEPLOYER_PRIVATE_KEY, process.env.SEPOLIA_RPC_URL, process.env.SECOND_SEPOLIA_RPC_URL]);
      throw new Error(`${method}: ${msg} (code ${body.error.code})`);
    }
    return body.result;
  };
}

async function diagnoseEndpoint(label, url, artifact, from) {
  console.log(`\n=== ${label}: ${hostOf(url)} ===`);
  const problem = endpointProblem(url);
  if (problem) {
    console.log(`Endpoint ${problem}. Skipped.`);
    return { ok: false };
  }
  const call = makeCall(url);

  try {
    const chainId = Number(BigInt(await call("eth_chainId", [])));
    console.log(`Chain ID: ${chainId}${chainId === lib.SEPOLIA_CHAIN_ID ? " (Sepolia)" : " (NOT Sepolia)"}`);
    if (chainId !== lib.SEPOLIA_CHAIN_ID) {
      console.log("Stopped: not Sepolia. Nothing else was checked.");
      return { ok: false };
    }

    const block = await call("eth_getBlockByNumber", ["latest", false]);
    console.log(`Latest block: ${Number(BigInt(block.number))}, block gas limit ${BigInt(block.gasLimit)}`);
    console.log(`Base fee: ${block.baseFeePerGas ? BigInt(block.baseFeePerGas) : "n/a"} wei`);

    const variants = await diag.estimateVariants(call, { from, data: artifact.bytecode });
    console.log("Estimates (eth_estimateGas, latest):");
    for (const [name, value] of Object.entries(variants)) {
      console.log(`  ${name}: ${value}`);
    }

    const measurement = await diag.measureExactMinimum(call, { from, data: artifact.bytecode, value: "0x0" });
    console.log(
      `Exact minimum (eth_call search, zero value): ` +
        (measurement.status === "minimum"
          ? `${measurement.minGas} gas, runtime ${measurement.runtimeBytes} bytes (${measurement.probes} probes)`
          : `${measurement.status}: ${measurement.detail}`)
    );

    const live = variants.admin_from_latest;
    const reference = estimate.referenceForChain(chainId);
    for (const line of diag.assessEstimate({
      liveEstimate: typeof live === "bigint" ? live : null,
      measurement,
      reference,
    })) {
      console.log(`Assessment: ${line}`);
    }
    const cal = await diag.calibrateWithRecentCreation(call, { maxBlocks: 30 });
    if (cal) {
      console.log(`Calibration (real creation in block ${cal.blockNumber}, tx ${cal.txHash}): gasUsed ${cal.gasUsed}, endpoint estimate for the same transaction ${cal.endpointEstimate}, ratio ${cal.ratio}`);
      const within = Math.abs(cal.ratio - 1) <= 0.1;
      console.log(`Assessment: ${within ? "the endpoint estimates real creations within 10% of gasUsed." : "the endpoint estimates real creations differently from gasUsed. Its creation estimates are unreliable in general."}`);
    } else {
      console.log("Calibration: no suitable recent creation found in the last 30 blocks.");
    }

    return { ok: true, live, measurement };
  } catch (err) {
    console.log(`Stopped: ${lib.redact(err.message, [process.env.DEPLOYER_PRIVATE_KEY, process.env.SEPOLIA_RPC_URL, process.env.SECOND_SEPOLIA_RPC_URL])}`);
    return { ok: false };
  }
}

async function main() {
  if (!fs.existsSync(ARTIFACT)) {
    throw new Error("Compiled artifact not found. Run npm.cmd run compile first.");
  }
  const artifact = JSON.parse(fs.readFileSync(ARTIFACT, "utf8"));
  const fp = estimate.checkBytecodeReference(artifact.bytecode);
  console.log("=== Creation bytecode ===");
  console.log(`Code SHA-256 matches reference: ${fp.ok}`);
  console.log(`Code SHA-256: ${fp.codeSha256}`);
  console.log(`Pinned Sepolia reference gas: ${estimate.referenceForChain(lib.SEPOLIA_CHAIN_ID).deployGas}`);

  const key = process.env.DEPLOYER_PRIVATE_KEY;
  if (lib.checkPrivateKey(key)) {
    // Shape only. The key value is never printed.
    console.log("DEPLOYER_PRIVATE_KEY is missing or malformed. Stopped.");
    process.exitCode = 1;
    return;
  }
  const from = ethers.computeAddress(key);
  console.log(`Deployer (public address): ${from}`);

  const primary = await diagnoseEndpoint("Primary (SEPOLIA_RPC_URL)", process.env.SEPOLIA_RPC_URL || "", artifact, from);
  if (process.env.SECOND_SEPOLIA_RPC_URL) {
    await diagnoseEndpoint("Second (SECOND_SEPOLIA_RPC_URL)", process.env.SECOND_SEPOLIA_RPC_URL, artifact, from);
  } else {
    console.log("\nNo second endpoint set. To compare, set $env:SECOND_SEPOLIA_RPC_URL in this PowerShell session.");
  }
  if (!primary.ok) process.exitCode = 1;
}

main().catch((err) => {
  console.error("Diagnostic stopped with an error. Nothing was sent.");
  console.error(lib.redact(err && err.message ? err.message : String(err), [process.env.DEPLOYER_PRIVATE_KEY, process.env.SEPOLIA_RPC_URL, process.env.SECOND_SEPOLIA_RPC_URL, process.env.ETHERSCAN_API_KEY]));
  process.exitCode = 1;
});
