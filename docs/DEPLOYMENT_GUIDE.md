# Deployment Guide: Sepolia Testnet

**Status of this guide (Phase 4A):** the procedure is written and the scripts are prepared. **Nothing in this guide has been run.** No Sepolia deployment, transaction, faucet request, wallet creation, or Etherscan submission has happened. Each step marked **[Phase 4B]** needs explicit approval first.

Deployment is for the **Sepolia testnet only** (chain ID 11155111). Sepolia uses test ETH that has no monetary value.

---

## 1. Non-negotiable rules

1. **Never use real ETH.** Use Sepolia test ETH only. If a wallet holds real funds, do not use it here.
2. **Two separate test wallets:**
   - **Admin (deployer) wallet.** It deploys the contract, and its address becomes the immutable `admin`. It approves and removes issuers.
   - **Issuer wallet.** It registers certificate hashes after the admin approves it.
   - Keep them separate. The admin should not also be an issuer. If it is, one key controls both roles (SECURITY.md SR-05, D11).
3. **Never share a private key or seed phrase.** Do not paste either into chat, an issue, a commit, a screenshot, or a shared document. The team, and Claude, will never ask for them.
4. **Never display a private key.** The scripts show only addresses and balances. Error output names the variable, not its value.
5. **No fake addresses.** Every address in the record file comes from a real transaction receipt, not from this guide.

---

## 2. Create the test wallets [Phase 4B, user action]

Use any wallet you already trust for test networks, or create a new one in a wallet app.

1. Create **two** wallets. Write the seed phrase on paper, offline. Do not store it in a file in this repository.
2. Copy only the **public addresses** (they start with `0x`). Keep the private keys in the wallet app.
3. Label them clearly: "CertRegistry Sepolia ADMIN" and "CertRegistry Sepolia ISSUER".
4. Export the **admin** private key only when you fill `contracts/.env` (section 4). Do not export the issuer key unless the team needs it for Phase 4B tests.

## 3. Get Sepolia test ETH [Phase 4B, user action]

1. Use a Sepolia faucet. Open it from an official source (your wallet app's documentation or a known developer page), not from a search result link. Faucets change and some are unreliable.
2. Send test ETH to the **admin** address. A small amount is enough for a few transactions. The issuer wallet needs a little for its own transactions.
3. Check the balance before you deploy. `deploy.js` shows the deployer balance in its preview and stops if it is 0. You can also check the address on a Sepolia block explorer.

## 4. Local configuration

1. Copy the template on your own machine:

   ```bash
   cd contracts
   cp .env.example .env
   ```

2. Edit `contracts/.env` and fill in:
   - `SEPOLIA_RPC_URL`: a public https Sepolia endpoint from an RPC provider you have an account with. It usually contains your API key, so treat the whole URL as a secret.
   - `DEPLOYER_PRIVATE_KEY`: the admin test wallet's private key (`0x` plus 64 hex characters).
   - `ETHERSCAN_API_KEY`: needed only for verification (section 8).
3. Confirm Git ignores it:

   ```bash
   git check-ignore -v contracts/.env   # must print a matching rule
   git status --short                    # must NOT list contracts/.env
   ```

The scripts reject a missing or malformed value, a plain `http` URL, a `localhost` URL, and a URL that looks like mainnet. They never print the values.

## 5. Dry run without a transaction

These commands send nothing. They stop before any transaction.

```bash
cd contracts
npm test                                                     # all tests, local network only
npx hardhat run scripts/deploy.js --network hardhat          # must refuse: not sepolia
npx hardhat run scripts/deploy.js --network sepolia          # without .env: stops with a message
```

### 5.1 Test layers: what has been tested, and where

| Layer | What it covers | Network | Status |
|---|---|---|---|
| Config and safety unit tests (`test/deployment.test.js`) | RPC URL, key and API key format, chain ID rules, redaction, record handling | None (pure functions) | Done, passing |
| Local deployment integration (`test/deployment-workflow.test.js`) | The full deploy workflow with the real `CertificateRegistry`: config check, chain check, deployment, admin read-back, bytecode, metadata fields, no overwrite, abort paths, admin-mismatch path | **Hardhat in-process network only** (chain 31337), Hardhat's own accounts, no real key | Done, passing |
| Local verification tests (`test/verification-workflow.test.js`) | Read-only checks: chain ID, bytecode, admin, metadata, wrong address, issuer status, no state change | **Hardhat in-process network only** | Done, passing |
| **Real Sepolia test** | Deployment, RPC behaviour, gas, block explorer, verification on Etherscan | **Sepolia testnet** | **NOT DONE. Requires Phase 4B approval.** |

The local tests use the production workflow code (`scripts/lib/deployment.js`, `scripts/lib/verification.js`). The only difference from production is the injected target (local chain 31337 instead of Sepolia 11155111) and the injected signer (a Hardhat account instead of a key from `.env`). The production entry points (`scripts/deploy.js`, `scripts/verify-deployment.js`) still hardcode Sepolia and chain 11155111. A test checks that they do.

Passing local tests do **not** prove that a Sepolia deployment works. They do not test a live RPC provider, real gas prices, the block explorer, or Etherscan.

## 6. Deploy [Phase 4B, requires approval]

```bash
cd contracts
npm run deploy:sepolia
```

The script does this in order:

1. Refuses any network other than `sepolia`.
2. Checks `SEPOLIA_RPC_URL` and `DEPLOYER_PRIVATE_KEY`.
3. Refuses if `contracts/deployments/sepolia.json` already exists.
4. Checks that the connected chain ID is 11155111.
5. Prints the network, chain ID, deployer address, deployer balance, predicted contract address, and compiler version.
6. Asks you to type `DEPLOY`. Anything else aborts. Non-interactive runs abort.
7. Deploys `CertificateRegistry`. The deployer becomes `admin`.
8. Reads `admin()` back. If it is not the deployer, it writes no record.
9. Writes `contracts/deployments/sepolia.json` with: network, chain ID, contract address, admin, transaction hash, block number, compiler version, and timestamp. The file holds public data only. It is never overwritten.

**Check the preview carefully** before you type `DEPLOY`. The deployer address must be your admin test wallet. The chain ID must be 11155111. A deployment is permanent. A wrong admin cannot be changed later (D5).

No issuer is approved by the deploy script. Approve issuers separately (section 7).

## 7. Approve issuers and run the test lifecycle [Phase 4B, requires approval]

Approvals and revocations are real transactions. Do them one at a time, from the admin wallet, after the deployment record is reviewed.

1. Approve the issuer address with `addIssuer(address)` from the admin wallet.
2. From the issuer wallet, register a test hash with `issue(bytes32)`.
3. Check the result with `verify(bytes32)`. Expected status: `Valid`.
4. Revoke with `revoke(bytes32)` from the same issuer wallet. Expected status: `Revoked`.

Run the read-only check at any time:

```bash
cd contracts
npm run verify:deployment
```

It checks, without sending a transaction: the chain ID, the bytecode at the recorded address, that `admin()` equals the recorded admin, and whether the admin is an issuer (informational).

## 8. Etherscan verification [Phase 4B, requires approval, NOT submitted in Phase 4A]

Verification publishes the source code so anyone can read the contract on Sepolia Etherscan. It uses the same compiler (0.8.24) and optimizer settings (runs 200, cancun EVM).

```bash
cd contracts
npx hardhat verify --network sepolia <CONTRACT_ADDRESS>
```

`CertificateRegistry` has no constructor arguments, so none are passed. The address comes from `contracts/deployments/sepolia.json`. `ETHERSCAN_API_KEY` must be set in `.env`. The command is documented here only. It has not been run.

## 9. Record the result

After a successful deployment, review `contracts/deployments/sepolia.json` and check the address and transaction hash on a Sepolia block explorer. Commit the record only after the team confirms it. It holds public data, but it is still a deliberate step. The `.env` file is never committed.

## 10. Troubleshooting

| Symptom | Likely cause | What to do |
|---|---|---|
| `SEPOLIA_RPC_URL is missing` | `.env` not created or empty | Fill `contracts/.env` (section 4) |
| `DEPLOYER_PRIVATE_KEY is malformed` | Missing `0x`, wrong length, or copy error | Re-copy the key from the wallet app. The value is not printed. |
| `Wrong network: chain ID ... is not Sepolia` | RPC points to another chain | Use a Sepolia endpoint. Do not change the check. |
| `Deployer balance is 0` | Faucet not yet used | Fund the admin address (section 3) |
| `A Sepolia deployment record already exists` | A deployment was already recorded | Read the record. To deploy again, move the file aside manually. Do not delete it silently. |
| `admin() read-back is ...` | Unexpected deployer | Stop. Investigate. No record was written. |

Error messages are redacted. If you share an error with the team, check it first.

---

## Summary of what is done and what is not

| Item | State |
|---|---|
| Deploy, verify, and config scripts written | Done (Phase 4A) |
| Config and safety unit tests (39) | Done, passing |
| Local deployment integration tests (local Hardhat network only) | Done, passing (gap closure) |
| Local verification tests (local Hardhat network only) | Done, passing (gap closure) |
| Total automated tests | 119 passing (46 contract, 73 deployment and verification) |
| Wallets, faucet, `.env` | **Pending, user action (Phase 4B)** |
| Sepolia deployment | **Not done. Needs approval.** |
| Issuer approval, test issue and revoke on Sepolia | **Not done. Needs approval.** |
| Etherscan verification | **Documented, not submitted.** Needs approval. |
