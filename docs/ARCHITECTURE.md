# Architecture

## 1. System overview

```mermaid
flowchart LR
    subgraph Browser
        UI[Next.js UI]
        HASH[Web Crypto SHA-256]
        WAGMI[wagmi / viem]
    end
    subgraph Ethereum Sepolia
        REG[CertificateRegistry]
    end
    Wallet[MetaMask / WalletConnect]
    RPC[Public RPC]

    UI --> HASH
    UI --> WAGMI
    WAGMI -- read: verify, events --> RPC
    WAGMI -- write: addIssuer, issue, revoke --> Wallet
    Wallet --> REG
    RPC --> REG
```

The certificate file never leaves the browser. Only its 32-byte hash goes on-chain.

## 2. Smart contract

| Item | Decision |
|---|---|
| Interface | `contracts/contracts/ICertificateRegistry.sol` (already drafted) |
| Implementation | `contracts/contracts/CertificateRegistry.sol` (Phase 2) |
| Admin model | Single admin set in constructor. Custom `NotAdmin` error, not OpenZeppelin `Ownable`, so the required error names match the spec. |
| Libraries | OpenZeppelin is not needed for core logic. Used only if a standard helper is clearly simpler. Decided in Phase 2. |
| Reentrancy | No external calls, so no guard. Documented in SECURITY.md. |
| Upgradeability | None. Immutable deployment. Stated as a limitation. |
| Solidity | Pragma `^0.8.24`; compiled with `solc` exactly `0.8.24` (`hardhat.config.js` + pinned `package.json`) |

### Contract interaction

```mermaid
sequenceDiagram
    participant A as Admin
    participant I as Issuer
    participant R as Registry
    participant V as Verifier

    A->>R: addIssuer(issuer)
    R-->>A: IssuerAdded
    I->>R: issue(hash)
    R-->>I: CertificateIssued
    V->>R: verify(hash) [view]
    R-->>V: Valid, issuer, issuedAt, 0
    I->>R: revoke(hash)
    R-->>I: CertificateRevoked
    V->>R: verify(hash) [view]
    R-->>V: Revoked, issuer, issuedAt, revokedAt
```

### Certificate verification sequence

```mermaid
sequenceDiagram
    participant U as Verifier (browser)
    participant H as Web Crypto
    participant R as Registry (via RPC)

    U->>H: select PDF, read exact bytes
    H-->>U: SHA-256 as bytes32
    U->>R: verify(hash)
    alt hash unknown
        R-->>U: NotFound
    else issued, not revoked
        R-->>U: Valid + issuer + issuedAt
    else revoked
        R-->>U: Revoked + issuer + issuedAt + revokedAt
    end
```

## 3. Data flow

```mermaid
flowchart TD
    F[Original PDF bytes] -->|SHA-256 in browser| H[bytes32 hash]
    H -->|issue / verify| C[(On-chain mapping)]
    F -.never uploaded.-> X((not stored))
    P[Personal data] -.stays off-chain.-> X
    C -->|CertificateIssued / Revoked logs| E[Frontend event history]
```

## 4. Frontend architecture

Planned stack: Next.js (App Router), TypeScript, Tailwind CSS, wagmi, viem, RainbowKit, TanStack Query (a wagmi dependency), Lucide React, Framer Motion.

**Implemented stack (deviation, recorded in Phase 8).** Next.js 16 App Router, TypeScript (strict), Tailwind CSS 4, viem 2 only. wagmi, RainbowKit, TanStack Query, Lucide React and Framer Motion were not installed. Reason: wagmi 2.x pulled in WalletConnect, Reown AppKit and other connector packages, which produced 19 high and 7 moderate advisories in the production tree. The UI does not need the animation or icon libraries for v1. Wallet access uses the injected EIP-1193 provider (`window.ethereum`), and the browser wallet signs. WalletConnect is not supported in v1.

### Routes

| Route | Purpose | Wallet needed |
|---|---|---|
| `/` | Landing page | No |
| `/verify` | Public verification (file + manual hash) | No |
| `/issuer` | Issue, list, and revoke own certificates | Yes, issuer only |
| `/admin` | Add and remove issuers, issuer list, tx history | Yes, admin only |
| `/how-it-works` | Explainer with diagrams | No |
| `/about` | Project information | No |

### Folder layout

```
frontend/
├── app/
│   ├── layout.tsx
│   ├── page.tsx                 # landing
│   ├── verify/page.tsx
│   ├── issuer/page.tsx
│   ├── admin/page.tsx
│   ├── how-it-works/page.tsx
│   └── about/page.tsx
├── components/
│   ├── ui/                      # buttons, cards, badges, skeletons, toasts
│   ├── wallet/                  # connect button, network guard
│   ├── verification/            # dropzone, result card (Valid/Revoked/NotFound)
│   ├── issuer/                  # upload form, certificate table
│   ├── admin/                   # issuer form, issuer table
│   └── tx/                      # transaction progress and status
├── hooks/
│   ├── useRole.ts               # isAdmin / isIssuer checks
│   ├── useVerifyCertificate.ts  # read-only verify()
│   ├── useRegistryWrite.ts      # issue / revoke / addIssuer / removeIssuer
│   └── useEventHistory.ts       # paged log reads
├── lib/
│   ├── hash.ts                  # SHA-256 of exact bytes
│   ├── chain.ts                 # Sepolia config, explorer links
│   ├── contract.ts              # address + ABI
│   ├── abi/CertificateRegistry.json
│   ├── errors.ts                # custom error -> readable message
│   └── format.ts
└── public/
```

### Frontend rules

- Public verification uses only read calls. It must work with no wallet and no injected provider.
- Admin and issuer pages check the role on-chain before showing any action. A UI check is never the only gate. The contract enforces the real rule.
- Contract address and chain ID come from environment variables. Nothing is hardcoded.
- Event history reads logs in bounded block ranges from the deployment block. The UI says it is a view of chain logs.

## 5. Environment variables

Values are never committed. Only the `.env.example` files are in Git.

| Variable | Where | Purpose | Secret? |
|---|---|---|---|
| `SEPOLIA_RPC_URL` | contracts | RPC for deploy and tests | Yes (API key inside URL) |
| `DEPLOYER_PRIVATE_KEY` | contracts | Deployer / admin key, local only | Yes, never commit |
| `ETHERSCAN_API_KEY` | contracts | Contract verification | Yes |
| `NEXT_PUBLIC_CONTRACT_ADDRESS` | frontend | Deployed registry address | No |
| `NEXT_PUBLIC_CHAIN_ID` | frontend | `11155111` (Sepolia) | No |
| `NEXT_PUBLIC_RPC_URL` | frontend | Public read RPC | Treat as public |
| `NEXT_PUBLIC_DEPLOY_BLOCK` | frontend | Start block for event history | No |

Anything prefixed `NEXT_PUBLIC_` ends up in the browser bundle. It must never hold a secret.

## 6. Tooling decisions (to confirm in Phase 2)

| Area | Choice | Note |
|---|---|---|
| Contract framework | Hardhat 2.30.0 with toolbox 5.0.0 | Chosen in Phase 2 after checking the Hardhat 3 migration cost. Hardhat 3 is not adopted (SECURITY.md section 2.5). Slither works with Hardhat projects. |
| Solidity compiler | `solc` 0.8.24, pinned exactly | Offline compile through the `solc` npm package (see SECURITY.md section 2.6) |
| Dependency overrides | lodash, serialize-javascript, tmp, ws (scoped to ethers) | Compatibility assessed in SECURITY.md section 2.3 |
| Test library | Chai (via Hardhat toolbox) | Named in the prompt |
| Coverage | `solidity-coverage` | Real numbers only |
| Static analysis | Slither | Installed in Phase 2 security step |
| Node | v22 is available in the workspace | Check each package's engine requirement |
| Wallet UI | Injected browser wallet (EIP-1193), no wallet library | RainbowKit dropped to avoid its connector dependency tree; see section 4 |

## 7. Risks

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| R1 | Single admin key is a single point of failure | High | Document it. Use a dedicated test wallet. Admin transfer is a stated future item. |
| R2 | Deployer private key leaks | High | Local `.env` only, `.gitignore` covers it, never shared in chat |
| R3 | Public RPC limits block-range log queries | Medium | Chunked log reads from deploy block; show a retry state |
| R4 | Sepolia test ETH runs out near demo day | Medium | Fund the deployer and admin wallets early |
| R5 | Dependency version mismatch (wagmi, viem, RainbowKit, Next.js, Hardhat) | Medium | Check compatibility before install; pin versions; record in SECURITY.md or DEPLOYMENT.md |
| R6 | Hash mismatch from file handling (e.g. reading text instead of bytes) | High | Hash `ArrayBuffer` only; a unit test with a known vector |
| R7 | 6-day timeline is tight | High | Strict phase exit checks. Cut the QR feature first. |
| R8 | GitHub commit history must show all 6 members | High (submission rule) | Each member commits from their own GitHub account; confirm usernames before starting |
| R9 | Slither warnings not explained | Medium (rubric) | Each finding gets a written decision |
| R10 | Frontend-only status displayed as truth | High | Status always comes from `verify()`; tested |
| R11 | Issuer squatting: first registration wins (SECURITY.md SR-01) | Medium | Team decision before production; UI shows issuer address |
| R12 | `Valid` mistaken for "authentic" or "current issuer" (SR-02) | Medium | UI wording rules in SPEC.md section 9A; show `isIssuer` separately |
| R13 | Irreversible revocation by removed or compromised issuer (SR-03) | Medium | Protect issuer keys; accepted per D1 and D4 |
| R14 | Admin key is also an issuer key (SR-05) | Low | Deployment prerequisite P2 in SECURITY.md section 5 |

## 8. Out of scope (v1)

Student accounts, payments, tokens or NFTs, on-chain PDF storage, personal data display, admin transfer, upgradeable proxies, multi-sig admin, IPFS (optional future), QR codes (only if time allows).
