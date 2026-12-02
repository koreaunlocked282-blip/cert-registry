# PROJECT_STATUS

Last updated: 2026-12-03 (Phase 3: final security review and deployment readiness)

## Current phase

**Phase 3: Final security review and deployment readiness.** Review and documentation complete. Verification results recorded below. **Stopped for approval.** Phase 4 (Sepolia deployment) is not started and needs separate authorization.

## Git state

| Item | Value |
|---|---|
| Branch | `dev/phase-2-contract` |
| Phase 2 commit (unchanged) | `d31d49e43397be48374674a178138674c71c9868` |
| Phase 3 commit | see the final report (created after this document was written) |
| Pushed | No |
| `main` | Untouched. Not created by this work. |
| GitHub repository | Not created |

## Phase 3 results

### Independent contract review

- Findings: 13 (SR-01 to SR-13, see `docs/SECURITY.md` section 1.2)
- Critical: 0. High: 0.
- Medium: 3 (SR-01 first registration wins, SR-02 Valid is narrow, SR-03 irreversible revocation by removed issuer)
- Low: 4 to 5 (SR-04 privacy by guessing, SR-05 admin-as-issuer, SR-06 no transfer or pause, SR-07 hash validity, SR-08 storage spam)
- Informational: 4 (SR-09 to SR-12), plus SR-13 (test note)
- **Code change required: none.** Phase 2 commit kept unchanged.

### Dependency override compatibility

- `serialize-javascript` 7.1.4 is a major version outside mocha's declared `^6.0.2`. Dev-only. Serial and parallel tests pass.
- `tmp` 0.2.7 is outside `solc`'s exact `0.0.33`. Dev-only. The SMT helper API used by solc was checked directly.
- `lodash` 4.18.1 and `ws` 8.23.1 are minor bumps. Low risk.
- `ws` override is scoped to ethers; Hardhat's own `ws@7.5.14` is untouched.

## Verification (actual outputs, see final report for full text)

| Check | Command | Result |
|---|---|---|
| Clean compile | `npx hardhat clean && npx hardhat compile` | Compiled successfully (see final report) |
| Compiler | build-info | `solcVersion: 0.8.24` |
| Serial tests | `npx hardhat test` | 46 passing, 0 failing |
| Parallel tests | `npx hardhat test --parallel` | 46 passing, 0 failing |
| Coverage | `npx hardhat coverage` | 100% statements, branches, functions, lines (`CertificateRegistry.sol`) |
| Slither | `npm run slither` | 0 results, 102 detectors |
| Production audit | `npm audit --omit=dev` | 0 vulnerabilities |
| Full audit | `npm audit` | 0 critical, 0 high, 9 moderate, 30 low (all dev-only) |

## Documentation status

| File | Status |
|---|---|
| `docs/SECURITY.md` | Rewritten for Phase 3: independent review, dependency compatibility matrix, what SHA-256 does and does not prove, deployment prerequisites |
| `docs/SPEC.md` | Updated: section 9A "Meaning of results" (UI wording rules), D9 to D12 |
| `docs/ARCHITECTURE.md` | Updated: tooling rows, risks R11 to R14 |
| `README.md` | Rewritten: problem, scope, on-chain and off-chain split, proof limits, contract, commands, verification, deployment prerequisites, limitations, team table |
| `docs/PROJECT_STATUS.md` | This file |

## Completed

- [x] Hardhat 2.30.0 project in `contracts/`, toolbox 5.0.0, solidity-coverage 0.8.17
- [x] `solc` pinned exactly to 0.8.24
- [x] Contract and interface implemented; events, errors, decisions D1 to D12
- [x] 46 tests covering all required cases (44 from Phase 2 plus 2 for SR-01)
- [x] Coverage 100%, Slither 0 results
- [x] Dependency review: 0 high, 0 critical
- [x] Independent contract review (Phase 3)
- [x] Dependency override compatibility review (Phase 3)
- [x] Documentation hardening (Phase 3)

## Decisions log

| ID | Decision | Phase |
|---|---|---|
| D1 | Removed issuer can still revoke its own certificates | 1 |
| D2 | `verify()` returns `NotFound` status instead of reverting | 1 |
| D3 | Only original issuer can revoke; other issuers get `NotOriginalIssuer` | 1 |
| D4 | Revocation is one-way | 1 |
| D5 | Admin set at deployment; no transfer in v1 | 1 |
| D6 | Custom errors, not OpenZeppelin `Ownable`, so required error names match | 1 |
| D7 | No reentrancy guard; no external calls in the contract | 1 |
| D8 | Frontend status always from on-chain `verify()` | 1 |
| D9 | Zero address rejected in `addIssuer` | 2 |
| D10 | Zero hash rejected in `issue`; zero is NotFound in `revoke`/`verify` | 2 |
| D11 | Admin and issuer roles independent; admin is not an issuer by default | 2 |
| D12 | Duplicate approval and removal of unapproved address revert | 2 |
| D13 | First registration wins (SR-01). Accepted for v1 by the team. Not fully secure. Tested. | 3 (accepted) |
| Phase 3 | No contract code change to registration logic. SR-01 to SR-13 documented. | 3 |
| Phase 3 | Hardhat 2 kept. Hardhat 3 deferred. | 3 |
| Phase 3 | Dev-only advisories accepted; no major forced upgrades | 3 |

## Known issues and deviations

1. **Hardhat config is `.js`, not `.ts`.** The master prompt's sketch shows `hardhat.config.ts`. No functional difference.
2. **Offline compiler override** in `hardhat.config.js`, because the Solidity binary host is blocked in this sandbox. Version is asserted at build time.
3. **Dev-only advisories remain:** 9 moderate, 30 low. Fixes need major upgrades. Accepted (SECURITY.md 2.4).
4. **Forced major and pre-1.0 versions via overrides:** `serialize-javascript` 7.1.4 and `tmp` 0.2.7 (SECURITY.md 2.3).
5. **Contract-level design risks:** SR-01 (first registration wins) needs a team decision before production.

## Roadmap

| Phase | Work | Exit check | Status |
|---|---|---|---|
| 1 | Audit and architecture | Report approved | Approved |
| 2 | Contract, tests, coverage, Slither, dependency review | Verified and committed on `dev/phase-2-contract` | Approved (conditional, then dependency review approved) |
| 3 | Independent security review, override compatibility, documentation | Review complete, verification recorded | **Done, awaiting approval** |
| 4 | Sepolia deploy script, deployment, Etherscan verification | Contract verified on Sepolia; address recorded | Not started (needs separate authorization) |
| 5 | Frontend scaffold, wallet, hashing with test vector, verification page | Hash tests pass; verify works without wallet | Not started |
| 6 | Admin and issuer dashboards, event history, tx states | Actions tested on Sepolia | Not started |
| 7 | UI polish, landing, how-it-works, about | Visual and responsive check | Not started |
| 8 | Docs, diagrams, demo guide, pitch deck | Submission checklist | Not started |
| 9 | Vercel deploy, end-to-end demo | Demo flow passes on live URL | Not started |

## Phase 4 prerequisites

See `docs/SECURITY.md` section 5 (P1 to P10). Summary:

- P1: Phase 3 approved
- P2: Separate admin and issuer wallets; admin not an issuer in deployment
- P3: Test-only wallets, funded with Sepolia test ETH
- P4: Local `.env` (not committed)
- P5: Deployment script written and reviewed
- P6: Post-deploy checks
- P7: Etherscan verification with compiler `0.8.24`
- P8: Team decision on SR-01
- P9: Team decision on dev toolchain
- P10: Frontend shows issuer address and `isIssuer` (Phase 5)

## Blocked or needs input

| Item | Needed from | Why |
|---|---|---|
| Phase 3 approval | Team lead | Required before Phase 4 |
| Phase 4 authorization (Sepolia) | Team lead | Separate approval required |
| Re-review of SR-01 (D13) before any production scope | Team | Accepted for v1 only |
| Decision on dev toolchain (Hardhat 2 kept or Hardhat 3 later) | Team lead | Optional now, needed for a clean audit |
| Push approval for `dev/phase-2-contract` | Team lead | Push not done |
| GitHub account or org and repo name | Team | Required before creating the repository |
| GitHub usernames for all 6 members | Each member | Submission requires commit history from all 6 |
| License (MIT suggested) | Team | Choice belongs to the team; `LICENSE` file not yet added |
| Sepolia deployer and admin wallets (test ETH) | Admin owner | Needed in Phase 4. Keys stay local. |
| WalletConnect project ID | Frontend owner | Needed in Phase 5 |

## Open questions

1. Confirm MIT license.
2. Keep Hardhat 2 for the project, or plan a Hardhat 3 branch after deployment?
3. For SR-01, should registration be admin-only, or should the hash be bound to a holder address?
4. Confirm the team pair split and fill in the team table in README.md.
