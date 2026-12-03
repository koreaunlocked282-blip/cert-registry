/**
 * Read-only Sepolia preflight: everything that can be checked before any transaction.
 *
 * Sends NO transaction and writes NO file. It never prints a secret.
 * Network reads use the same read-only oracle as the deployment (balance, nonce, estimate, fees).
 *
 * Output rules: addresses (public) may be printed. Private keys, RPC URL paths, and API keys
 * are never printed. Errors are redacted.
 */
const fs = require("fs");
const lib = require("./config");
const { GAS_MARGIN_PERCENT, requiredDeploymentWei, evaluateBalance } = require("./gas");
const { providerGasOracle } = require("./deployment");

/**
 * Gas reserves for the two steps that come after deployment. Used only for the balance check.
 * Measured on the local Hardhat network (not a live Sepolia estimate):
 *   addIssuer 45,745 gas, issue 51,104 gas, revoke 48,308 gas.
 * Each reserve is the measured gas plus the same GAS_MARGIN_PERCENT (20%) used for deployment,
 * rounded up. Live fee data is read on every run.
 */
function withMargin(gas) {
  return (gas * (100n + GAS_MARGIN_PERCENT) + 99n) / 100n;
}
const APPROVAL_GAS_RESERVE = withMargin(45745n); // admin approves one issuer (addIssuer): 54,894
const ISSUER_GAS_RESERVE = withMargin(51104n + 48308n); // issuer issues and revokes one certificate: 119,295

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

function sameAddress(a, b) {
  return String(a).toLowerCase() === String(b).toLowerCase();
}

/**
 * @param {object} opts
 * @param {object} opts.env                 environment object (process.env)
 * @param {object} opts.ethers              Hardhat ethers (or compatible)
 * @param {string} opts.networkName         network in use
 * @param {string} opts.expectedNetworkName required network name
 * @param {number} opts.expectedChainId     required chain ID
 * @param {string} opts.recordPath          deployment record path; must NOT exist yet
 * @param {string} opts.deployData          CertificateRegistry creation bytecode (0x-hex)
 * @param {object} [opts.oracle]            read-only oracle; defaults to the Hardhat provider
 * @returns {Promise<{checks: Array<{name: string, pass: boolean, detail: string}>, passed: boolean,
 *                    adminAddress?: string, issuerAddress?: string}>}
 */
async function runSepoliaPreflight(opts) {
  const { env, ethers, networkName, expectedNetworkName, expectedChainId, recordPath, deployData } = opts;
  const oracle = opts.oracle || providerGasOracle(ethers);
  const checks = [];
  const add = (name, pass, detail) => checks.push({ name, pass: Boolean(pass), detail });
  const secrets = [env.DEPLOYER_PRIVATE_KEY, env.SEPOLIA_RPC_URL, env.ETHERSCAN_API_KEY];
  const redact = (text) => lib.redact(text, secrets);

  // 1. Network name (fail-fast).
  add(
    `Network is "${expectedNetworkName}"`,
    networkName === expectedNetworkName,
    networkName === expectedNetworkName ? "OK" : `running on "${networkName}"`
  );

  // 2. RPC URL shape. Only the verdict is shown, never the URL.
  const rpcProblem = lib.checkRpcUrl(env.SEPOLIA_RPC_URL);
  add("SEPOLIA_RPC_URL is a public https endpoint", !rpcProblem, rpcProblem || "OK (value not shown)");

  // 3. Admin (deployer) key: valid shape, and derive its public address locally.
  let adminAddress;
  if (lib.checkPrivateKey(env.DEPLOYER_PRIVATE_KEY)) {
    add("DEPLOYER_PRIVATE_KEY is set and well-formed", false, lib.checkPrivateKey(env.DEPLOYER_PRIVATE_KEY));
  } else {
    adminAddress = ethers.computeAddress(env.DEPLOYER_PRIVATE_KEY);
    add("DEPLOYER_PRIVATE_KEY is set and well-formed", true, `admin address derived locally: ${adminAddress}`);
  }

  // 4. Issuer public address: set, well-formed, not zero.
  let issuerAddress;
  if (!env.ISSUER_ADDRESS) {
    add("ISSUER_ADDRESS is set", false, "ISSUER_ADDRESS is missing. Add the Issuer wallet's PUBLIC 0x address to contracts/.env.");
  } else if (!lib.isValidAddress(env.ISSUER_ADDRESS) || sameAddress(env.ISSUER_ADDRESS, ZERO_ADDRESS)) {
    add("ISSUER_ADDRESS is set", false, "ISSUER_ADDRESS is not a valid non-zero address.");
  } else {
    issuerAddress = env.ISSUER_ADDRESS;
    add("ISSUER_ADDRESS is set", true, `issuer address: ${issuerAddress}`);
  }

  // 5. The two roles must be different wallets (SR-05).
  if (adminAddress && issuerAddress) {
    add(
      "Admin and Issuer are different wallets (SR-05)",
      !sameAddress(adminAddress, issuerAddress),
      sameAddress(adminAddress, issuerAddress)
        ? "Admin and Issuer are the SAME address. Use two separate wallets."
        : "OK"
    );
  }

  // 6. No deployment record yet.
  add(
    "No deployment record exists yet",
    !fs.existsSync(recordPath),
    fs.existsSync(recordPath) ? "A record already exists. Move it aside manually before a new deployment." : "OK"
  );

  // 7. Chain ID.
  let chainId;
  try {
    chainId = Number((await ethers.provider.getNetwork()).chainId);
    add(`Connected chain ID is ${expectedChainId}`, chainId === Number(expectedChainId), `connected chain ID ${chainId}`);
  } catch (err) {
    add(`Connected chain ID is ${expectedChainId}`, false, redact(`could not read chain ID: ${err.message}`));
  }

  // 8. Live reads: balances, fees, and deployment gas. Any failure is a FAIL, not a crash.
  if (adminAddress && issuerAddress && deployData) {
    try {
      const [adminBalance, issuerBalance, fee, deployGas] = await Promise.all([
        oracle.getBalance(adminAddress),
        oracle.getBalance(issuerAddress),
        oracle.getFeeData(),
        oracle.estimateDeployGas({ from: adminAddress, data: deployData }),
      ]);

      const feePerGas = fee && (fee.maxFeePerGas ?? fee.gasPrice);
      const deployCost = requiredDeploymentWei({
        gasEstimate: deployGas,
        maxFeePerGas: fee ? fee.maxFeePerGas : null,
        gasPrice: fee ? fee.gasPrice : null,
      });
      const adminNeeded = deployCost.requiredWei + APPROVAL_GAS_RESERVE * feePerGas;
      const adminCheck = evaluateBalance(adminBalance, adminNeeded);
      add(
        "Admin balance covers deployment and one issuer approval",
        adminCheck.sufficient,
        `balance ${ethers.formatEther(adminBalance)} ETH, needed about ${ethers.formatEther(adminNeeded)} ETH` +
          (adminCheck.sufficient ? "" : `, short by ${ethers.formatEther(adminCheck.shortfallWei)} ETH`)
      );

      const issuerNeeded = ISSUER_GAS_RESERVE * feePerGas;
      const issuerCheck = evaluateBalance(issuerBalance, issuerNeeded);
      add(
        "Issuer balance covers one issue and one revoke",
        issuerCheck.sufficient,
        `balance ${ethers.formatEther(issuerBalance)} ETH, needed about ${ethers.formatEther(issuerNeeded)} ETH` +
          (issuerCheck.sufficient ? "" : `, short by ${ethers.formatEther(issuerCheck.shortfallWei)} ETH`)
      );

      add(
        "Deployment gas estimate and fee data are readable",
        true,
        `deployment estimate ${deployGas.toString()} gas, fee cap ${fee && fee.maxFeePerGas ? fee.maxFeePerGas.toString() : "n/a"} wei`
      );
    } catch (err) {
      add("Live reads (balances, fees, gas estimate)", false, redact(`could not complete: ${err.message}`));
    }
  }

  // 9. Information only: Etherscan key is not needed for deployment or Sourcify.
  add(
    "INFO: Etherscan key",
    true,
    env.ETHERSCAN_API_KEY ? "set (only used if verification uses Etherscan)" : "not set (fine: Sourcify verification needs no key)"
  );

  const passed = checks.filter((c) => !c.name.startsWith("INFO")).every((c) => c.pass);
  return { checks, passed, adminAddress, issuerAddress };
}

module.exports = { runSepoliaPreflight, APPROVAL_GAS_RESERVE, ISSUER_GAS_RESERVE, withMargin };
