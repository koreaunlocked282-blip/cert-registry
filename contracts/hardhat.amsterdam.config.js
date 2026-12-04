/**
 * Local regression config: the same project, with Hardhat's `amsterdam` hardfork.
 *
 * Used only for test-amsterdam/ (see docs/DEPLOYMENT_GUIDE.md):
 *   npx hardhat test --config hardhat.amsterdam.config.js
 *
 * It shows what the LOCAL Amsterdam implementation computes for this bytecode. It is local
 * regression evidence only. It does not prove what the live Sepolia chain computes.
 * The default config (Osaka) is unchanged and is what `npx hardhat test` uses.
 */
const base = require("./hardhat.config.js");

module.exports = {
  ...base,
  networks: {
    ...base.networks,
    hardhat: { hardfork: "amsterdam" },
  },
  paths: {
    ...base.paths,
    tests: "./test-amsterdam",
  },
};
