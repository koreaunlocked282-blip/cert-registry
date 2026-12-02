# Verifiable Credentials Registry

A blockchain registry for certificates. An authorized institution registers a certificate's SHA-256 fingerprint on Ethereum. Anyone can later check, without a wallet, whether a file matches a registered fingerprint and whether it has been revoked.

> Status: smart contract and tests are complete (Phases 2 and 3). The frontend is implemented and tested locally (Phase 8). Sepolia deployment and Vercel deployment are not started and need explicit approval. See [Status](#status).

## Problem

Checking a certificate today usually means calling the issuing university, which is slow, depends on one database, and may not be answered. Employers cannot easily tell whether a PDF has been changed.

## Solution

- The institution's browser computes the SHA-256 hash of the exact certificate file bytes.
- Only that 32-byte hash, the issuer's address, and timestamps go on-chain.
- The certificate file never leaves the browser or the holder's device.
- A verifier hashes the file they received and asks the contract whether that hash is registered and whether it is revoked.

## Objectives

1. Let an admin approve and remove issuers.
2. Let approved issuers register certificate hashes.
3. Let an issuer revoke certificates it issued.
4. Let anyone verify a certificate by hash, without connecting a wallet.
5. Show issuance and revocation history from contract events.

## Features (scope for this version)

| Feature | Status |
|---|---|
| Admin approves and removes issuers | Implemented and tested (contract) |
| Issuer registers a certificate hash | Implemented and tested (contract) |
| Original issuer revokes a certificate | Implemented and tested (contract) |
| Public verification by hash (`Valid`, `Revoked`, `NotFound`) | Implemented and tested (contract). Frontend `/verify` implemented locally; needs a deployed contract to return real results. |
| Removed issuers keep their certificates and can still revoke them | Implemented and tested (contract, decision D1) |
| Browser-side SHA-256 of the file | Not started (Phase 5) |
| Admin, issuer, and verifier web interfaces | Not started (Phases 5 to 7) |
| Event history view | Not started (Phase 6) |

Out of scope for this version: student accounts, payments, tokens or NFTs, on-chain file storage, personal data on-chain, admin transfer, upgradeable contracts. IPFS and QR codes are optional future work.

## What is stored where

| On-chain (public, permanent) | Off-chain |
|---|---|
| SHA-256 hash of the certificate file | The certificate file itself |
| Original issuer address | Student name, ID, email, and other personal data |
| Issue and revocation times (block timestamps) | Frontend state and search indexes |
| Revocation flag | Institution contact details |
| Issuer approval list (addresses only) | |

## What a valid hash proves, and what it does not

A valid hash proves that **these exact bytes** were registered on-chain, by **this address**, at **this block time**, and that the registration has not been revoked.

It does **not** prove:

- that the person showing the file is the person named in it;
- that the content of the file is true;
- that the issuer is still approved (a removed issuer's certificates stay `Valid`);
- that the issuer address belongs to a particular institution.

Full details and the list of limitations are in [`docs/SECURITY.md`](docs/SECURITY.md) section 3.

## Smart contract

`contracts/contracts/CertificateRegistry.sol` implements `ICertificateRegistry`.

| Function | Caller | Purpose |
|---|---|---|
| `addIssuer(address)` | admin | Approve an issuer |
| `removeIssuer(address)` | admin | Remove an issuer's approval (does not change existing certificates) |
| `issue(bytes32)` | approved issuer | Register a certificate hash |
| `revoke(bytes32)` | original issuer | Revoke a certificate (one-way) |
| `verify(bytes32)` | anyone (view) | Returns status, issuer, issue time, revocation time |
| `isIssuer(address)` | anyone (view) | Whether an address is currently approved |
| `admin()` | anyone (view) | The admin address |

Status values: `NotFound`, `Valid`, `Revoked`. An unknown hash returns `NotFound` and does not revert.

Events: `IssuerAdded`, `IssuerRemoved`, `CertificateIssued`, `CertificateRevoked`.

The full specification, including the design decisions D1 to D12, is in [`docs/SPEC.md`](docs/SPEC.md).

## Repository layout

```
contracts/   Solidity contract, Hardhat tests, configuration
frontend/    Next.js web application (implemented locally, not deployed)
docs/        Specification, architecture, security review, project status
```

## Technology

| Area | Choice |
|---|---|
| Contract language | Solidity, compiler `0.8.24` (pinned exactly) |
| Contract tooling | Hardhat 2.30.0, toolbox 5.0.0, Chai (through toolbox), solidity-coverage 0.8.17 |
| Static analysis | Slither 0.11.6 |
| Network | Ethereum Sepolia testnet (planned, Phase 4) |
| Frontend | Next.js 16 (App Router), TypeScript, Tailwind CSS 4, viem. Deviations from the original plan are listed in docs/ARCHITECTURE.md section 4 |
| Hosting (planned) | Vercel |

## Setup

Requirements: Node.js 22 and npm. Python 3 with `pip` is needed only for Slither.

```bash
cd contracts
npm install
```

Environment variables are not needed to compile or test. Copy `contracts/.env.example` to `contracts/.env` only when deploying (Phase 4). Never commit `.env`.

## Commands

Run inside `contracts/`:

```bash
npm run clean        # remove build output
npm run compile      # compile with solc 0.8.24
npm test             # run the Hardhat test suite (119 tests: 46 contract, 39 config and safety, 34 local integration and verification)
npm run coverage     # solidity-coverage report
npm run slither      # Slither static analysis (run after a clean compile)
```

Parallel test mode: `npx hardhat test --parallel`.

## Verification results

Recorded in [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md). In short, at the Phase 2 commit:

- 119 tests pass in serial and parallel mode (46 contract tests, 73 deployment-related tests, all run on local Hardhat networks or without a network).
- Coverage: 100% statements, branches, functions, and lines for `CertificateRegistry.sol`.
- Slither: 0 results across 102 detectors.
- `npm audit --omit=dev`: 0 vulnerabilities. Full `npm audit`: 0 critical, 0 high, with development-only moderate and low items remaining.

## Deployment (Phase 4A prepared, NOT executed)

The deployment workflow is written and tested locally. **No Sepolia deployment has happened.** No transaction has been sent, no ETH spent, and nothing was submitted to Etherscan. The full procedure is in [`docs/DEPLOYMENT_GUIDE.md`](docs/DEPLOYMENT_GUIDE.md). The security review is in [`docs/SECURITY.md`](docs/SECURITY.md) section 7.

| Item | State |
|---|---|
| `contracts/scripts/deploy.js`, `verify-deployment.js`, config helpers | Prepared, tested with mocks and a local network |
| Deployment tests (`contracts/test/deployment.test.js`) | 39 passing, no real keys |
| Separate admin and issuer test wallets | Pending, user action |
| Sepolia test ETH | Pending, user action |
| Local `contracts/.env` (RPC URL, deployer key, Etherscan key) | Pending, user action. Template in `contracts/.env.example`. |
| Sepolia deployment | **Not done. Needs Phase 4B approval.** |
| Etherscan verification | Documented. **Not submitted.** |

Commands (none has been run against Sepolia):

```bash
cd contracts
npm run deploy:sepolia        # Phase 4B only
npm run verify:deployment     # read-only, after deployment
```

## Frontend deployment (Phase 9, not yet run)

The frontend builds with no environment variables and then shows a 'not configured' notice. It will be hosted on Vercel with the root directory set to `frontend`, and it reads the deployed contract address from public `NEXT_PUBLIC_` variables. Steps are in docs/DEPLOYMENT_GUIDE.md. Nothing has been deployed.

## Demo workflow

1. Admin approves an issuer.
2. The issuer uploads a certificate PDF. The browser computes the hash, and the issuer registers it.
3. A verifier uploads the same PDF. The result is `Valid`, with the issuer address and issue time.
4. The verifier uploads an edited copy. The result is `NotFound`, because the hash differs.
5. The issuer revokes the certificate. The verifier sees `Revoked`, with the revocation time.

## Security

See [`docs/SECURITY.md`](docs/SECURITY.md) for the contract review findings (SR-01 to SR-13), dependency analysis, compatibility of dependency overrides, and remaining risks.

Key points:

- The admin key is a single point of control. Production use needs a multi-signature or role-based admin.
- Revocation is permanent. A revoked certificate cannot be reinstated; a corrected certificate needs a new file and a new hash.
- Registration is first-come for each hash (SR-01, decision D13). An approved issuer that registers a hash first owns that record, and a later attempt by another issuer fails with `AlreadyIssued`. The team accepted this for v1 because the system is built on approved institutional issuers. It is an accepted limitation, not a claim of full security. Verifiers should always read the issuer address shown on the result. A future version may add holder authorization or another anti-squatting mechanism. Details: [`docs/SPEC.md`](docs/SPEC.md) section 9B.
- Public blockchain data is permanent and readable by anyone.

## Limitations

- No admin transfer, pause, or upgrade path (D5).
- Removing an issuer does not revoke its certificates, and a removed issuer can still revoke them (D1).
- First registration wins: an approved issuer can claim a hash first (SR-01, D13, accepted for v1).
- Hash equality does not establish the holder's identity or the truth of the content.
- Development-only dependency advisories remain (moderate and low; see SECURITY.md section 2.4).

## Future improvements

- Multi-signature or role-based admin.
- Admin override for revocation in cases of issuer compromise.
- Hardhat 3 migration, to clear the remaining development-only advisories.
- Holder-controlled binding of a hash to the holder's address.
- IPFS for optional file hosting, and QR codes for verification links.

## Team contribution

| Role | Member | Ownership |
|---|---|---|
| Smart contract (pair A) | TBD | Registry, access control, events |
| Smart contract (pair A) | TBD | Tests, reviews, deployment script |
| Frontend and Web3 (pair B) | TBD | UI, wallet connection, transaction states |
| Frontend and Web3 (pair B) | TBD | Event history, hashing utility, integration |
| Testing and security | TBD | Test plan, Slither, Sepolia checks |
| Architecture and docs | TBD | README, diagrams, pitch deck |

Member names and GitHub usernames are to be filled in by the team. Each member must have commits in the repository.

## Documentation

- [`docs/SPEC.md`](docs/SPEC.md): specification and design decisions
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): diagrams, frontend plan, environment variables, risks
- [`docs/SECURITY.md`](docs/SECURITY.md): security review and dependency analysis
- [`docs/PROJECT_STATUS.md`](docs/PROJECT_STATUS.md): progress, decisions, and open items

## Status

- [x] Scope and specification
- [x] Smart contract with 46 tests, 100% coverage, Slither clean
- [x] Sepolia deployment workflow prepared and tested locally (Phase 4A; not executed)
- [x] Security review and dependency analysis
- [ ] Sepolia deployment (Phase 4, awaiting approval)
- [ ] Etherscan verification
- [x] Frontend implemented locally (Phase 8), with tests and build passing
- [ ] Frontend deployed to Vercel (needs approval)
- [ ] Live demo link on Vercel
- [ ] Pitch deck and demo guide

## License

MIT, pending team confirmation. See `contracts/package.json`. A top-level `LICENSE` file is not yet added.
