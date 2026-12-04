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
const estimate = require("./estimate");
const gasprobe = require("./gasprobe");
const pendingLib = require("./pending");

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
 * @param {boolean} [opts.allowTestReferences=false]  local tests only: allow the Osaka test reference
 * @returns {Promise<{checks: Array<{name: string, pass: boolean, detail: string}>, passed: boolean,
 *                    adminAddress?: string, issuerAddress?: string}>}
 */
async function runSepoliaPreflight(opts) {
  const { env, ethers, networkName, expectedNetworkName, expectedChainId, recordPath, deployData } = opts;
  const allowTestReferences = opts.allowTestReferences === true;
  const pendingPath = opts.pendingPath || pendingLib.pendingPathForRecord(recordPath);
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

  // 6b. No pending marker: a previous attempt may have broadcast a transaction.
  add(
    "No pending deployment marker exists",
    !pendingLib.pendingExists(pendingPath),
    pendingLib.pendingExists(pendingPath)
      ? "A pending marker exists. Run npm run recover:sepolia before any deployment."
      : "OK"
  );

  // 6c. The bytecode must be the one whose gas was measured locally.
  if (deployData) {
    const ref = estimate.checkBytecodeReference(deployData);
    add("Creation bytecode matches the measured reference", ref.ok, ref.detail);
  }

  // 7. Chain ID.
  let chainId;
  try {
    chainId = Number((await ethers.provider.getNetwork()).chainId);
    add(`Connected chain ID is ${expectedChainId}`, chainId === Number(expectedChainId), `connected chain ID ${chainId}`);
  } catch (err) {
    add(`Connected chain ID is ${expectedChainId}`, false, redact(`could not read chain ID: ${err.message}`));
  }

  // 8. Live reads: balances, fees, and deployment gas. Any failure is a FAIL, not a crash.
  // The live reads and the gas reference use the CONNECTED chain ID. If it is not the expected chain
  // (or was not read), no live measurement is made at all.
  const chainMatches = chainId === Number(expectedChainId);
  if (!chainMatches && adminAddress && issuerAddress && deployData) {
    add(
      "Live measurement skipped: the connected chain is not the expected chain",
      false,
      chainId === undefined
        ? "the connected chain ID could not be read, so no gas reference was selected"
        : `connected chain ID ${chainId} does not match expected ${expectedChainId}`
    );
  }
  if (chainMatches && adminAddress && issuerAddress && deployData) {
    try {
      // Target state first, so a non-empty predicted address is reported as such, not as an estimate error.
      const adminNonce = await oracle.getNonce(adminAddress);
      const target = ethers.getCreateAddress({ from: adminAddress, nonce: adminNonce });
      const [targetBalance, targetNonce, targetCode] = await Promise.all([
        oracle.getBalance(target),
        oracle.getNonce(target),
        oracle.getCode(target),
      ]);
      const targetCodeBytes = (String(targetCode).length - 2) / 2;
      const targetEmpty = targetBalance === 0n && Number(targetNonce) === 0 && targetCodeBytes === 0;
      add(
        "Predicted CREATE address is empty (no balance, nonce or code)",
        targetEmpty,
        targetEmpty
          ? `${target} is empty`
          : `${target} is not empty (balance ${targetBalance} wei, nonce ${targetNonce}, code ${targetCodeBytes} bytes). ` +
              "A new preview is needed before any deployment."
      );

      const [adminBalance, issuerBalance, fee, deployGas] = await Promise.all([
        oracle.getBalance(adminAddress),
        oracle.getBalance(issuerAddress),
        oracle.getFeeData(),
        oracle.estimateDeployGas({ from: adminAddress, data: deployData }),
      ]);

      // Reference for the CONNECTED chain (equal to the expected chain here). An unknown chain, or a
      // test-only reference without opt-in, refuses here.
      const reference = estimate.referenceForChain(chainId, { allowTestReferences });

      // Exact minimum: the eth_call search with the admin as sender, zero value, no constructor args.
      // It must equal the pinned reference exactly. A transport problem is inconclusive and fails.
      const measurement = await gasprobe.measureExactMinimum(oracle.rpc, {
        from: adminAddress,
        data: deployData,
        value: "0x0",
        ceiling: reference.searchCeiling,
      });
      const exactCheck = estimate.checkExactMinimum(measurement, reference);
      add("Exact gas minimum equals the pinned reference", exactCheck.ok, exactCheck.detail);

      // Provider estimate: checked on its own, against the exact minimum, with its own band.
      const providerCheck = estimate.checkProviderEstimate({ liveEstimate: deployGas, minimum: measurement.minGas });
      add("Provider estimate is within the band above the exact minimum", providerCheck.ok, providerCheck.detail);


      // Fees: EIP-1559 only, under the policy ceiling. The same rules apply at send time.
      let approved = null;
      try {
        approved = estimate.planFees(fee);
        add(
          "Node reports EIP-1559 fees (base and priority)",
          true,
          `approved fee cap ${approved.maxFeePerGas} wei, priority ${approved.maxPriorityFeePerGas} wei`
        );
        const ceil = estimate.checkFeeCeiling(approved.maxFeePerGas);
        add("Fee cap is within the policy ceiling", ceil.ok, ceil.detail);
      } catch (err) {
        add("Node reports EIP-1559 fees (base and priority)", false, redact(err.message));
      }

      if (approved) {
        const feePerGas = approved.maxFeePerGas;
        const deployCost = requiredDeploymentWei({ gasEstimate: deployGas, maxFeePerGas: feePerGas, gasPrice: null });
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
      } else {
        add("Balances checked against approved fees", false, "skipped: no usable EIP-1559 fee data");
      }

      add(
        "Gas estimate and fee data were read",
        true,
        `provider estimate ${deployGas.toString()} gas, fee cap ${fee && fee.maxFeePerGas ? fee.maxFeePerGas.toString() : "n/a"} wei`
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
