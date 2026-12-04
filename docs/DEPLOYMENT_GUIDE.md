# Deployment Guide: Sepolia Testnet

**Status of this guide (Phase 4B-1, wallet and configuration preparation):** written and checked against the repository. **No Sepolia deployment, transaction, faucet request, wallet creation, funding, or Etherscan submission has happened.** Each step marked **[user action]** is yours to do. Each step marked **[Phase 4B-2]** or **[Phase 4B-3]** needs explicit approval first (section 11).

Deployment is for the **Sepolia testnet only** (chain ID 11155111). Sepolia test ETH has no monetary value.

---

## 1. Non-negotiable rules

1. **Never use real ETH.** Use Sepolia test ETH only. If a wallet holds real funds, do not use it for this project.
2. **Two separate test wallets:**
   - **Wallet A, Admin (deployer).** Deploys the contract. Its address becomes the immutable `admin`. It alone approves and removes issuers. It is not used for ordinary issuing.
   - **Wallet B, Issuer.** Used by an institution to register certificate hashes. It can revoke only certificates it originally issued. The admin must approve it first.
   - Keep them separate. If the admin is also an issuer, one key controls both roles (SECURITY.md SR-05, D11).
3. **Never share a private key or seed phrase.** Do not paste either into chat, an online form, an issue, a commit, a screenshot, or a shared document. Claude and the team will never ask for them.
4. **Never display a private key.** The scripts show only addresses and balances. Error output names the variable, not its value.
5. **No fake addresses.** Every address in the deployment record comes from a real transaction receipt.

---

## 2. Why the wallets are separate

| | Wallet A (Admin) | Wallet B (Issuer) |
|---|---|---|
| Purpose | Deploy the contract, approve and remove issuers | Register certificate hashes, revoke own certificates |
| Holds the power to | Authorise who may issue | Issue and revoke certificates it created |
| If its key leaks | An attacker can approve their own issuer. Admin cannot be changed later (D5). | An attacker can issue certificates in that institution's name, and revoke that institution's certificates. Revocation is one-way (D4), so the damage cannot be undone on-chain. Removing the issuer stops new issuance only (SECURITY.md SR-03). |
| Daily use | Rarely, only to approve or remove issuers | Often, for each certificate |

Frequent use raises the chance of a mistake or a phishing signature. Keeping admin use rare and separate limits the damage if an issuer key is lost. This is why the deployment script does **not** approve any issuer, and why the admin is not an issuer by default (D11).

---

## 3. Wallet setup [user action, before Phase 4B-2]

### 3.1 Choose a reputable wallet app

Use a well-known browser or mobile wallet with a good track record, for example MetaMask. Install it **only** from the wallet's official website or its official browser-store listing. Check the web address yourself. Do not follow a link from an email, a chat message, or an ad.

### 3.2 Create two wallets

Create two separate accounts (or two separate wallets, depending on the app):

1. **Wallet A, Admin.** Name it "CertRegistry Sepolia ADMIN".
2. **Wallet B, Issuer.** Name it "CertRegistry Sepolia ISSUER".

For each wallet, the app creates a seed phrase (12 or 24 words). Write it on paper, offline, and store the paper somewhere safe. Never store the seed phrase in a file, a photo, a note app, or this repository.

### 3.3 Add the Sepolia test network

Most wallet apps hide test networks by default. In MetaMask, open the network menu, turn on the option that shows test networks, and select **Sepolia**. Then check the network details:

- Network name: Sepolia
- Chain ID: **11155111**
- Currency symbol: ETH (test ETH, no real value)

If your wallet asks you to add a network manually, use only the chain ID 11155111 and an official RPC endpoint from your RPC provider. Do not add a network with an unknown RPC URL.

### 3.4 Record the public addresses

1. Copy only the **public addresses** (they start with `0x` and are 42 characters long).
2. Save them in a local note on your own machine, labelled "Admin" and "Issuer". Do not put them in this repository unless the team agrees.
3. Check each address by comparing the first and last few characters in the wallet app with the copy you saved.

You do not need the private keys for the addresses. The admin private key is needed only for the local `.env` file (section 5).

---

## 4. Sepolia test ETH [user action, before Phase 4B-2]

Test ETH comes from a **faucet**: a free service that sends a small amount to your address. It is not bought, and it has no value. Do not buy Sepolia ETH, and do not use real ETH for this project.

### 4.1 Faucet status (checked 3 December 2026)

The table below records what was checked on 3 December 2026. Faucets change often. Re-check each one on its own page before you rely on it.

| Faucet | Official URL | Drip (as stated on the page) | Cooldown | Requirements on the page | Checked |
|---|---|---|---|---|---|
| pk910 PoW Sepolia faucet (**first choice for a new wallet**) | https://sepolia-faucet.pk910.de | Not stated on the page. You mine (proof of work) in the browser, then claim. | Not stated on the page | Enter your ETH address and start mining. No account or login mentioned. No mainnet balance mentioned. | Page fetched, 3 Dec 2026 |
| Alchemy | https://www.alchemy.com/faucets/ethereum-sepolia | 0.1 ETH | One request per address every 24 hours | No Alchemy account required. Wallet must hold at least 0.001 ETH on Ethereum mainnet and have some mainnet activity. Existing test balance must be low. | Page rendered, 3 Dec 2026 |
| QuickNode | https://faucet.quicknode.com/ethereum/sepolia | Shown after you enter an address | One per network every 12 hours | Wallet address or wallet connection with verification. A small mainnet balance is required. An X post is optional and doubles the drip. No account for the base drip. | Page rendered, 3 Dec 2026 |
| Chainlink | https://faucets.chain.link/sepolia | 0.5 ETH (plus 25 LINK) | Not stated | Wallet connection required (MetaMask, WalletConnect, or Coinbase Wallet). Social login and mainnet balance not mentioned. | Partly rendered, 3 Dec 2026 |
| Google Cloud Web3 | https://cloud.google.com/application/web3/faucet/ethereum/sepolia | Not confirmed | Not confirmed | Sign-in link present; requirements not confirmed | **Not confirmed. Page did not render in the check.** |
| Other faucets listed by ethereum.org | https://ethereum.org/developers/docs/networks/ (lists 10) | Not checked | Not checked | Not checked | **Not checked individually.** |

What this table does not show:

- It does not show that a faucet will pay out when you request it. A page that loads is not proof that the faucet has funds.
- Some faucets require social login or a social post. The table records what each page states, not what it will ask you on the day.
- An eco.com article (dated 14 October 2026) listed a Coinbase CDP faucet. I did not verify that page, so it is not in the table. The pk910 PoW faucet is now in the table because its official page was fetched on 3 December 2026.
- QuickNode's pages differ by network. Its pages for some other chains say no mainnet balance is needed for the base drip. Its **Ethereum Sepolia** page says a small mainnet balance **is** required. Use the Ethereum Sepolia page as the rule for this project.

**Always check the official page yourself before you request funds.** Do not trust a faucet link from a message, an ad, or a search result that is not the official site.

### 4.2 Sepolia status: read before Phase 4B-2

- In March 2025 the Ethereum Foundation published a testnet table. It gave Sepolia an "expected end of life" of **30 September 2026** (blog.ethereum.org, 18 March 2025).
- The current ethereum.org networks page (checked 3 December 2026) names Sepolia as "the recommended default testnet for application development" and gives **no end-of-life date** for it.
- The Foundation's blog also reports that the Glamsterdam upgrade activated on Sepolia on **6 October 2026** (blog.ethereum.org, 16 October 2026).

So the network is active based on these sources, but the date printed in 2025 has passed. Before Phase 4B-2 I will re-check the network's status and the faucets again. If Sepolia has been retired, the deployment plan must be revised and approved again. Phase 4B-2 must not start on a retired network.

### 4.3 How much to request

- Admin wallet: a small amount, enough for a few transactions (the deployment and a few approvals). The deploy script shows the balance and stops if it is zero.
- Issuer wallet: a small amount, only if the issuer will send transactions in Phase 4B-3.

### 4.4 Funding order with no account and no mainnet balance

Use these steps in order. Stop at the first one that pays out.

1. **pk910 PoW Sepolia faucet** (https://sepolia-faucet.pk910.de). Open the official page yourself, paste the **Admin** wallet's public address, and mine until you have enough. Its page states no account and no mainnet balance. Confirm this on the page when you use it, because the page does not state an amount.
2. **QuickNode Sepolia faucet** (https://faucet.quicknode.com/ethereum/sepolia). Fallback only. Its Ethereum Sepolia page says a small mainnet balance is required on the claiming wallet. A brand-new wallet will not pass this check. Use it only if you already hold a small amount of ETH on Ethereum mainnet, which is your decision and not part of this project.
3. Any other faucet. Check its official page first, and do not use an unofficial site.

Do not buy Sepolia ETH. Do not send real (mainnet) ETH to the test wallet just to pass a faucet check. Keep the admin test wallet free of real funds.

---

## 5. Local environment file [user action]

### 5.1 What you must obtain

| Variable | What it is | Where it comes from | Secret? |
|---|---|---|---|
| `SEPOLIA_RPC_URL` | An https Sepolia endpoint | **No-account option:** the public PublicNode endpoint `https://ethereum-sepolia-rpc.publicnode.com` (no key in the URL). Check it with `npm run rpc:check`. **Provider option:** a dashboard URL from a provider you sign up with, if the public endpoint fails the check. | **Low.** A public endpoint has no key. **Yes** for a provider URL, which usually contains your API key. |
| `DEPLOYER_PRIVATE_KEY` | The **admin** test wallet's private key (`0x` plus 64 hex characters) | Your wallet app: account details, then export the private key. Do this only on your own machine. | **Yes. Highest sensitivity.** |
| `ISSUER_ADDRESS` | Issuer wallet's **public** address (`0x` + 40 hex) | Copy it from MetaMask (the account address, not a key). It is not secret. It must differ from the admin address. | No |
| `ETHERSCAN_API_KEY` | Etherscan API key | **Optional.** Leave it empty for the no-account path: verification then uses Sourcify (section 10.1). Set it only if you choose Etherscan verification and have an account. Deployment never needs it. | **Yes, if set.** |

The variable names above match the code. They were checked against `contracts/scripts/lib/config.js`, `contracts/hardhat.config.js`, and the deployment scripts. There are no other variables for Sepolia.

### 5.2 Where to put them

1. On your own machine, in the repository folder:

   ```bash
   cd contracts
   cp .env.example .env
   ```

2. Open `contracts/.env` in a plain text editor and paste the three values after the `=` signs. Do not add spaces, quotes, or comments on the same line.
3. Save the file. Do not copy it anywhere else, and do not attach it to any message.

`contracts/.env.example` contains empty values only. It is safe to commit. `contracts/.env` is ignored by Git (section 5.4).

### 5.3 How to check that the configuration is loaded, without showing values

Run this from the `contracts` folder. It loads `.env` if it exists, checks the variables, and prints only the names of problems. It sends no transaction and does not contact any network.

```bash
node -e 'const fs=require("fs");if(fs.existsSync(".env"))process.loadEnvFile(".env");const c=require("./scripts/lib/config");try{c.loadDeployConfig(process.env,{needPrivateKey:true});console.log("config OK (values not shown)")}catch(e){console.log(e.message)}'
```

Expected results:

- Before you create `.env`: two lines, one saying `SEPOLIA_RPC_URL is missing` and one saying `DEPLOYER_PRIVATE_KEY is missing`.
- After you fill it in correctly: `config OK (values not shown)`.
- A malformed value gives a message naming the variable, never its value.

If you see a value printed in any output, stop, clear the terminal, and do not share the output.

### 5.4 Confirm Git ignores the file

```bash
git check-ignore -v contracts/.env   # must print a rule that matches contracts/.env
git status --short                    # must NOT list contracts/.env
```

### 5.5 Avoid exposing secrets in terminal output

- Do not run `cat contracts/.env`, `echo $DEPLOYER_PRIVATE_KEY`, or `printenv`. They print the secret into the terminal, its history, and any screen recording.
- Do not paste terminal output into chat or a ticket without checking it first. Error messages from the scripts are redacted, but other tools may not be.
- Do not commit the `.env` file. Check `git status` before each commit.

---

## 6. Local checks that send nothing

These commands do not send a transaction. Run them from `contracts`.

```bash
npm test                                                     # all tests, local network only
npx hardhat run scripts/deploy.js --network hardhat          # must refuse: not sepolia
npx hardhat run scripts/deploy.js --network sepolia          # without .env: stops with a message
```

**One read-only Sepolia preflight, after `.env` is configured:**

```bash
npm run preflight:sepolia
```

It checks, without sending anything: the RPC shape and chain ID 11155111, the admin key (its address is derived locally), that `ISSUER_ADDRESS` is set and differs from the admin, that no deployment record exists, that no pending marker exists, that the creation bytecode matches the measured reference, that the live gas estimate agrees with the reference within ±10%, that the node reports EIP-1559 fees under the policy ceiling, and the admin and issuer balances against that live data. The approval and issue reserves are measured gas plus the same 20% margin. The preflight and the deploy script use the same policy module (`scripts/lib/estimate.js`). It prints only public addresses. It writes no file and sends no transaction. Any FAIL line tells you what to fix. Exit code is 1 on any failure.

### 6.1 Test layers: what has been tested, and where

| Layer | What it covers | Network | Status |
|---|---|---|---|
| Config and safety unit tests (`test/deployment.test.js`) | RPC URL, key and API key format, chain ID rules, redaction, record handling | None (pure functions) | Done, passing |
| Local deployment integration (`test/deployment-workflow.test.js`) | The full deploy workflow with the real `CertificateRegistry`: config check, chain check, deployment, admin read-back, bytecode, metadata fields, no overwrite, abort paths, admin-mismatch path | **Hardhat in-process network only** (chain 31337), Hardhat's own accounts, no real key | Done, passing |
| Local verification tests (`test/verification-workflow.test.js`) | Read-only checks: chain ID, bytecode, admin, metadata, wrong address, issuer status, no state change | **Hardhat in-process network only** | Done, passing |
| **Real Sepolia test** | Deployment, RPC behaviour, gas, block explorer, verification on Etherscan | **Sepolia testnet** | **NOT DONE. Requires Phase 4B-2 approval.** |

The local tests use the production workflow code (`scripts/lib/deployment.js`, `scripts/lib/verification.js`). The differences from production are the injected target (local chain 31337 instead of Sepolia 11155111) and the injected signer (a Hardhat account instead of a key from `.env`). The production entry points (`scripts/deploy.js`, `scripts/verify-deployment.js`) still hardcode Sepolia and chain 11155111. A test checks that they do.

Passing local tests do **not** prove that a Sepolia deployment works.

---

## 7. Pre-deployment readiness checklist

Tick an item only when you have verified it. The status column shows what was verified in the repository on 3 December 2026. Items marked "user" are yours to complete.

| # | Item | Owner | Status | Evidence or how to verify |
|---|---|---|---|---|
| 1 | Admin wallet created | User | [ ] | Wallet app shows Wallet A |
| 2 | Issuer wallet created | User | [ ] | Wallet app shows Wallet B |
| 3 | Admin and Issuer addresses recorded locally | User | [ ] | Your local note, checked character by character |
| 4 | Wallet separation confirmed (admin address is not the issuer address) | User | [ ] | The two addresses differ. Compare them. |
| 5 | Sepolia network selected in the wallet app | User | [ ] | Wallet shows Sepolia, chain ID 11155111 |
| 6 | Admin wallet funded with Sepolia test ETH | User | [ ] | Balance shown in wallet, and the deploy preview (Phase 4B-2) |
| 7 | Issuer wallet funded if needed for Phase 4B-3 | User | [ ] | Balance shown in wallet |
| 8 | RPC provider configured | User | [ ] | `SEPOLIA_RPC_URL` set in `.env` (section 5.3 shows `config OK`) |
| 9 | Environment variables configured locally | User | [ ] | Section 5.3 shows `config OK (values not shown)`. **Verified now: `contracts/.env` does not exist yet.** |
| 10 | `.env` confirmed ignored by Git | Verified | [x] | `git check-ignore -v contracts/.env` returns `contracts/.gitignore:10` (`.env`). Re-run after you create `.env`. |
| 11 | No secret committed | Verified | [x] | Scan of tracked and staged files found no private key, API key, or RPC URL with a secret. Re-run before every commit. |
| 12 | Deployment script reviewed | Verified | [x] | Reviewed in Phase 4A gap closure (SECURITY.md section 7.4). You should read `scripts/deploy.js` once yourself before 4B-2. |
| 13 | Deployment record path checked | Verified | [x] | Path resolves to `contracts/deployments/sepolia.json`. The folder does not exist yet, so no record exists. |
| 14 | Deployment authorization still pending | Verified | [x] | No approval for Phase 4B-2 has been given. |

Items 1 to 9 are yours. Do not tick them on someone else's behalf.

---

## 8. Deploy [Phase 4B-2, requires explicit approval]

```bash
cd contracts
npm run deploy:sepolia
```

The script does this in order:

1. Refuses any network other than `sepolia`.
2. Checks `SEPOLIA_RPC_URL` and `DEPLOYER_PRIVATE_KEY`.
3. Refuses if `contracts/deployments/sepolia.json` already exists.
4. Checks that the connected chain ID is 11155111.
5. Estimates the deployment gas, reads the current fee cap, and checks that the deployer balance covers the worst-case cost (section 8.1). Any failed read, or a short balance, stops the run here, before the prompt.
5a. Prints the network, chain ID, deployer address, deployer balance, predicted contract address, estimated gas, gas limit, fee cap, required ETH, and compiler version.
6. Asks you to type `DEPLOY`. Anything else aborts. Non-interactive runs abort.
7. Deploys `CertificateRegistry`. The deployer becomes `admin`.
8. Reads `admin()` back. If it is not the deployer, it writes no record.
9. Writes `contracts/deployments/sepolia.json` with the network, chain ID, contract address, admin, transaction hash, block number, compiler version, and timestamp. The file holds public data only. It is never overwritten.

**Check the preview carefully** before you type `DEPLOY`. The deployer address must be your admin wallet. The chain ID must be 11155111. A deployment is permanent, and a wrong admin cannot be changed later (D5).

No issuer is approved by the deploy script.

### 8.1 Gas estimation, safety margin, and required ETH

Before the prompt, the script works out the most the deployment can cost, using live values from the RPC provider:

1. **Gas estimate.** The provider's `eth_estimateGas` for the exact deployment transaction, sent from the deployer address. This is a read-only call and sends nothing.
1a. **Exact minimum and provider estimate (two separate checks).** (i) The exact minimum is the lowest gas at which the creation succeeds on the chain, found by `eth_call` binary search with the admin as sender and zero value. It must equal the pinned reference for this chain exactly: **2,945,928** for Sepolia (Glamsterdam state-gas rules), with its evidence recorded in `contracts/scripts/lib/estimate.js`. There is no tolerance here. The value was measured on **one** live endpoint (PublicNode). A second, independent live endpoint has **not** been checked. The Hardhat `amsterdam` run that reproduces the value is local evidence only, not live-chain evidence. (ii) The provider's `eth_estimateGas` must not be below the exact minimum, and must be at most 10% above it. The 2,970,476 observed on PublicNode is 0.83% above the minimum and passes; the old 435,562 Osaka value is refused on Sepolia. Rate limits, timeouts and other transport failures make the measurement inconclusive, which refuses. The code is identified by the SHA-256 of its code part, with the CBOR metadata trailer excluded. If the code changes, deployment refuses until the reference is re-measured. The local Osaka value (435,562) is for local tests only.
2. **Gas limit.** The estimate plus a **20% safety margin**, rounded up. The margin covers small changes between the estimate and the real transaction. The value is set in `contracts/scripts/lib/gas.js` (`GAS_MARGIN_PERCENT`).
3. **Fee cap and priority fee.** The EIP-1559 `maxFeePerGas` and `maxPriorityFeePerGas` from the provider's current fee data. A node that reports no EIP-1559 fields stops the run. The fee cap must be below the policy ceiling in `estimate.js` (50 gwei).
4. **Required ETH.** Gas limit multiplied by fee cap. This is a **worst case**. You pay the base fee plus a tip, and that total can never exceed the cap, so the real cost is usually lower.

**Signed-transaction check.** The transaction is built explicitly (no recipient, zero value, the approved bytecode, nonce, chain ID, gas limit and both fee fields), signed locally, and then the signed bytes are decoded and every field is compared with the approved preview again. The gas limit must also be within the search ceiling. Any mismatch refuses before anything is broadcast. The signed bytes and the private key are never printed.

**What is sent.** The transaction carries the previewed gas limit, fee cap, priority fee, and nonce, explicitly. The script re-reads the fee cap, the nonce, the balance, the target address, the exact minimum and the provider estimate immediately before sending. If the fee cap rose, the nonce changed, or the balance is short, it refuses and sends nothing. It never raises the fee silently. Run again to see a new preview.

**Pending marker.** After the signed-transaction check passes and before broadcasting, the script writes `contracts/deployments/sepolia.pending.json` (public data only, created with a never-overwrite flag). While it exists, no new deployment can start. It is removed only after the record has been written. If anything fails after broadcast, the marker stays. Run `npm run recover:sepolia` (see 8.4).

No fixed ETH amount is assumed. The required figure is recalculated on every run, because gas prices change.

The preview prints the estimated gas, gas limit, fee cap, and required ETH, so you can check them before you type `DEPLOY`.

**Insufficient balance.** If the balance is below the required ETH, the script stops before the prompt, prints the required amount, your balance, and the shortfall, and exits. It sends no transaction and writes no record. Fund the deployer address with more test ETH, then run the script again. A zero balance stops the same way.

### 8.2 RPC and preflight failure

Every read before the prompt (balance, nonce, gas estimate, fee data) is checked. If any read fails, the script stops and names the step, for example:

`Preflight stopped: could not estimate deployment gas. No transaction was sent.`

Typical causes:

- The RPC endpoint is unreachable, rate-limited, or returns an error.
- The provider returns no usable fee fields.
- The gas estimate fails. This can mean the deployment itself would revert.

The script never guesses a value and never continues with a default. Fix the cause (the RPC URL, the provider key, or the network), then run again. Error text is redacted: a URL appears as protocol and host only, and no key value is printed.

### 8.3 Deployment record policy

- The record is written to `contracts/deployments/sepolia.json`. The folder is ignored by Git (`contracts/.gitignore`, the `deployments/` rule). The rule stops an accidental `git add .` from staging a record.
- A record holds only public data: the network, chain ID, contract address, admin address, transaction hash, block number, compiler version, and timestamp. It holds no secret.
- The script never overwrites a record. It refuses to run if one exists. To start a new deployment on purpose, move the old record aside yourself first. The old contract is not changed by that.

### 8.4 Recovery after a failed record write or an interrupted run

If the transaction was broadcast but the record could not be written, or the run stopped after broadcast, the pending marker remains and the next deploy refuses. Do not redeploy. Run the read-only status first:

```bash
cd contracts
npm run recover:sepolia
```

The command reads the chain. It writes `contracts/deployments/sepolia.json` only when all of these are true: code exists at the predicted address; the on-chain admin is the recorded deployer; the creation receipt succeeded at that exact address; the record passes its shape check. It then removes the marker. If any check fails, it writes nothing and prints the state:

| State | Meaning | What you do |
|---|---|---|
| `recovered` | Verified on-chain; record written; marker removed | Nothing more to deploy |
| `not-deployed` | No contract, nonce unused: the transaction was not mined | Wait, or confirm it was dropped. Do not start a new deployment yet |
| `nonce-used-no-contract` | Nonce spent, no contract created | Review the deployer's transactions with a block explorer |
| `admin-mismatch`, `conflict`, `tx-failed`, `tx-not-found` | Chain and files disagree, or the transaction is not found | Investigate. Do not redeploy |

To inspect without writing anything, set `$env:RECOVER_REPORT_ONLY = "1"` before the command. To remove a marker for a send that the node rejected before broadcast, set `$env:RECOVER_DISCARD_UNMINED = "1"`. Use it only after you have confirmed the transaction is not in the mempool.

**To commit a deployment record intentionally**, do this only after deployment and on-chain verification have passed:

```bash
git add -f contracts/deployments/sepolia.json
git diff --cached --stat          # must list only the record
git commit -m "Record Sepolia deployment"
```

`git add -f` overrides the ignore rule for that one file. Git then tracks the file, and later changes to it appear in `git status` as normal. Check `git status` before each commit, and never stage a `.env` file.

### 8.4 Deployment does not need an Etherscan key

The deploy script never reads `ETHERSCAN_API_KEY`. Deployment works without it. Only verification (section 10) needs it.

---

## 9. Approve issuers and run the test lifecycle [Phase 4B-3, requires explicit approval]

Approvals and revocations are real transactions. Do them one at a time, after the deployment record is reviewed.

1. From the admin wallet, approve the issuer address with `addIssuer(address)`.
2. From the issuer wallet, register a test hash with `issue(bytes32)`.
3. Check the result with `verify(bytes32)`. Expected status: `Valid`.
4. From the same issuer wallet, revoke with `revoke(bytes32)`. Expected status: `Revoked`.

Run the read-only check at any time:

```bash
cd contracts
npm run verify:deployment
```

It checks, without sending a transaction: the chain ID, the bytecode at the recorded address, that `admin()` equals the recorded admin, and whether the admin is an issuer (informational).

---

## 10. Contract verification [Phase 4B-3, requires explicit approval, NOT submitted]

Verification publishes the source code so anyone can read the contract. It uses the same compiler (0.8.24) and optimizer settings (runs 200, cancun EVM). Verification never needs a private key, and the source it publishes contains no secrets.

```bash
cd contracts
npx hardhat verify --network sepolia <CONTRACT_ADDRESS>
```

`CertificateRegistry` has no constructor arguments, so none are passed. The address comes from `contracts/deployments/sepolia.json`. The command is documented here only. It has not been run.

Which service runs depends on `ETHERSCAN_API_KEY`. The choice is made in `contracts/scripts/lib/config.js` (`resolveVerificationServices`):

| `ETHERSCAN_API_KEY` in `.env` | Service used | Account needed |
|---|---|---|
| Empty or not set (recommended for the no-account path) | **Sourcify only** | None |
| Set to a valid key | Etherscan only | Etherscan account |

If the key is set but malformed, Etherscan stays selected and the command stops before any request is sent. The message names the variable and does not print its value: `Etherscan verification stopped. No verification request was sent. The deployment itself is unaffected.` The guard is a Hardhat hook in `contracts/hardhat.config.js`, and it applies only to verification.

### 10.1 Sourcify verification (no account, no key)

1. Leave `ETHERSCAN_API_KEY` empty in `contracts/.env`.
2. Run the command in section 10. With no key set, Etherscan is disabled in the config, so only the Sourcify step runs.
3. When it succeeds, check the contract on the Sourcify repository yourself, at the address and chain 11155111. This step has not been run live, so the exact output is unverified.

Limits to know before you use it:

- Sourcify is a separate public registry. Its page for this contract may not show up on Etherscan. Etherscan's source tab is a different record.
- Sourcify must support chain 11155111. The plugin reports an error if it does not. Confirm on the day.
- The verification step only applies when the contract is deployed on Sepolia and the address is in `contracts/deployments/sepolia.json`. It does not touch the deployer key.

---

## 11. Phase split and what remains

| Phase | Work | Status | Needs |
|---|---|---|---|
| 4A | Scripts, tests, local workflow, deployment security review | **Done** (commits `e1666c0`, `2ce6865`) | Nothing |
| 4B-1 | Wallet guide, faucet status, environment guide, readiness checklist, docs | **Done in this step** (documentation only; no transaction) | Your review |
| 4B-2 | Create wallets, fund admin, configure `.env`, re-check Sepolia status, run `deploy:sepolia` and `verify:deployment` on Sepolia, record the result | **Not started** | Your explicit approval, and the user actions in section 7 |
| 4B-3 | Approve one issuer, run the issue, verify, revoke test, submit Etherscan verification | **Not started** | Your explicit approval after 4B-2 |

The 4B-2 and 4B-3 split is a proposal. The request did not define these phases. Confirm or change it before approval.

---

## 12. Troubleshooting

| Symptom | Likely cause | What to do |
|---|---|---|
| `SEPOLIA_RPC_URL is missing` | `.env` not created or empty | Fill `contracts/.env` (section 5) |
| `DEPLOYER_PRIVATE_KEY is malformed` | Missing `0x`, wrong length, or a copy error | Copy the key again from the wallet app. The value is not printed. |
| `Wrong network: chain ID ... is not Sepolia` | The RPC points to another chain | Use a Sepolia endpoint. Do not change the check. |
| `Deployer balance is 0` | Faucet not yet used, or the faucet did not pay | Request from an official faucet (section 4), then re-check |
| `A Sepolia deployment record already exists` | A deployment was already recorded | Read the record. To deploy again, move the file aside manually. Do not delete it silently. |
| `admin() read-back is ...` | Unexpected deployer | Stop. Investigate. No record was written. |
| Faucet page loads but no funds arrive | The faucet is empty, or it needs a condition you did not meet | Try another official faucet. Do not use an unofficial site. |

Error messages are redacted. If you share an error with the team, check it first.

---

## Summary

| Item | State |
|---|---|
| Deploy, verify, and config scripts | Done (Phase 4A) |
| Automated tests | 119 passing (46 contract, 73 deployment-related, all local) |
| Wallet and faucet guide | Done (Phase 4B-1). Wallets themselves: **user action, not done.** |
| Environment template | Done. `contracts/.env` not created. |
| Sepolia deployment | **Not done. Needs Phase 4B-2 approval.** |
| Issuer approval, test issue and revoke on Sepolia | **Not done. Needs Phase 4B-3 approval.** |
| Etherscan verification | **Documented, not submitted.** |

## Frontend deployment (Vercel, not yet run)

Do not run any of these steps until the Sepolia deployment is approved.

1. Vercel project: import the Git repository, set **Root Directory** to `frontend`, framework preset Next.js. Node.js 20.9 or later is required (see `engines` in `frontend/package.json`).
2. Environment variables (Production and Preview), all public:
   - `NEXT_PUBLIC_CONTRACT_ADDRESS`: the address recorded after the Sepolia deployment. Never invent it.
   - `NEXT_PUBLIC_CHAIN_ID`: `11155111`.
   - `NEXT_PUBLIC_RPC_URL`: optional. Use a public endpoint, or a provider key restricted to the site's domain. Do not put a credential in the URL. The config rejects URLs that contain one.
   - `NEXT_PUBLIC_DEPLOY_BLOCK`: optional. The block the contract was deployed in.
3. Do not set any private key, seed phrase, deployer secret, or Etherscan key in the frontend project. Those belong only to the contracts workspace, and only on a machine that runs deployment.
4. Install command: use the default `npm ci`. Phase 8B verified that a clean `npm ci` from the committed lockfile succeeds, and that the resolved tree is identical with or without `--legacy-peer-deps`. Do not add `--legacy-peer-deps`. Vercel itself has not been run yet.
5. Build check before any deployment: `npm run check` (typecheck, lint, tests, build) inside `frontend/`.
6. Production publication needs a separate approval. Preview deployments also need approval before the first run.
