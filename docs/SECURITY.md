# Security Notes

Status: Phase 2 (contract). Frontend, Sepolia, and deployment sections are added in later phases.

## 1. Contract analysis

### 1.1 Static analysis (Slither)

Command: `npm run slither` (in `contracts/`)

Result, from the real run:

```
INFO:Slither:. analyzed (2 contracts with 102 detectors), 0 result(s) found
```

- Critical: 0
- High: 0
- Medium: 0
- Low / informational: 0

Slither ran on a clean build (`hardhat clean` then `hardhat compile`) with `--exclude-dependencies`.

### 1.2 Access control review

| Function | Guard | Test |
|---|---|---|
| `addIssuer`, `removeIssuer` | `onlyAdmin` (`NotAdmin`) | non-admin rejected in both |
| `issue` | `onlyIssuer` (`NotIssuer`) | outsider, admin-without-role, removed issuer rejected |
| `revoke` | `msg.sender == cert.issuer` (`NotOriginalIssuer`) | other issuer, admin, outsider, removed issuer for others' certs |
| `verify`, `isIssuer`, `admin` | view, public | verified with an outsider caller |

### 1.3 State transition review

- Certificate: `NotFound -> Valid -> Revoked`. No transition goes back.
- `issue` can only write a slot whose `issuer` is zero (`AlreadyIssued` otherwise).
- `revoke` can only flip `revoked` from false to true (`AlreadyRevoked` otherwise).
- Issuer: `not approved <-> approved`, driven only by the admin. Certificate data is never changed by these transitions (D1).

### 1.4 Duplicate registration

`issue()` checks `issuer != address(0)` on the slot before writing. A duplicate from the same or a different issuer reverts with `AlreadyIssued`. Tested.

### 1.5 Issuer removal

Removing an issuer changes only `_issuers[addr]`. It does not change `_certificates`. Tests confirm that a removed issuer's certificates stay `Valid`, and that the removed original issuer can still revoke them (D1).

### 1.6 Reentrancy

The contract makes no external calls (no ETH transfer, no token call, no callback). Reentrancy is therefore not possible through this contract, and no guard is added. Tested indirectly by the absence of external calls; a reentrancy test would have no target.

### 1.7 Integer and timestamp handling

- Timestamps are stored as `uint64(block.timestamp)`. `uint64` holds dates far beyond any realistic use.
- Miners can shift `block.timestamp` by a small amount. This affects only the recorded time, not any access decision. The contract does not use timestamps for authorization.

### 1.8 Input validation

| Input | Rule | Error |
|---|---|---|
| issuer address in `addIssuer` | non-zero | `InvalidAddress` |
| hash in `issue` | non-zero | `InvalidHash` |
| hash in `revoke` / `verify` | zero is never registered | `NotFound` / `NotFound` status |

## 2. Dependency audit

Command: `npm audit`

| Scope | Result |
|---|---|
| Production dependencies (`npm audit --omit=dev`) | 0 vulnerabilities. The contract ships with no runtime dependency. |
| Full project (`npm audit`), before the dependency review | 0 critical, 13 high, 10 moderate, 23 low |
| Full project (`npm audit`), after the dependency review | **0 critical, 0 high**, 9 moderate, 30 low |

Development-only findings still open (all in test, build, or coverage tooling; none in the deployed contract):

| Package | Severity | Direct? | Affects | Fix |
|---|---|---|---|---|
| `@nomicfoundation/hardhat-toolbox` | moderate | yes | local dev | toolbox 7 (Hardhat 3), breaking |
| `solidity-coverage` | moderate | yes | local coverage run | 0.8.0, breaking |
| `bn.js`, `ethjs-unit`, `number-to-bn`, `web3-utils` | moderate | no (via solidity-coverage) | local coverage run | follows solidity-coverage 0.8.0 |
| `glob` 10.5.0 (via mocha 11.8.0) | moderate | no | local test runner | fix needs glob 13.x (major); not applied |
| `minimatch` 9.0.9 (via mocha 11.8.0) | moderate | no | local test runner | fix needs minimatch 11.x (major); not applied |
| `mocha` 11.8.0 | moderate | no | local test runner | inherits glob/minimatch/diff advisories; fix needs mocha 12.x (major); not applied |
| `diff` 7.0.0 (via mocha 11.8.0) | low | no | local test runner | fix needs diff 8.0.3+ (major); not applied |
| 29 other low-severity advisories | low | mostly no | local dev (`ethers` v5 in gas reporter, `secp256k1`, `ethereumjs-util`, `@ethersproject/*`, Hardhat chain tooling) | Non-major fix is `npm audit fix`, but several need Hardhat 3, toolbox 7, or a newer eth-gas-reporter pinned by toolbox 5; not applied. `ethers@5` is used only by the optional gas reporter (`REPORT_GAS`). |

### 2.1a Moderate and low review (Phase 2 final)

Review result: **no further safe, non-breaking fix is available.**

| Action taken | Result |
|---|---|
| `npm audit fix` (non-force) | Lockfile updated (glob 10.5.0, minimatch 9.0.9 nested copies). `package.json` unchanged. Advisory count unchanged: 9 moderate, 30 low. |
| `npm audit fix --dry-run` | Confirmed every remaining item either needs a major version (Hardhat 3, toolbox 7, solidity-coverage 0.8.0, mocha 12, glob 13, minimatch 11, diff 8) or has no patched version in its current major. |
| Manual override for glob / minimatch / diff | Not applied. Overriding a transitive package across a major changes the API that mocha 11 uses. This is the "forced major" path the review rules forbid. |

Decision: accept the 9 moderate and 30 low advisories as development-only, with the reasons above. Revisit with the Hardhat 3 migration decision in Phase 3 or later.

### 2.1b Compatibility risks from the overrides

**`serialize-javascript` 6.0.2 → 7.1.4 (major)**
- Used by mocha 11 (`lib/nodejs/buffered-worker-pool.js`) only in `--parallel` test mode, and by worker-message parsing.
- Risk: the serialized output format or options could differ across majors, so parallel mode could break.
- Verified: `npx hardhat test` (serial) → 44 passing. `npx hardhat test --parallel` → 44 passing.
- Not used by the contract, the compiler, or the deployed app.

**`tmp` 0.0.33 → 0.2.7 (minor series jump, larger API surface change)**
- Used by the `solc` npm package in `smtsolver.js` (SMT solver integration) and as a temp-file helper. The `solc` build we use does not enable the SMT checker, so this code path is not hit during compile.
- Risk: temp-file creation behaviour changed between versions (the advisory fix itself is a behaviour change: symlink and path handling).
- Verified: clean compile with solc 0.8.24 → 2 files compiled; 44 tests pass; coverage 100%; Slither 0 results.
- Not used by the contract or the deployed app.

**`lodash` 4.17.21 → 4.18.1 and `ws` 8.21.0 / 8.18.0 → 8.23.1 (same major)**
- Low risk. Same major, patch and minor bumps. `ws` is scoped to ethers v5 and v6 only; Hardhat's own `ws@7` is untouched.
- Verified: same test and coverage results.

If any of these overrides causes a problem later, remove the entry from `overrides` and re-run `npm install`. The advisory then returns, so the override should be kept only while the test suite stays green.

### 2.1 High-severity dependency review (13 advisories, all now resolved)

Source: `npm audit --json` before the review.

| # | Package | Installed | Vulnerable range | Patched | Direct? | Path | Advisory class | Affects |
|---|---|---|---|---|---|---|---|---|
| 1 | `ws` (via ethers v6) | 8.21.0 | `>=8.0.0 <8.23.0` (3 advisories: uninitialized memory, DoS x2) | 8.23.0+ | no | `ethers` -> `ws` | DoS, memory disclosure | local dev RPC / websocket use |
| 2 | `ws` (via ethers v5 in eth-gas-reporter) | 8.18.0 | same | 8.23.0+ | no | `eth-gas-reporter` -> `@ethersproject/providers` -> `ws` | same | gas reporter only |
| 3 | `lodash` | 4.17.21 | `4.0.0 - 4.17.23` (code injection via `_.template`; prototype pollution in `_.unset`/`_.omit`/`_.pullAt`) | 4.18.1 | no | ignition-core, typechain, hardhat | code injection, prototype pollution | build/dev; code is not used with untrusted input |
| 4 | `serialize-javascript` | 6.0.2 | `<=7.1.2` (RCE via RegExp flags; CPU DoS; XSS) | 7.1.4 | no | mocha | RCE-class, DoS, XSS | test runner serialization |
| 5 | `tmp` | 0.0.33 | `<=0.2.5` (symlink arbitrary write; path traversal) | 0.2.7 | no | `solc` (npm compiler package) -> `tmp` | arbitrary file write via symlink | compile-time temp files on the dev machine |
| 6 | `@nomicfoundation/hardhat-toolbox` | 5.0.0 | `<=6.1.2` (inherits the advisories above through its dependencies) | 7.0.0 | yes | direct | inherited | local dev |
| 7 | `@nomicfoundation/hardhat-chai-matchers` | 2.1.2 | inherits `ethers` / `ws` | fixed by overrides | no | toolbox -> chai-matchers -> ethers | inherited | local tests |
| 8 | `@nomicfoundation/hardhat-ethers` | 3.1.4 | inherits `ethers` | fixed by overrides | no | toolbox -> hardhat-ethers -> ethers | inherited | local tests |
| 9 | `@nomicfoundation/hardhat-ignition` | 0.15.x | inherits `lodash` | fixed by overrides | no | toolbox -> ignition | inherited | local dev |
| 10 | `@nomicfoundation/hardhat-ignition-ethers` | 0.15.17 | inherits `ethers` / `lodash` | fixed by overrides | no | toolbox -> ignition-ethers | inherited | local dev |
| 11 | `@nomicfoundation/ignition-core` | 0.15.15 | inherits `lodash` / `ethers` | fixed by overrides | no | ignition-ethers -> ignition-core | inherited | local dev |
| 12 | `@typechain/ethers-v6` | 0.5.1 | inherits `ethers` | fixed by overrides | no | toolbox -> typechain | inherited | local dev |
| 13 | `@typechain/hardhat` | 9.1.0 | inherits `ethers` | fixed by overrides | no | toolbox -> typechain-hardhat | inherited | local dev |

Items 6-13 are inherited. They were flagged only because a vulnerable package sits below them. Fixing the root packages cleared them.

**Fix applied (no major upgrades, no compiler change):**

```json
"overrides": {
  "lodash": "4.18.1",
  "serialize-javascript": "7.1.4",
  "tmp": "0.2.7",
  "ethers": { "ws": "8.23.1" },
  "@ethersproject/providers": { "ws": "8.23.1" }
}
```

- `ws` is scoped to ethers so Hardhat's own `ws@7` (not affected) is left alone.
- The overrides are patch or minor bumps within the same major version of each package.
- Result: 44 tests still pass; Slither still reports 0 results; coverage stays 100%.

**Breaking-change check** for the overridden packages. Changelogs were NOT read line by line; the evidence is the test run, the clean compile, and the coverage run.
- `lodash` 4.17.21 -> 4.18.1: same major.
- `ws` 8.21 -> 8.23: same major.
- `tmp` 0.0.33 -> 0.2.7: a larger jump, but it is used only for temporary files during compile and the compile output is the same (verified by clean build and tests).
- `serialize-javascript` 6 -> 7: a major bump. It is used by the mocha test runner for serialization in parallel mode. Tests run serially and all 44 pass after the change. Recorded as a risk in section 2.2.

### 2.2 Why Hardhat 3 was not adopted

Hardhat 3 is not required to clear the high-severity advisories, so it was not adopted (per the review instruction: no migration only to reduce audit warnings).

- Hardhat 3 is expected to clear the remaining moderate `solidity-coverage` and `toolbox` findings. This was NOT tested. Migration would need an ESM config, a different test setup, and a new compiler integration, and the offline solc override would need rewriting.
- Hardhat 2.30 is still supported for this project. Its remaining issues are dev-only moderate and low items.
- Recommendation: stay on Hardhat 2 for Phase 2 and Phase 3. Revisit Hardhat 3 when the frontend or CI needs it.

### 2.3 Compiler version

- `solc` is pinned to exactly `0.8.24` in `package.json`.
- Verified: `solc` package `0.8.24`, long version `0.8.24+commit.e11b9ed9.Emscripten.clang`, and build-info `solcVersion: 0.8.24` in `artifacts/build-info`.
- `npm audit fix` once suggested downgrading to `solc@0.5.0`. This was NOT applied. An earlier `npm audit fix` had moved solc to 0.8.39, which was reverted by the exact pin, and the config now throws if the bundled version does not match.

## 3. Build environment note

The Solidity compiler download host was not reachable from the build sandbox. The compiler is taken from the `solc` npm package through a small override in `hardhat.config.js`. The override checks the compiler version. On a normal machine you may remove it and use Hardhat's native compiler download.

## 4. Known limitations (for the pitch and the README)

1. **Single admin key.** One admin controls issuer approval. If it is lost or compromised, the registry cannot add or remove issuers. Mitigation for production: multi-sig or a role-based admin.
2. **No admin transfer.** The admin is fixed at deployment (D5).
3. **No issuer revocation of issuers.** Removing an issuer does not revoke its certificates. This is intended (D1), but a real institution may want a "revoke all" process.
4. **Hash proves the file, not the person.** A valid hash shows the file was registered and not changed. It does not prove the holder is the student named in the file.
5. **Issuer identity is an address.** The contract does not know which university an address belongs to. The admin is trusted to approve the right address.
6. **Public data.** Anyone can read the hashes, issuer addresses, and timestamps. This is why no personal data is stored on-chain.
7. **No upgradeability.** A bug after deployment needs a new contract and a migration.
8. **Event history depends on the RPC.** Public RPC providers can limit log ranges; the frontend must page through them.

## 5. Secrets handling

- `DEPLOYER_PRIVATE_KEY`, `SEPOLIA_RPC_URL` (with key), and `ETHERSCAN_API_KEY` live only in a local `.env`.
- `.gitignore` excludes `.env` and `.env.*`, and keeps `.env.example`.
- The `.env.example` files contain empty values only.
- No private key was created, printed, or stored in this phase.

## 6. Open items before deployment (Phase 4)

- [ ] Repeat Slither after any contract change
- [ ] Decide on the dev toolchain upgrade (Hardhat 3) or accept the dev-only advisories with this written reason
- [ ] Confirm the deployer and admin wallets are test-only
