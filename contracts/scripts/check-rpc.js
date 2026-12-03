/**
 * Read-only check that SEPOLIA_RPC_URL answers and is the Sepolia chain (ID 11155111).
 *
 * Sends only eth_chainId and eth_blockNumber. No transaction, no private key, no API key.
 * Prints the host only, never the full URL.
 *
 * Usage (from the contracts folder):
 *   npm run rpc:check
 *
 * Reads contracts/.env if it exists, the same way hardhat.config.js does.
 */
const fs = require("fs");
const path = require("path");
const lib = require("./lib/config");
const { checkSepoliaRpc } = require("./lib/rpc");

const ENV_FILE = path.join(__dirname, "..", ".env");
if (fs.existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE);
}

async function main() {
  const result = await checkSepoliaRpc({ url: process.env.SEPOLIA_RPC_URL });

  console.log("=== Sepolia RPC connectivity (read-only) ===");
  console.log(`Endpoint host: ${lib.redact(result.host)}`);
  if (result.ok) {
    console.log(`[PASS] Chain ID is ${result.chainId} (Sepolia)`);
    console.log(`[PASS] Latest block number read: ${result.blockNumber}`);
    console.log("Overall: PASS");
  } else {
    for (const problem of result.problems) {
      console.log(`[FAIL] ${lib.redact(problem, [process.env.SEPOLIA_RPC_URL])}`);
    }
    console.log("Overall: FAIL");
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("RPC check stopped with an error:");
  console.error(lib.redact(err && err.message ? err.message : String(err), [process.env.SEPOLIA_RPC_URL]));
  process.exitCode = 1;
});
