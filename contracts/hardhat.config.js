require("@nomicfoundation/hardhat-toolbox");
const fs = require("fs");
const path = require("path");
const { isValidPrivateKey, SEPOLIA_CHAIN_ID, resolveVerificationServices } = require("./scripts/lib/config");

/**
 * Load local secrets from contracts/.env if the file exists.
 * process.loadEnvFile (Node 20.12+ / 22) does not overwrite variables already set in the shell.
 * The .env file is ignored by Git. Never commit it. Only .env.example is tracked.
 */
const ENV_FILE = path.join(__dirname, ".env");
if (fs.existsSync(ENV_FILE)) {
  process.loadEnvFile(ENV_FILE);
}

/**
 * Offline compiler override.
 *
 * The Solidity compiler binary host (binaries.soliditylang.org) is not reachable from
 * the build sandbox. The compiler is instead taken from the `solc` npm package
 * (solc-js, version 0.8.24), which ships the compiler inside node_modules.
 * Hardhat accepts this as a valid compiler build (isSolcJs = true).
 *
 * On a normal developer machine this override is harmless; remove it to use the
 * native compiler download instead.
 */
const { subtask } = require("hardhat/config");
const { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } = require("hardhat/builtin-tasks/task-names");

subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD, async (args, hre, runSuper) => {
  if (args.solcVersion === "0.8.24") {
    const solcJs = require("solc");
    const longVersion = solcJs.version();
    // Guard: the bundled compiler must really be 0.8.24, otherwise the build label lies.
    if (!longVersion.startsWith("0.8.24+")) {
      throw new Error(`Bundled solc is ${longVersion}, expected 0.8.24. Run: npm install --save-exact solc@0.8.24`);
    }
    return {
      compilerPath: require.resolve("solc/soljson.js"),
      isSolcJs: true,
      version: "0.8.24",
      longVersion,
    };
  }
  return runSuper();
});

/**
 * Verification-only key guard.
 *
 * The verify plugin sends whatever apiKey it is given, so an empty key would fail later with
 * an unclear API error. This hook runs before the Etherscan request is made and stops with a
 * clear message instead. It applies only to Etherscan verification. Deployment never reaches it,
 * so deploying does not depend on an Etherscan key.
 */
const { TASK_VERIFY_ETHERSCAN } = require("@nomicfoundation/hardhat-verify/internal/task-names");
const { assertEtherscanVerificationKey } = require("./scripts/lib/config");

subtask(TASK_VERIFY_ETHERSCAN, async (args, hre, runSuper) => {
  assertEtherscanVerificationKey(hre.config.etherscan.apiKey);
  return runSuper();
});

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: "cancun",
    },
  },
  paths: {
    sources: "./contracts",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts",
  },
  networks: {
    // Sepolia is defined only for deployment and verification scripts.
    // If SEPOLIA_RPC_URL or DEPLOYER_PRIVATE_KEY is missing, the scripts stop with a
    // clear message (scripts/lib/config.js). There is no silent fallback to another chain.
    // The url is left empty when unset; Hardhat never uses an empty url.
    sepolia: {
      url: process.env.SEPOLIA_RPC_URL || "",
      chainId: SEPOLIA_CHAIN_ID,
      accounts: isValidPrivateKey(process.env.DEPLOYER_PRIVATE_KEY) ? [process.env.DEPLOYER_PRIVATE_KEY] : [],
    },
  },
  // Verification services, chosen by resolveVerificationServices (scripts/lib/config.js).
  // No ETHERSCAN_API_KEY: Sourcify only, with no account or key. Key set: Etherscan only.
  // Used only by `npx hardhat verify --network sepolia`. The key is never printed.
  etherscan: {
    enabled: resolveVerificationServices(process.env.ETHERSCAN_API_KEY).etherscanEnabled,
    apiKey: process.env.ETHERSCAN_API_KEY || "",
  },
  sourcify: {
    enabled: resolveVerificationServices(process.env.ETHERSCAN_API_KEY).sourcifyEnabled,
  },
};
