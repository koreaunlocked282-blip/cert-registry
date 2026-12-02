# PROJECT_STATUS

Last updated: 2026-12-03 (Phase 4B-1: wallet and configuration preparation)

## Current phase

**Phase 4B-1: Wallet and configuration preparation. Documentation and checks complete. Stopped for approval.** No wallet was created by Claude, no key or seed phrase was requested or seen, no faucet was used, no `.env` was created, no transaction was sent, no ETH was spent, and nothing was submitted to Etherscan. **Phase 4B-2 (Sepolia deployment) needs explicit approval.** See DEPLOYMENT_GUIDE.md section 11 for the proposed 4B-2 and 4B-3 split.

### Phase 4B-1 results

| Item | Result |
|---|---|
| Repository audit (branch `dev/phase-2-contract`, clean, HEAD `2ce6865`) | Done. See inconsistencies below. |
| Wallet guide (admin and issuer separation, add Sepolia, record addresses, secret handling) | Done: DEPLOYMENT_GUIDE.md sections 2 to 3 |
| Faucet research | Done, partial: Alchemy and QuickNode pages rendered on 3 Dec 2026; Chainlink partly rendered; Google Cloud did not render. Other faucets not verified. |
| Sepolia status check | Done: EF table of March 2025 gave an end-of-life of 30 Sep 2026. Current sources show Sepolia active. Re-check before 4B-2. |
| Environment template | Verified, no change needed: `contracts/.env.example` has the three variable names that the code reads. |
| Config check without `.env` | Done: prints missing-variable messages, no values |
| Readiness checklist | Done: DEPLOYMENT_GUIDE.md section 7. Items 10 to 14 verified; items 1 to 9 are user actions. |
| Security section | Done: SECURITY.md section 8 and new risk rows in section 6 |

### Inconsistencies found in the audit (reported before changes)

1. SECURITY.md said both `.env.example` files hold empty values only. `frontend/.env.example` holds the public chain ID `11155111`. Corrected.
2. No document mentioned Sepolia's lifecycle or faucet status. Added, with sources.
3. The gap-closure commit line in this file said "created after this document". It is `2ce6865`. Corrected below.
4. The commit label for `2ce6865` in the request was "Phase 4A final testing". The actual subject is `test(deploy): add local deployment and verification workflow tests`. Recorded as the actual subject.

### Phase 4A and 4B-1 status (buckets)

Local integration tests cover the full deploy and verify workflow on the Hardhat network only. **No real Sepolia test has been run.** No Sepolia deployment, transaction, ETH spend, Etherscan submission, push, or GitHub repository has been created.

| Bucket | Items |
|---|---|
| **Completed** | Gap closure: `contracts/scripts/lib/deployment.js` and `contracts/scripts/lib/verification.js` (workflow logic with injected dependencies); local integration tests `contracts/test/deployment-workflow.test.js` and `contracts/test/verification-workflow.test.js` (Hardhat network only); safety review findings F1 to F7 fixed (SECURITY.md 7.4). `contracts/scripts/lib/config.js` (validation, redaction, chain check, record handling, checks); `contracts/scripts/deploy.js`; `contracts/scripts/verify-deployment.js` (read-only); `contracts/test/deployment.test.js` (39 tests, no real keys); Sepolia network and Etherscan blocks in `hardhat.config.js`; `contracts/.env.example` template; explicit `.env` rules in `contracts/.gitignore`; npm scripts `test:deployment`, `deploy:sepolia`, `verify:deployment`, `etherscan:sepolia`; `docs/DEPLOYMENT_GUIDE.md`; deployment security review in `docs/SECURITY.md` section 7 |
| **Prepared, not executed** | Sepolia deployment (`deploy.js`); post-deploy read-only verification (`verify-deployment.js`); Etherscan verification (documented only); issuer approval and test issue/revoke lifecycle (documented only) |
| **Pending user actions** | Create two Sepolia test wallets (admin and issuer); obtain Sepolia test ETH from a faucet; create local `contracts/.env` with an RPC URL, the admin test key, and an Etherscan key; decide whether to commit the deployment record after Phase 4B |
| **Needs approval (Phase 4B)** | Any transaction on Sepolia; funding; running `deploy.js`; approving issuers; issuing or revoking on-chain; running `verify-deployment.js` against the live chain; Etherscan submission; any push or repository creation |

## Master execution progress log

### Phase 1: full project audit (3 Dec 2026)

Inspected: branch, status, commit history, contract, Hardhat config, deploy and verify scripts, env templates, `.gitignore`, frontend directory, Vercel config, wallet code, hashing code, routes, docs.

| Area | Finding |
|---|---|
| Branch and tree | `dev/phase-2-contract`, clean, HEAD `a4bafa2` |
| Contract | `CertificateRegistry.sol` and interface present, unchanged since `d31d49e`. 119 tests passing on the last run. |
| Hardhat config | Sepolia network and Etherscan key defined from env, no fallback URL |
| Deploy and verify scripts | Present, Sepolia-only, read-only verify. Not run on Sepolia. |
| Env templates | `contracts/.env.example` (3 names, empty). `frontend/.env.example` (5 `NEXT_PUBLIC_` names, public values only). |
| `.gitignore` | `.env` ignored in root and `contracts/`. `contracts/.env` does not exist. |
| Frontend | **Not started.** `frontend/` contains only `.env.example`. No `package.json`, no `app/`, no components, no wallet code, no hashing code, no routes. |
| Vercel | **No configuration.** No `vercel.json`, no `.vercel/`, no Vercel CLI installed. |
| Git remote | **None configured.** `gh` is installed but its token is invalid, so GitHub access is not available from this session. |
| Documentation | Frontend plan exists in `docs/ARCHITECTURE.md` section 4 (Next.js App Router, TypeScript, Tailwind, wagmi, viem, RainbowKit). Routes and folder layout are written. |
| Tooling check | npm registry reachable. Current versions seen: next 16.5.0, wagmi 3.7.12, viem 2.58.8. Not installed. |

**Gap analysis**

- Completed: contract, tests, coverage, Slither, deployment and verification workflows, wallet and environment guides, security review.
- Incomplete: all frontend (Phase 8). Vercel setup (Phase 10). Admin and issuer UI. Public verify UI. Sepolia deployment, Etherscan verification, issuer approval (all need approval).
- Broken: nothing known broken in the existing code.
- Security problems found:
  1. `docs/ARCHITECTURE.md` says `NEXT_PUBLIC_RPC_URL` is "Treat as public". Any URL there, including one with a provider API key, reaches every browser. A public read endpoint should be used, or a key restricted by domain at the provider.
  2. Frontend hash code, when written, must hash exact bytes and never send the file anywhere.
  3. The `ws` and `serialize-javascript` dev-only advisories remain (documented, dev-only).
- Missing integration: no frontend code, no ABI file in `frontend/lib/`, no Vercel project, no Git remote, no GitHub repository.
- Deployment blockers:
  1. Wallets not created (user action, Phase 2).
  2. Sepolia test ETH not obtained (user action). Sepolia's 2025 expected end-of-life (30 Sep 2026) has passed. Re-check before deployment.
  3. RPC provider not configured (user action).
  4. `contracts/.env` not created (user action).
  5. Etherscan API key not obtained (user action).
  6. GitHub access token invalid, so no push or Vercel Git link is possible until fixed (user action).
  7. Vercel account and project not set up (user action). No credentials were requested or invented.
  8. Domain not decided (user decision).

**Stop point.** Phase 1 changes the plan for Phases 8 to 10 (a new Next.js app and its dependency tree). Per the master prompt, the architecture is reported before it changes. No frontend code was written. Phases 2 to 7 need user actions and approvals listed above.

## Frontend implementation (Phase 8)

- Scaffold: Next.js 16.5.0 App Router, React 19, TypeScript strict, Tailwind CSS 4, ESLint 9, Vitest 4. viem 2.58.8 is the only chain library.
- Pages: `/`, `/verify`, `/issuer`, `/admin`, `/how-it-works`, `/about`, not-found.
- Tests: 86 unit tests in 13 files, all passing (ABI surface and round-trip tests added in Phase 8B; the 68 count was from the Phase 8 commit). They cover SHA-256 vectors, a one-byte change, config gating (wrong chain, http RPC, credentials in the RPC URL, malformed and zero addresses), status mapping, the write gate, write validation, the transaction state machine, error wording, block ranges, wallet chain switching with a mocked provider, and an ABI drift check against the compiled artifact.
- Registry read tests use an isolated mock client, labelled as a mock. No live blockchain call was made.
- Build: `next build` passes with no environment variables. Smoke test: all routes return 200, unknown paths 404, and the security headers are present.
- Audit: 0 vulnerabilities in the production and full dependency trees.
- Not done: no contract is deployed, so verification and write flows have not run against a real chain. Live-chain state rendering (VALID, REVOKED, NOT FOUND cards from a real node) is not browser-tested.
- Awaiting deployment: issuer register and revoke, admin approve and remove, issuer list, and certificate history. These show "not configured" until a contract address is set.

## Frontend audit and QA (Phase 8B)

Results as of this commit. Counts come from the commands run in the audit session.

- Unit tests: 105 in 16 files (`npm test`). Includes ABI surface and round-trip tests, hashing and privacy static guard, transaction transitions, and the write-flow tests for the four transaction bugs.
- Browser tests: 50 Playwright tests on desktop and Pixel 5 (`npm run test:e2e`). They run against the production build, using the system Chrome. Mocked wallet only, injected in tests.
- Hardhat: 119 passing on the local in-process network. No Sepolia contact.
- Audits: 0 vulnerabilities, production and full trees.
- Transaction fixes verified by test: gate messages preserved; blocked attempts from idle recorded as failed; receipt failure after submission keeps the hash and reports "status unknown" (not failed); on-chain revert reported as "mined but rejected, nothing registered or revoked".
- Hashing: exact bytes, full-buffer read; empty files rejected in the UI; picker accepts PDF or image, matching SPEC.md; no size limit added.
- Dependency install: `npm ci` from the committed lockfile works without `--legacy-peer-deps`; the resolved tree is identical with and without it. `--legacy-peer-deps` is not needed.
- Overrides: `ws` 8.23.1 is required (advisory GHSA-37g9-w4hg-h9qr). The `zod` override is redundant but kept as a guard.
- CSP: limited static CSP added and tested. Full nonce-based CSP is still open.
- Sepolia: BLOCKED for deployment. Primary sources (EF blog, Sept 2026; ethereum.org) list Sepolia as maintained, with a Glamsterdam activation on 6 Oct 2026 and no retirement date. Older 2025 sources gave an end-of-life of 30 Sept 2026. Re-check on the deployment day.
- Vercel: root directory `frontend`, default Next.js output, `npm ci`, public `NEXT_PUBLIC_*` variables only. No project created.

## Git state

| Item | Value |
|---|---|
| Branch | `dev/phase-2-contract` |
| Phase 2 commit (unchanged) | `d31d49e43397be48374674a178138674c71c9868` |
| Phase 3 commit | `c144469` (docs), `6eed3ab` (SR-01 test and docs) |
| Phase 4A commit | `e1666c0` (`feat(deploy): prepare secure Sepolia deployment workflow`) |
| Gap-closure commit | `2ce6865` (`test(deploy): add local deployment and verification workflow tests`) |
| Phase 4B-1 commit | Created after the checks in this step pass. See the final report. |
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
| Serial tests | `npx hardhat test` | 119 passing, 0 failing (46 contract, 39 config and safety, 34 local integration and verification) |
| Parallel tests | `npx hardhat test --parallel` | 119 passing, 0 failing |
| Deployment safety: deploy on `hardhat` network | `npx hardhat run scripts/deploy.js --network hardhat` | Refused, exit 1, no transaction |
| Deployment safety: deploy on `sepolia` without `.env` | `env -u ... npx hardhat run scripts/deploy.js --network sepolia` | Stopped with config message, exit 1, no RPC call |
| Redaction with fake endpoint | verify script, fake RPC host with secret path | Host resolved to DNS error; secret path absent from output |
| JS syntax | `node --check` on scripts and config | All pass |
| Coverage | `npx hardhat coverage` | 100% statements, branches, functions, lines (`CertificateRegistry.sol`) |
| Slither | `npm run slither` | 0 results, 102 detectors |
| Production audit | `npm audit --omit=dev` | 0 vulnerabilities |
| Full audit | `npm audit` | 0 critical, 0 high, 9 moderate, 30 low (all dev-only) |

## Documentation status

| File | Status |
|---|---|
| `docs/SECURITY.md` | Rewritten for Phase 3, extended in Phase 4A with section 7 (deployment security review, threats, residual risks) |
| `docs/DEPLOYMENT_GUIDE.md` | New in Phase 4A: wallets, faucet, `.env`, deploy, issuer lifecycle, Etherscan procedure (not run) |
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
