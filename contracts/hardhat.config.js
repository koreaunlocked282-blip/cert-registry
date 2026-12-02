require("@nomicfoundation/hardhat-toolbox");
const path = require("path");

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
};
