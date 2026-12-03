# Security Review

Status: Phase 3 (final security review and deployment readiness). Covers the contract at commit `d31d49e` and the dependency state in `contracts/package.json` at that commit.

This document separates three things:

1. **Independent review findings** for the contract (section 1). Each finding has a severity and a decision on whether it needs a code change.
2. **Dependency analysis** (section 2): what `npm audit` reports, what each override changes, and whether the overrides are compatible with their parent packages.
3. **Limitations and deployment prerequisites** (sections 3 and 4).

A passing Slither run and 100% coverage are evidence, not proof of security. The findings below are the reasons the contract is not "fully secure" just because the tools are green.

---

## 1. Independent smart contract review

Scope: `contracts/contracts/CertificateRegistry.sol` and `ICertificateRegistry.sol`, read from the committed source (`git show d31d49e:...`), not from earlier reports.

### 1.1 Checklist results

| Check | Result | Evidence |
|---|---|---|
| Admin-only issuer management | Pass | `addIssuer` and `removeIssuer` use `onlyAdmin` (`NotAdmin`). Tests cover non-admin calls to both. |
| Zero-address rejection | Pass | `addIssuer(address(0))` reverts `InvalidAddress`. Test: "rejects the zero address with InvalidAddress". |
| Zero-hash rejection | Pass | `issue(bytes32(0))` reverts `InvalidHash`. `revoke(0)` and `verify(0)` treat zero as NotFound, since zero is never registered. |
| Duplicate certificate issuance | Pass | `issue` reverts `AlreadyIssued` when the slot's `issuer` is non-zero, from any issuer. |
| Only the original issuer can revoke | Pass | `revoke` compares `cert.issuer` with `msg.sender` and reverts `NotOriginalIssuer`. Tests cover another issuer, the admin, and an outsider. |
| Removed issuers can still revoke their certificates | Pass, by design (D1) | `revoke` does not check `_issuers`. Test: "lets a removed original issuer revoke its previously issued certificate". |
| Duplicate revocation rejection | Pass | `revoke` reverts `AlreadyRevoked`. Test present. |
| Unknown certificate returns `NotFound` | Pass | `verify` returns `(NotFound, 0, 0, 0)` without reverting. |
| Correct issuer and timestamps | Pass | `verify` returns the stored `issuer`, `issuedAt`, `revokedAt`. Tests compare against block timestamps. |
| Event emission and parameters | Pass | Four events emitted with the stored values. Test assertions check each event's arguments. |
| Reentrancy and external calls | Pass | No `call`, `delegatecall`, `transfer`, `send`, `staticcall`, or interface call to another contract in the source. |
| Integer and timestamp handling | Pass, with note | `uint64(block.timestamp)` cannot overflow in practice. Timestamps are recorded only, never used for authorization. |
| Access-control and state-transition edges | Pass, with findings | See 1.2. |

### 1.2 Findings

Severity scale used here: **Critical / High** = loss of funds, integrity, or access that can be exploited without special trust; **Medium** = integrity or trust-model weakness that needs an approved actor or a specific condition; **Low** = limited impact or operational risk; **Informational** = note for the team.

No Critical or High finding was found. **No code change is required for Phase 3.** The Phase 2 commit (`d31d49e`) is kept unchanged.

| ID | Severity | Finding | Requires code change? | Decision |
|---|---|---|---|---|
| SR-01 | Medium | **First registration wins (issuer squatting).** Any approved issuer can call `issue(hash)` for a file it did not issue. The legitimate issuer's later `issue()` then reverts `AlreadyIssued`, and the certificate is attributed to the wrong issuer. The contract cannot tell which issuer "owns" a file. | No, for v1. | **ACCEPTED for v1 by the team (decision D13).** Reasons and scope in `docs/SPEC.md` section 9B. Not a claim that the behaviour is fully secure. Tested by the SR-01 test block. The UI must show the issuer address on every result. Future versions may add holder authorization or another anti-squatting mechanism. |
| SR-02 | Medium | **`Valid` is narrower than it sounds.** `Valid` means "registered by an address and not revoked". It does not mean the file's content is true, and it does not mean the issuer is still approved (D1 keeps `Valid` after removal). | No. Wording and UI change. | The verifier UI must say "Registered and not revoked", show the issuer address, and show the issuer's current approval (`isIssuer`) separately. Added to `docs/SPEC.md` section 9A. |
| SR-03 | Medium | **Irreversible revocation by an issuer that is removed or compromised.** A removed issuer keeps power over its own certificates (D1), and revocation is one-way (D4). If its key is compromised, the attacker can revoke every certificate that issuer ever issued. The admin cannot reverse this. | No, for v1. An admin override would be a design change that weakens D3. | Accepted per D1 and D4. Documented. Operational control is the mitigation: protect issuer keys, and do not use an issuer key for other things. |
| SR-04 | Low to Medium (privacy) | **Public hashes can be guessed.** A hash is public. If an attacker knows the exact file bytes (for example, a template with predictable fields and PDF metadata), they can confirm that a person holds a certificate from a given issuer. SHA-256 is one-way, but it does not hide low-entropy or predictable inputs. | No. Cannot be fixed after registration. | Accepted and documented (section 3). Recommendation: no personal data in the file's visible metadata, and no predictable filenames or timestamps in the issued PDF. |
| SR-05 | Low (operational) | **Single admin, and admin may also be an issuer (D11).** One key controls issuer approval. If the admin key is also an issuer key, one compromise lets an attacker approve an issuer and then register fake certificates. | No code change. A deployment rule is needed. | Deployment prerequisite (section 4): the admin key and every issuer key must be different wallets, and the admin address must not be approved as an issuer in production. |
| SR-06 | Low | **No admin transfer, no pause, no upgrade path.** If the admin key is lost, issuer management is lost. The contract cannot be paused. | No, for v1 (D5). | Documented as limitations (section 3). A new deployment is the only recovery path. |
| SR-07 | Low | **The contract cannot check that a hash is a real SHA-256.** It accepts any non-zero `bytes32`. If the frontend hashes with the wrong algorithm or the wrong bytes, the wrong value is stored, and it verifies only for someone who makes the same mistake. | No. Frontend responsibility. | Phase 5 tests must use a known SHA-256 test vector and check that the hash is computed over the raw file bytes. |
| SR-08 | Low | **Storage growth and spam by approved issuers.** An approved issuer can register unlimited hashes, paying its own gas. There is no per-issuer quota. | No, for v1. | Accepted. The admin can remove a misbehaving issuer from future issuance (D1 keeps old records). |
| SR-09 | Informational | **Reentrancy.** No external calls. No reentrancy guard is needed. | No. | Confirmed by reading the source. |
| SR-10 | Informational | **Front-running.** Only approved issuers can call `issue` or `revoke` successfully (`revoke` is restricted to the original issuer). A mempool observer who is not an approved issuer cannot register or revoke. Hashes are visible in the mempool before inclusion, which is the same information that is public after inclusion (SR-04). | No. | Noted. |
| SR-11 | Informational | **Timestamp accuracy.** `issuedAt` and `revokedAt` are block timestamps. Block proposers can shift them slightly. They are not used for any access decision. | No. | Noted. Documents should say "registered at (block time)". |
| SR-12 | Informational | **Admin-as-issuer and the event `by` field.** `IssuerAdded` records `by = admin`. When the admin is also an issuer, the admin's issuance events look the same as any issuer's. | No. | Covered by SR-05's deployment rule. |
| SR-13 | Informational | **The squatting case was not tested in Phase 2.** | No code change. | **Resolved in the SR-01 follow-up:** the "SR-01: first registration wins" test block now asserts the first-registration behaviour, the `AlreadyIssued` revert, the unchanged record, and revocation rights. |

### 1.3 Access control and state transitions (summary)

- Certificate: `NotFound -> Valid -> Revoked`. No transition goes backwards.
- `issue` writes only into a slot whose `issuer` is zero.
- `revoke` flips `revoked` from false to true once. It writes one storage slot (`revokedAt` and `revoked` share a slot).
- Issuer approval: `not approved <-> approved`, changed only by the admin. Certificate records do not change when approval changes (D1).

### 1.4 Events

| Event | Indexed fields | Data | Emitted by |
|---|---|---|---|
| `IssuerAdded(issuer, by)` | `issuer`, `by` | | `addIssuer` |
| `IssuerRemoved(issuer, by)` | `issuer`, `by` | | `removeIssuer` |
| `CertificateIssued(certificateHash, issuer, issuedAt)` | `certificateHash`, `issuer` | `issuedAt` | `issue` |
| `CertificateRevoked(certificateHash, issuer, revokedAt)` | `certificateHash`, `issuer` | `revokedAt` | `revoke` |

The frontend's history view reads these logs. It is a view of chain logs, not storage.

### 1.5 Reproducing the contract checks

```
cd contracts
npm run clean && npm run compile
npm test
npm run coverage
npm run slither
```

Results are recorded in `docs/PROJECT_STATUS.md`.

---

## 2. Dependency analysis

### 2.1 Current audit state

| Scope | Command | Result (commit `d31d49e`) |
|---|---|---|
| Production dependencies | `npm audit --omit=dev` | 0 vulnerabilities |
| Full project | `npm audit` | 0 critical, **0 high**, 9 moderate, 30 low |

Every remaining moderate and low advisory is in a development-only package. None is in the deployed contract, and none is in any frontend runtime. Section 2.4 lists them.

### 2.2 Overrides: what they are and why they exist

The `overrides` block in `contracts/package.json` forces patched versions of transitive packages. Each override was added to remove a high-severity advisory without a major migration of Hardhat.

```json
"overrides": {
  "lodash": "4.18.1",
  "serialize-javascript": "7.1.4",
  "tmp": "0.2.7",
  "ethers": { "ws": "8.23.1" },
  "@ethersproject/providers": { "ws": "8.23.1" }
}
```

The `ws` override is scoped. It applies only under `ethers` (v6) and `@ethersproject/providers` (v5). Hardhat's own `ws@7.5.14` is not changed.

### 2.3 Compatibility assessment (declared ranges versus forced versions)

The table compares the range each parent package declares with the version the override forces. A forced version **outside** the parent's declared range is the real compatibility risk, because the parent was never tested with that version.

Installed versions were read from `node_modules` at commit `d31d49e`.

| Override | Parent package | Parent declares | Forced version | Within declared range? | Type of change | Used at runtime by |
|---|---|---|---|---|---|---|
| `serialize-javascript` 7.1.4 | `mocha@10.8.2` (via `hardhat-gas-reporter`) | `^6.0.2` | 7.1.4 | **No** | **Major, outside range** | mocha parallel worker serialization only |
| `serialize-javascript` 7.1.4 | `mocha@11.8.0` (Hardhat's test runner) | `^6.0.2` | 7.1.4 | **No** | **Major, outside range** | mocha parallel worker serialization only |
| `tmp` 0.2.7 | `solc@0.8.24` (our compiler) | `0.0.33` (exact) | 0.2.7 | **No** | **Pre-1.0 minor series, outside range** | `solc` SMT helper (`smtsolver.js`); not enabled in our build |
| `tmp` 0.2.7 | `solc@0.8.26` (nested in Hardhat) | `0.0.33` (exact) | 0.2.7 | **No** | Pre-1.0 minor series, outside range | Hardhat's nested solc, not the compile path we use (our compile uses the 0.8.24 build) |
| `lodash` 4.18.1 | `@nomicfoundation/ignition-core@0.15.15` | `4.17.21` (exact) | 4.18.1 | No | Minor bump, same major | Hardhat Ignition (not used by this project) |
| `lodash` 4.18.1 | `hardhat`, `@typechain/ethers-v6`, `typechain`, `eth-gas-reporter`, `node-emoji`, `solidity-coverage` | `^4.17.x` | 4.18.1 | Yes | Within range | Build and dev tooling |
| `ws` 8.23.1 | `ethers@6.17.0` | `8.21.0` (exact) | 8.23.1 | No | Minor bump, same major | `WebSocketProvider` only, not used by the tests |
| `ws` 8.23.1 | `@ethersproject/providers@5.8.0` (in `eth-gas-reporter`) | `8.18.0` (exact) | 8.23.1 | No | Minor bump, same major | Gas reporter's websocket path only |

**Assessment**

- **`serialize-javascript` 7.1.4 (major, outside mocha's range).** This is the most significant override. No 6.x version is patched: the advisories cover every 6.x release, so staying on 6.x means keeping a high-severity advisory in the dev tree. The override is kept because it removes that advisory and mocha's serialization is exercised only in parallel mode. Tests pass in serial mode and parallel mode (119 in total, including 46 contract tests). It does not touch the contract, the compiler, or any shipped code. **Risk: low for this project. Re-evaluate when mocha publishes a release that accepts 7.x.**
- **`tmp` 0.2.7 (pre-1.0 jump, outside solc's exact pin).** The 0.2.x API used by `solc`'s SMT helper was checked directly: `tmp.fileSync({ postfix })`, write, read, and `removeCallback()` all work with 0.2.7. Our build does not enable the SMT checker, so that helper is not run during compile. **Risk: low. The advisory fix is itself a change in symlink and path handling, which is the reason for the bump.**
- **`lodash` 4.18.1 (same major, minor bump).** Parents that declare `^4.17.x` are satisfied. Only `ignition-core` (exact `4.17.21`) is outside its declared range, and that package is not used by this project. **Risk: very low.**
- **`ws` 8.23.1 (same major, minor bump).** Only the websocket code path uses `ws`. The Hardhat in-process network used by the tests does not open a websocket. **Risk: very low.**

**Runtime and build verification**

- `npm ls --all` exits 0. Zero required dependencies are unmet or invalid. The only unmet entries are optional peers (`bufferutil`, `utf-8-validate`, `@codechecks/client`), which are normal for `ws` and `mocha`.
- Overridden packages load at runtime: `require("tmp")`, `require("solc")`, and `require("ethers")` all succeed (checked).
- Clean compile with the pinned solc 0.8.24 succeeds.

**What the overrides do not do**

- They do not change the Solidity compiler. `solc` remains exactly `0.8.24`.
- They do not add any runtime dependency to the contract. `npm audit --omit=dev` reports 0.

### 2.4 Remaining advisories (all development-only)

| Package | Severity | Installed | Why it is not fixed | Fix needed |
|---|---|---|---|---|
| `@nomicfoundation/hardhat-toolbox` | Moderate | 5.0.0 | Inherits `solidity-coverage` / `web3-utils` advisories | toolbox 7 (Hardhat 3), **major** |
| `solidity-coverage` | Moderate | 0.8.17 | Inherits `bn.js`, `ethjs-unit`, `number-to-bn`, `web3-utils` | 0.8.0 (**major** per npm) |
| `bn.js`, `ethjs-unit`, `number-to-bn`, `web3-utils` | Moderate | transitive | Via `solidity-coverage` | Follows solidity-coverage |
| `glob` | Moderate | 10.5.0 (mocha 11) | Patched only in glob 13 | glob 13, **major** |
| `minimatch` | Moderate | 9.0.9 (mocha 11) | Patched only in minimatch 11, **major** | minimatch 11, **major** |
| `mocha` | Moderate | 11.8.0 | Inherits glob, minimatch, diff | mocha 12 (**major**) |
| `diff` | Low | 7.0.0 (mocha 11) | Patched in 8.0.3+ | diff 8, **major** |
| 29 others | Low | various | `@ethersproject/*` (v5, gas reporter only), `secp256k1`, `ethereumjs-util`, `eth-gas-reporter`, `hardhat` (Hardhat 3 fix), `cookie`, `elliptic`, `@sentry/node` | Mostly Hardhat 3 or toolbox 7; some have no patch within the current major |

**Decision:** do not force major upgrades to clear moderate or low advisories. Accept them as development-only, with the reasons above. Revisit with the Hardhat 3 decision (section 2.5).

### 2.5 Hardhat 2 versus Hardhat 3

- **Hardhat 2.30 (current).** Works with the offline compiler override. 46 contract tests and 73 deployment-related tests, 100% contract coverage. Remaining advisories are dev-only.
- **Hardhat 3 (not adopted).** Would clear the remaining moderate items (expected, not tested). Requires an ESM configuration, a new test setup, and a new compiler integration. The offline solc override would need rewriting.
- **Recommendation:** stay on Hardhat 2 for Phase 4 deployment. Consider Hardhat 3 after deployment, in a separate branch, only if the team wants the audit to be clean or needs its features.

### 2.6 Compiler version

- `solc` is pinned to exactly `0.8.24` in `contracts/package.json`.
- Verified in `artifacts/build-info`: `solcVersion: 0.8.24`.
- The config asserts the bundled compiler version at build time and throws if it is different.
- `npm audit fix` once suggested `solc@0.5.0`. Rejected. An earlier `npm audit fix` moved solc to 0.8.39. The exact pin reverted that.

---

## 3. Limitations and what SHA-256 does and does not prove

### 3.1 What is stored where

| On-chain (public, permanent) | Off-chain (not on-chain) |
|---|---|
| SHA-256 of the certificate file, as `bytes32` | The certificate file itself (PDF or image), kept by the holder or by the institution |
| Address of the original issuer | Student name, ID, email, and any other personal data |
| Issue time and revocation time (block timestamps) | Frontend state, search indexes, cached event lists |
| Revocation flag | Issuer and admin contact details |
| Issuer approval list (addresses only) | Institution names and any mapping of addresses to institutions |

### 3.2 What a valid hash proves

- The exact bytes of the file were registered on the chain, by the address that registered them, at the recorded time.
- If the file is later changed by even one byte, its hash changes and the new file will not match (verified by the "one-byte change" test).
- If the issuer later revoked it, the revocation is permanent and recorded.

### 3.3 What a valid hash does NOT prove

- **It does not prove the holder's identity.** The hash proves a file, not the person holding it. A holder who obtained a valid file can present it.
- **It does not prove the file's content is true.** An approved issuer can register a hash of anything (SR-01, SR-02).
- **It does not prove the issuer is still approved.** `Valid` survives issuer removal (D1). The verifier must check `isIssuer` separately.
- **It does not prove the issuer is a legitimate institution.** The contract stores addresses. The admin is trusted to approve the right address.
- **It does not prove the file was issued to the person who shows it.** There is no link between the hash and a holder's address.
- **It does not hide the file's existence.** A public hash tells anyone who has the exact file that it is registered (SR-04).

### 3.4 Limitations of public blockchain data

- Everything on-chain is public and permanent. A revoked certificate stays in the history forever.
- Hashes, issuer addresses, and timestamps can be read by anyone with an RPC endpoint.
- Once a hash is on-chain, it cannot be deleted. Mistakes can only be corrected by revoking and re-issuing (new file, new hash).
- Event logs are the history source. Public RPC providers can limit the block range of a single log query, so the frontend must page through them.

### 3.5 Known contract limitations

1. **Single admin key (SR-05, SR-06).** One admin controls issuer approval. Loss or compromise of the admin key means no issuer can be added or removed. Mitigation for production: multi-signature admin, or a role-based admin. Not in v1.
2. **No admin transfer, no pause, no upgrade (SR-06, D5).** A bug after deployment needs a new contract and migration.
3. **Removal does not revoke certificates (D1).** A removed issuer keeps the ability to revoke its own certificates, and the admin cannot revoke them. Revocation is one-way (D4).
4. **First registration wins (SR-01, decision D13).** The first approved address to register a hash owns its record. Accepted for v1. Not fully secure: an approved issuer can register a file it did not issue. Future versions may add holder authorization or another anti-squatting mechanism. Tested in the SR-01 test block.
5. **Frontend trust.** Hashing happens in the browser. A compromised browser can show a wrong hash. The verifier should compare the hash against the chain directly, not trust the page's text.

---

## 4. Secrets handling

- `DEPLOYER_PRIVATE_KEY`, `SEPOLIA_RPC_URL` (which may include an API key), and `ETHERSCAN_API_KEY` belong only in a local `.env` file.
- `.gitignore` excludes `.env` and `.env.*` and keeps `.env.example`.
- `contracts/.env.example` contains empty values only. `frontend/.env.example` contains empty values plus `NEXT_PUBLIC_CHAIN_ID=11155111`, which is a public constant and not a secret.
- No private key, seed phrase, or API key has been created, printed, or committed.
- `NEXT_PUBLIC_*` variables are sent to every browser. They must never hold a secret.

---

## 5. Deployment prerequisites (Phase 4)

These are required before any Sepolia deployment. Phase 4A (deployment preparation) is complete in code and docs. **No deployment has happened.** Phase 4B needs explicit approval.

| # | Prerequisite | Owner | Status |
|---|---|---|---|
| P1 | Commit `d31d49e` and the Phase 3 docs are reviewed and approved | Team lead | Pending |
| P2 | Separate test wallets: one admin, at least one issuer. Admin must not be an issuer in the deployment. | Admin owner | Pending (user action, see `docs/DEPLOYMENT_GUIDE.md`) |
| P3 | Test-only wallets funded with Sepolia test ETH. No real funds. | Admin owner | Pending (user action) |
| P4 | `contracts/.env` created locally, never committed, with `SEPOLIA_RPC_URL`, `DEPLOYER_PRIVATE_KEY`, `ETHERSCAN_API_KEY` | Admin owner | Pending (user action). Template ready. |
| P5 | Deployment script written and reviewed (`contracts/scripts/deploy.js`) | Contract pair | **Prepared in Phase 4A. Not run.** |
| P6 | Post-deploy checks: `admin()` equals the deployer; `isIssuer` is false for the admin until the admin is approved; test issue, verify, revoke on Sepolia | Testing lead | Read-only check prepared (`contracts/scripts/verify-deployment.js`). Issue and revoke test is manual, Phase 4B. |
| P7 | Etherscan verification with the exact compiler `0.8.24` and optimizer settings from `hardhat.config.js` | Testing lead | Procedure documented. **Not submitted.** |
| P8 | SR-01 (first registration wins) accepted for v1 (D13). Re-review required before any production scope. | Team | **Done for v1** |
| P9 | Team decision on the dev toolchain (Hardhat 2 kept, or Hardhat 3 later) | Team lead | Pending |
| P10 | Frontend must show issuer address and `isIssuer` on every result (SR-02) | Frontend pair | Phase 5 |

Phase 4 is blocked until the team approves Phase 3 and authorizes Sepolia work separately.

---

## 6. Remaining risks (summary)

| Risk | Severity | Owner | Status |
|---|---|---|---|
| Issuer squatting: first registration wins (SR-01) | Medium | Team | **Accepted for v1 (D13).** Not fully secure; future anti-squatting option noted. Tested. |
| Valid does not imply current approval or truth (SR-02) | Medium | Frontend | Open until Phase 5 UI |
| Irreversible revocation by removed or compromised issuer (SR-03) | Medium | Operational | Accepted by D1/D4 |
| Public hashes allow guessing for predictable files (SR-04) | Low to Medium | Process | Documented |
| Single admin key; admin-as-issuer blast radius (SR-05) | Low | Deployment | Prerequisite P2 |
| No admin transfer, pause, or upgrade (SR-06) | Low | Design | Accepted (D5) |
| Frontend hash algorithm or byte handling errors (SR-07) | Low | Frontend | Phase 5 tests |
| Storage spam by approved issuers (SR-08) | Low | Operational | Accepted |
| Dev-only moderate and low advisories (section 2.4) | Moderate and Low | Dev tooling | Accepted, revisit with Hardhat 3 decision |
| Sepolia stated end-of-life date (30 Sep 2026, Ethereum Foundation table of March 2025) has passed. Sources checked 3 Dec 2026 show Sepolia active, with a Glamsterdam activation on 6 Oct 2026, and the current ethereum.org page gives no end-of-life date. The network could still be retired. | Medium (deployment plan) | Team | **Open.** Re-check status before Phase 4B-2. Stop if retired. |
| Faucet phishing, or an unofficial faucet asking for a seed phrase or key | High (if followed) | User | Documented. Use official faucet pages only. Never enter a seed phrase or key. |
| A faucet pays nothing, or requires a condition not visible on the page | Low | User | Documented. Re-check each faucet before use. |
| Forced major versions of `serialize-javascript` and `tmp` through overrides (section 2.3) | Low | Dev tooling | Accepted, re-evaluate on upstream updates |

No Critical or High finding is open in the contract. No Critical or High finding is open in production dependencies.

---

## 7. Deployment security review (Phase 4A)

Scope: the deployment workflow in `contracts/scripts/` and `contracts/hardhat.config.js`. This review covers preparation only. Nothing was deployed, signed, or sent.

### 7.1 Controls in place

| Control | Where | Verified by |
|---|---|---|
| Sepolia only: deploy and verify refuse any network other than `sepolia` | `deploy.js`, `verify-deployment.js` | Local run on `hardhat` network aborts with exit code 1 |
| Chain ID must equal 11155111 before any transaction or read | `lib/config.js` `assertSepolia` | Tests with 31337, 1, 11155112 |
| RPC URL must be https, not localhost, not mainnet-looking | `lib/config.js` `checkRpcUrl` | Tests |
| Private key format checked; value never echoed | `lib/config.js` `checkPrivateKey` | Tests check the value is absent from messages |
| Missing config stops before any network call | `loadDeployConfig` runs first | Run with empty env: aborts, no DNS or RPC request |
| No silent fallback: missing key gives empty accounts, not a default | `hardhat.config.js` | Compile works without env; deploy stops with message |
| Typed `DEPLOY` confirmation; non-interactive runs abort | `deploy.js` | Code review (not run) |
| Balance-zero abort; predicted address shown before sending | `deploy.js` | Code review (not run) |
| Refuses to start if a deployment record exists; never overwrites | `deploy.js` pre-check, `writeDeploymentRecordSafe` with `wx` flag | Tests |
| admin() read-back must equal the deployer, else no record is written | `deploy.js` | Code review (not run) |
| Deployment record holds public data only | `buildDeploymentRecord` | Tests check fields and shape |
| Errors redacted: known secrets, 32-byte hex, URL paths removed | `lib/config.js` `redact` | Tests; live run with fake endpoint shows no secret |
| Deploy does not approve issuers; verify does not issue or revoke | Scripts | Test: checks leave `isIssuer` false |

### 7.2 Threats and mitigations

| Threat | Mitigation | Residual risk |
|---|---|---|
| Admin deployer key compromised | Sepolia test wallet only; key in local `.env`; no real funds; rotate by redeploying | Low on testnet. Production needs a hardware wallet and a multisig decision (future). |
| Issuer key compromised | Issuer is a separate wallet (D11); removed issuer loses future issuance; revocation is by original issuer only (D3) | Already-issued records stay valid until revoked (SR-03) |
| Wrong deployer (wrong key in `.env`) | Preview prints deployer and balance; admin read-back must match | Operator must read the preview before typing `DEPLOY` |
| Mainnet vs Sepolia confusion | Chain ID check against 11155111; the `sepolia` network is the only deploy target; mainnet-looking RPC rejected | RPC provider could still lie about its chain; mitigated by checking the connected chain ID against the record |
| Wrong RPC endpoint | https and public-only check; chain ID check; `verify-deployment.js` reads the same chain | Endpoint compromise could feed false reads; compare block number with a second explorer manually |
| `.env` exposed or committed | `.env` and `.env.*` ignored in root and `contracts/.gitignore`; `contracts/.env.example` holds empty values; tracked-file scan found no key or URL with a secret | Operator may paste into chat or a screenshot; the guide forbids this |
| Secrets in error output | `redact()` on every error path; errors name variables, not values | Unknown error formats from third-party libraries are only partly covered; check output before sharing it |
| Wrong contract address used by frontend | Record file is the single source; `verify-deployment.js` checks bytecode and admin at that address | Frontend `NEXT_PUBLIC_CONTRACT_ADDRESS` must be set by hand in Phase 5 |
| Compiler settings differ from the deployed build | Compiler pinned to exact `0.8.24`; config asserts the bundled version; record stores compiler version | Only a length check of deployed code, not an exact bytecode match (immutable values differ). Full check is Etherscan verification. |
| Metadata corruption | Record shape validated; malformed JSON reported and not modified | A hand-edited record can still point at a wrong but valid-looking address; the chain checks catch most cases |
| Wrong immutable admin | `admin` is set once in the constructor; deploy and verify both read `admin()` back and compare | If the wrong deployer is used, the contract is permanently wrong; a new deployment is needed (D5) |
| Unintended issuer authorisation at deployment | Deploy script does not call `addIssuer`; verify reports `isIssuer(admin)` as INFO | Issuers are approved by hand in Phase 4B, one at a time |
| Accidental transaction during verification | `verify-deployment.js` uses a read-only provider and calls only `view` functions | None known |
| Re-running deploy by mistake | Existing record blocks a second deployment before any transaction | Operator can move the record aside; this is manual and deliberate |

### 7.3 Known limits of this preparation

- Deploy and verify have not been executed against Sepolia. Behaviour on a live node is untested. Phase 4B will test it with real test ETH.
- Local integration tests run the real deployment and verification workflow on the in-process Hardhat network (chain 31337). They do not test a live RPC provider, real gas, a block explorer, or Etherscan.
- The deployed-code check compares length only. Source-level verification depends on Etherscan, which was not submitted.
- Nothing here addresses production key management. That is out of scope for v1.

### 7.4 Safety review findings and fixes (Phase 4A gap closure)

Review of the final scripts against the required checklist. Each finding was fixed in the same commit unless marked open.

| # | Finding | Severity | Fix | Test |
|---|---|---|---|---|
| F1 | `deploy.js` obtained the signer before config validation. With an empty RPC URL, Hardhat failed with a generic `HH117` error instead of the project's message. No transaction was sent, but the order was wrong. | Low | Signer is now obtained lazily (`getSigner`) only after config and chain checks pass | "does not obtain a signer before config and chain checks pass" |
| F2 | If the deployment record could not be written after a successful deployment, the error did not show the contract address or transaction hash. A retry could cause a second deployment. | Medium | Error now includes address and tx hash and says "do not redeploy" | Code review; write-failure path not forced in tests (see open items) |
| F3 | The admin read-back mismatch message did not include the transaction hash. | Low | Added the transaction hash to the message | "does not write a record when admin() read-back is not the deployer" |
| F4 | `compilerVersion` in the record came from the configured string, not from the compiled artifact. | Low | Now read from Hardhat build info (`solcVersion`) | Test asserts record value equals build info and equals `0.8.24` |
| F5 | Verification threw when `admin()` or `isIssuer()` was called on an address with no contract. The check crashed instead of reporting FAIL. | Medium (verification output) | Reads are wrapped; a failed read is a FAIL or "could not be read" | "reports a FAIL for missing contract bytecode, without crashing" |
| F6 | A malformed contract address in a record was passed straight to the `ethers.Contract` constructor. | Low | Address is validated first; malformed address gives a FAIL | "reports a FAIL for a malformed contract address without crashing" |
| F7 | The deploy preview could be read as a claim about issuers. | Info | Preview states that no issuer is approved by this script | Code review |

**Checked, no issue found:**

- Mainnet deployment: deploy works only with network name `sepolia` (fixed in `deploy.js`) and chain ID 11155111 (checked before any transaction). Tests use injected local values only.
- Chain-ID validation: enforced in `runDeployment` and `runVerification` before any transaction or contract read.
- Environment loading: `.env` loads via `process.loadEnvFile`, which does not overwrite variables already set in the shell. No environment variable can change the network or chain ID.
- Private key exposure: the preview prints the deployer address and balance only. Errors are redacted. Tests check that a malformed key is not echoed.
- Admin assignment: `admin` is set to the deployer in the constructor. Deployment checks it by read-back. No setter exists in the ABI (tested).
- Record overwrite: checked before deployment and again by the `wx` write flag. Tests confirm the file is unchanged and no transaction is sent.
- Network configuration: `hardhat.config.js` defines `sepolia` with an empty URL when unset, and Hardhat is never given a fallback URL.
- Unintended issuer authorization: no deployment or verification code calls `addIssuer`, `removeIssuer`, `issue`, or `revoke`. A source-level test checks the verification module.
- Accidental transactions by verification: verification uses a provider only. Tests check that the block number, the deployer nonce, the record file, and issuer state are unchanged.

**Open items (not fixed, accepted for Phase 4A):**

- O1: `hardhat.config.js` loads `contracts/.env` on every Hardhat command, including `npx hardhat test`. Secrets are then in `process.env` for the test process. They are not printed or used. Low risk; document-only.
- O2: The write-failure path (F2) is covered by code review, not by a forced test. Adding a test would need a file-system mock; deferred.
- O3: The bytecode check compares length only. Full source match depends on Etherscan verification, which has not been submitted.
- O4: Verification trusts the RPC provider's answers. Compare block numbers and the admin value with a second source before relying on a result.
- O5: The admin-mismatch path is tested with a simulated wrong `admin()` return value, not with a real wrong deployment.

### 7.5 Actions that need Phase 4B approval

Creating the test wallets, funding them, placing a key in `.env`, running `deploy.js`, approving issuers, issuing or revoking test certificates, running `verify-deployment.js` against the live chain, and submitting to Etherscan. None of these has been done.

---

## 8. Wallet, secret, and environment handling (Phase 4B-1)

### 8.1 Wallet separation

- Wallet A (admin) deploys and approves issuers. Wallet B (issuer) issues and revokes its own certificates. They must be different addresses, and the admin should not be an issuer (D11).
- The admin key is the highest-value secret. Its compromise lets an attacker approve issuers. Admin cannot be changed in v1 (D5), so a compromised admin key on a live network means redeploying.
- The issuer key is lower value, but it can issue and revoke in an institution's name. Revocation is one-way (D4).

### 8.2 Seed phrases and private keys

- Seed phrases and private keys are never shared, pasted into chat, an online form, GitHub, or a screenshot. This applies to Claude and to the team.
- Seed phrases are written on paper and stored offline. Not in a file, photo, note app, or this repository.
- Testnet wallets must not hold real funds. A testnet wallet that later receives real funds is a leak risk for real money if its key is reused.

### 8.3 Environment file

- Secrets live only in `contracts/.env` on the operator's machine. The file is ignored by Git (`contracts/.gitignore` line 10, and the root `.gitignore`).
- Only empty templates are tracked: `contracts/.env.example`.
- The config check in DEPLOYMENT_GUIDE.md section 5.3 names missing or malformed variables and never prints a value.
- Terminal commands that print secrets (`cat .env`, `printenv`, `echo $VAR`) are forbidden in the guide. Shell history and screen recordings keep them.

### 8.4 Status

Phase 4B-1 is documentation and checks only. No wallet was created by Claude, no key or seed phrase was requested or seen, no faucet was used, and no transaction was sent. `contracts/.env` does not exist.

## 9. Gas safety, record policy, and verification key (Phase 4B-2A)

### 9.1 Controls

| Control | Where | Tests |
|---|---|---|
| Gas estimate, 20% margin, fee cap, and balance check run before the confirmation prompt. Any failed read aborts. | `contracts/scripts/lib/gas.js`, `contracts/scripts/lib/deployment.js` | `test/deployment-gas.test.js` (12 tests: sufficient and insufficient balance, estimate failure, fee failure, balance failure, no transaction after any failed check) |
| `deployments/` is git-ignored, so records are not staged by accident | `contracts/.gitignore` | Checked with `git check-ignore` |
| Etherscan verification stops with a clear message when the key is missing or malformed. Deployment does not need the key. | `contracts/hardhat.config.js` (hook), `contracts/scripts/lib/config.js` | `test/etherscan-key.test.js` (6 tests) |

### 9.2 Known limits

- The gas preflight has been tested only on the in-process Hardhat network with injected failures. It has not yet run against Sepolia. The first live estimate and fee read is part of the read-only preflight.
- The 20% margin is a judgement call, and it is documented in one constant.
- The fee cap is a worst case. The real cost is usually lower, so the check is conservative.
- The gas estimate and fee data come from the RPC provider. A provider that returns wrong values could mislead the estimate. The chain ID check, the on-chain `admin()` read-back, and Etherscan source verification still apply.
- The development-only advisories listed in section 2.4 are unchanged by this phase.

### 9.3 No-account workflow (added with the minimum-setup change)

| Item | Control | Trade-off |
|---|---|---|
| Sepolia RPC | Public PublicNode endpoint, checked by `npm run rpc:check`, which sends only `eth_chainId` and `eth_blockNumber` and prints only the host. Tests in `test/rpc-check.test.js`. | The public endpoint sees your IP address and requests. It is rate limited and can go down, and the check can only confirm it at the moment you run it. Use a provider endpoint only if the check fails. |
| Verification | With no `ETHERSCAN_API_KEY`, Etherscan is disabled and Sourcify is used. Selection is tested in `test/verification-services.test.js`. | Sourcify publishes the source code. The source contains no secrets, but it is public. The Sourcify record may not show on Etherscan. |
| Deployment | Does not read `ETHERSCAN_API_KEY`. | Deployment still needs `DEPLOYER_PRIVATE_KEY` and the RPC URL. |
| Faucet | The docs name a no-account, no-mainnet faucet first (pk910 PoW). QuickNode's Ethereum Sepolia page requires a small mainnet balance, so it is only a fallback. | Faucet pages change, and their amounts and rules can change with them. Re-check the official page before use. |

## Frontend findings (Phase 8)

Scope: the `frontend/` Next.js application as built on the `dev/phase-2-contract` branch. The contract is unchanged.

| ID | Severity | Finding | Mitigation | Status |
|---|---|---|---|---|
| FE-01 | Medium | `NEXT_PUBLIC_*` values, including the RPC URL, are visible to every visitor. | Config rejects http URLs and URLs with credentials. Docs require a public endpoint or a domain-restricted key. | Open: depends on the RPC provider choice |
| FE-02 | Medium | The CSP is limited. It is static (no per-request nonce), so `script-src` allows inline scripts, and an inline script injection would not be blocked. | Implemented in `next.config.ts`: default-src 'self', no external scripts, styles, or frames, object-src none, base-uri and form-action self, frame-ancestors none, and connect-src limited to 'self' plus the configured RPC origin. Tested in Playwright (headers on every route, no violations on normal pages, an injected external script is blocked). Nonce-based CSP would need per-request rendering, which is an architecture change. | Partly closed: limited CSP tested. Full nonce CSP open |
| FE-03 | Low | The write gate in the UI is a usability check only. A user can change the page. | The contract enforces `NotAdmin`, `NotIssuer`, `NotOriginalIssuer`, and first-registration-wins on every call. | Accepted (contract is the authority) |
| FE-04 | Low | A verify result can be shown from a compromised browser or page. | The result comes only from `verify()` on the chain. Hashing is local. Readers should check the fingerprint against the chain directly. | Accepted, documented |
| FE-05 | Low | Hashing uses Web Crypto SHA-256 over the exact bytes. | Unit tests check the published vectors and a one-byte change. | Closed (tested) |
| FE-06 | Info | Files are not uploaded or stored. There are no analytics. | Verified by code review. No network call carries file bytes. | Closed |
| FE-07 | Info | Sepolia end-of-life risk. Re-check the network status before deployment. | Recorded in Phase 4 prerequisites. | Open |
| FE-08 | Info | The dependency tree was reduced to viem only. | 0 advisories in production and full trees. The `ws` override (8.23.1) is required: without it, npm reports high advisory GHSA-37g9-w4hg-h9qr (ws 8.0.0 to 8.22.2) through viem. The `abitype` `zod` 4.6.7 override is currently redundant (the lockfile resolves 4.6.7 without it) and is kept as a regression guard. `npm audit fix --force` was rejected because it downgrades viem to 0.2.1. | Closed |

Notes:
- Earlier, adding Vitest 4 with a fresh install crashed npm's arborist. The committed lockfile installs cleanly with plain `npm ci`, and the resolved tree is identical with or without `--legacy-peer-deps` (Phase 8B). The flag is not needed.
- `npm ls` reports some optional packages (`tslib`, `@img/sharp-wasm32`, `@emnapi/runtime`) as extraneous. Next.js installs them. They are not vulnerabilities.
- `next build` rewrote `tsconfig.json` (`jsx` set to `react-jsx`). This is the Next.js default and is committed.
- WalletConnect is not supported in v1. The injected wallet path is the only one.
