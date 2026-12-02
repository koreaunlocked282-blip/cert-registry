# Verifiable Credentials Registry

A narrow, demonstrable blockchain product: institutions issue certificates by storing only a cryptographic hash on-chain, and anyone can verify that a document is authentic, unaltered, and not revoked.

## Why blockchain?

Several independent parties (the issuing institution, the student, and any employer or verifier) must agree on whether a certificate is genuine, and none of them should have to trust a single database owner. A tamper-evident, publicly readable registry of hashes and issuer permissions solves this. Large files and personal data stay off-chain.

## Scope

In scope:
- Admin adds and removes approved issuers.
- An issuer registers the SHA-256 hash of a certificate.
- An issuer revokes a certificate it issued.
- Anyone verifies a certificate by hash: valid, revoked, or not found.

Out of scope (for this version): full university administration, student profiles, payments, and PDF storage on-chain.

## Repository layout

```
contracts/   Solidity contracts, Hardhat tests, deploy scripts
frontend/    Next.js + wagmi/viem UI (Issue, Verify, Revoke, Dashboard)
docs/        Specification, architecture diagram, pitch material
```

## Stack

- Smart contracts: Solidity, Hardhat or Foundry, deployed to Sepolia testnet
- Frontend: React / Next.js, wagmi + viem, WalletConnect
- Off-chain storage: IPFS for certificate files (optional, hash is the source of truth)
- Hosting: Vercel or Netlify

## Status

- [x] Scope and specification (see `docs/SPEC.md`)
- [x] Contract interface draft
- [ ] Contract implementation and tests
- [ ] Testnet deployment
- [ ] Frontend
- [ ] Live demo link
- [ ] Pitch deck

## Team

| Role | Member | Ownership |
|---|---|---|
| Smart contract (pair A) | TBD | Registry, access control, events |
| Frontend & Web3 (pair B) | TBD | UI, wallet connection, transaction states |
| Testing & security | TBD | Tests, coverage, Slither, deployment script |
| Architecture & docs | TBD | README, diagram, pitch deck |

## Local setup

Instructions will be added once the contracts and frontend are in place.
