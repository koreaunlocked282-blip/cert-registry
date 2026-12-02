# Specification: Verifiable Credentials Registry

Version: 0.2 (Phase 1, reconciled with the master project prompt)

## 1. Actors

| Actor | On-chain identity | Permissions |
|---|---|---|
| Admin | Single address set at deployment (`admin`) | Add and remove approved issuers |
| Issuer | Address approved by Admin | Issue certificates; revoke only the ones it originally issued |
| Public verifier | Anyone | Read-only verification. No wallet needed. |
| Holder (student) | Off-chain | Keeps the certificate file and shares it with verifiers |

Admin transfer is not in v1 scope. It is listed as a known limitation in `docs/SECURITY.md`.

## 2. What goes on-chain

| On-chain | Off-chain |
|---|---|
| SHA-256 hash of the certificate file (`bytes32`) | Certificate PDF or image (holder's copy; optional IPFS later) |
| Original issuer address | Student name, email, ID, and any other personal data |
| Issue timestamp, revocation timestamp | Frontend UI state, search indexes, cached event lists |
| Revocation flag | |
| Issuer approval list | |

Rule: the hash is the source of truth. Anyone holding the original file can recompute its SHA-256 and compare it with the chain.

## 3. Data model

```
issuers:       mapping(address => bool)
certificates:  mapping(bytes32 => Certificate)

Certificate {
    address issuer;     // never changes
    uint64  issuedAt;   // block.timestamp at issue()
    uint64  revokedAt;  // block.timestamp at revoke(); 0 if not revoked
    bool    revoked;
}

Status { NotFound = 0, Valid = 1, Revoked = 2 }
```

- "Registered" means `certificates[hash].issuer != address(0)`.
- `NotFound` is the zero value, so an empty mapping slot naturally reads as NotFound.

## 4. Contract functions

| Function | Caller | Behaviour | Reverts with |
|---|---|---|---|
| `addIssuer(address issuer)` | Admin | Approves an issuer | `NotAdmin` |
| `removeIssuer(address issuer)` | Admin | Removes approval. Existing certificates are NOT changed. | `NotAdmin` |
| `issue(bytes32 hash)` | Approved issuer | Stores hash, issuer, and `issuedAt`. | `NotIssuer`, `AlreadyIssued` |
| `revoke(bytes32 hash)` | Original issuer | Sets `revoked = true` and `revokedAt`. | `NotFound`, `NotOriginalIssuer`, `AlreadyRevoked` |
| `verify(bytes32 hash)` (view) | Anyone | Returns `(Status, issuer, issuedAt, revokedAt)`. Unknown hash returns `NotFound` and does NOT revert. | none |
| `isIssuer(address)` (view) | Anyone | Returns approval status | none |

### Decisions

- **D1. Removed issuer can still revoke.** `revoke()` checks only `msg.sender == cert.issuer`. It does not check the approval list. Reason: a removed issuer must still be able to withdraw a certificate it wrongly issued. Removal only blocks new issuance.
- **D2. `verify()` never reverts for unknown hashes.** Public UX needs a clean `NotFound` result. The `NotFound` custom error is used only by `revoke()`, where a missing certificate is a real error.
- **D3. Only the original issuer can revoke.** Another approved issuer gets `NotOriginalIssuer`, even if it is currently approved.
- **D4. Revocation is one-way.** There is no un-revoke function.
- **D5. Admin is set once at deployment** (the deployer). There is no admin transfer in v1.
- **D9. Zero address is rejected** in `addIssuer` (`InvalidAddress`).
- **D10. Zero hash is rejected** in `issue` (`InvalidHash`). `revoke(0x0)` and `verify(0x0)` return/revert as unknown hash (NotFound), because it is never registered.
- **D11. Admin and issuer roles are independent.** The admin can be approved as an issuer. Removing the admin from the issuer list does not remove admin rights. Admin is not an issuer by default, so `issue()` from the admin reverts with `NotIssuer` unless the admin was approved.
- **D12. Duplicate approval and removal of an unapproved address revert** (`IssuerAlreadyApproved`, `IssuerNotApproved`), so the event log always reflects real state changes.
- **D13. First registration wins (accepted v1 limitation, SR-01).** The first approved issuer to register a hash owns its record. Later attempts by any issuer revert `AlreadyIssued`. Accepted by the team for v1. Not a claim that the behaviour is fully secure. See section 9B.

## 5. Events

| Event | Indexed | Data |
|---|---|---|
| `IssuerAdded(issuer, by)` | issuer, by | |
| `IssuerRemoved(issuer, by)` | issuer, by | |
| `CertificateIssued(certificateHash, issuer, issuedAt)` | hash, issuer | |
| `CertificateRevoked(certificateHash, issuer, revokedAt)` | hash, issuer | |

The frontend builds history from these events. Frontend history is a view, not storage. Chain logs are the source of truth.

## 6. Custom errors

Required by the master prompt: `NotAdmin`, `NotIssuer`, `AlreadyIssued(hash)`, `NotFound(hash)`, `NotOriginalIssuer`, `AlreadyRevoked(hash)`

Added in Phase 2 for input validation: `InvalidAddress`, `InvalidHash`, `IssuerAlreadyApproved(address)`, `IssuerNotApproved(address)`.

Public getter added in Phase 2: `admin() returns (address)`, used by the frontend admin check.

## 7. Security checklist (35% of rubric)

- [ ] Access control on every state-changing function (`onlyAdmin`, `onlyIssuer`, `onlyOriginalIssuer`)
- [ ] Duplicate hash rejected in `issue()`
- [ ] Revocation only by original issuer, and only once
- [ ] Unknown hash in `verify()` returns NotFound; no state change
- [ ] No external calls, so no reentrancy surface. Documented as a reason in `SECURITY.md`. A reentrancy guard is not needed for v1.
- [ ] Custom errors everywhere; minimal storage writes (one struct write per action)
- [ ] Hardhat tests for every function, every error path, and every decision D1 to D5
- [ ] Coverage report generated and committed in `docs/`, with the real numbers
- [ ] Slither run; each finding is fixed or explained in `docs/SECURITY.md`
- [ ] No private keys, RPC secrets, or API keys in Git

## 8. Frontend behaviour

Frontend-only status is never trusted. The result always comes from `verify()`, so the UI and the chain agree.

- Hashing: read the file as `ArrayBuffer` (exact bytes), `crypto.subtle.digest('SHA-256', ...)`, then convert to `0x`-prefixed 32-byte hex. Filenames and extracted PDF text are never hashed.
- Public verification page: no wallet. Read-only `verify()` through a public RPC. Manual hash entry is also supported.
- Result states: **Valid** (green), **Revoked** (red), **Not Found** (neutral warning).
- Admin page: shows connected wallet, admin check, issuer add/remove, issuer list, and tx status.
- Issuer page: shows issuer check, upload, hash, register, own certificates, and revoke for those certificates.
- Tx states: idle, awaiting wallet, pending, success (with Sepolia Etherscan link), failed (with readable reason).
- Wrong network: show a switch-to-Sepolia prompt. Do not allow writes on the wrong chain.

## 9. Demo flow (live pitch)

1. Admin adds an issuer.
2. Issuer uploads a certificate PDF. The frontend hashes it and calls `issue`.
3. Verifier uploads the same file. Result: **Valid**.
4. Verifier uploads an edited file. Result: **Not Found** (hash differs).
5. Issuer revokes the certificate. Verifier checks again. Result: **Revoked**.

## 9A. Meaning of results (for the UI and the pitch)

Wording matters. The UI and the pitch must not claim more than the contract proves.

| On-chain result | Say this | Do not say this |
|---|---|---|
| `Valid` | "Registered on-chain and not revoked. Issued by `<address>` at `<block time>`." | "Authentic", "genuine", or "verified diploma" |
| `Revoked` | "Registered on-chain, then revoked by `<address>` at `<block time>`." | "Fake" (the file may be real but withdrawn) |
| `NotFound` | "No registration exists for this exact file. Any change to the file gives this result." | "Forged" (the file may be an unregistered original) |

Additional rules for every result screen:

1. Show the issuer address and its current approval (`isIssuer`) separately. A `Valid` result from a removed issuer is still `Valid` (D1), and the verifier should see that.
2. Show that the check uses the exact file bytes. Filenames and extracted text are not part of the hash.
3. Show that the contract does not prove the holder's identity or the content's truth (see SECURITY.md section 3.3).
4. Never display personal data from the file on the result screen unless the holder has chosen to show it.

## 9B. First registration wins (SR-01): accepted v1 limitation

**Decision (team, v1):** accept first-registration-wins.

**Behaviour.** Any approved issuer can call `issue(hash)`. The first successful call records that issuer as the owner of the hash. A later call with the same hash, from any issuer, reverts `AlreadyIssued` and changes nothing. Only the recorded issuer can revoke (D3).

**Why accepted for v1.**
- The system is built around approved institutional issuers. Each issuer is trusted to register only certificates it legitimately issues.
- Admin-only registration would centralize the process further than the design needs.
- Holder authorization or signatures would add implementation scope that does not fit the timeline.

**What this means in practice.**
- A malicious or careless approved issuer can register a file it did not issue. If it does so first, the legitimate issuer's registration fails with `AlreadyIssued`, and the record names the wrong issuer.
- The issuer address on the result screen is the only evidence of who registered the hash. Verifiers must read it.
- This is an accepted limitation. It is NOT a claim that the behaviour is fully secure.

**Tested.** `contracts/test/CertificateRegistry.test.js`, describe block "SR-01: first registration wins": issuer A and issuer B are both approved; A registers first; B's attempt reverts `AlreadyIssued`; the recorded issuer and timestamp remain A's; B cannot revoke; A can revoke.

**Future version.** A later version may consider one or more of:
- holder authorization or signatures binding a hash to the holder's address;
- an admin-controlled or multi-party approval step before a hash is final;
- an explicit claim-and-dispute process with a time window.
None is implemented in v1.

## 10. Milestones

Aligned with the six-day plan in the master prompt.

| Day | Target | Exit check |
|---|---|---|
| 1 | Repo setup, architecture (Phase 1), contract implementation starts | Contract compiles |
| 2 | Contract tests, Slither, security review, contract approval | All tests pass; Slither reviewed |
| 3 | Frontend foundation, wallet connection, SHA-256 hashing | Hash matches a reference value |
| 4 | Admin and issuer dashboards, public verification, chain integration | Each page works on a local or Sepolia node |
| 5 | Sepolia deploy, Etherscan verification, frontend connected, E2E test | Full demo flow passes on Sepolia |
| 6 | Docs, UI polish, diagrams, pitch deck, rehearsal, final submission | Submission checklist complete |
