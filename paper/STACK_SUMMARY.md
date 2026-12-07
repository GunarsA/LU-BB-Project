# Technology Stack Summary (Layers 1, 2 & 3)

**Project:** Blockchain Verification of Academic Credentials (Batch Merkle Anchoring & On-Chain Revocation)  
**Authors:** Gunārs Ābeltiņš, Ričards Bubišs, Megija Grīnberga, Katrīna Pūpola, Paulis Ratnieks  
**Course:** University of Latvia · DatZM029 Blockchain for Business (2026)

---

## Layer 1 — Protocol, Execution & Settlement Layer
- **Local Prototype Runtime:** **Foundry Anvil** (EVM Cancun, `chainId 31337`) orchestrated via **Docker Compose** (`ghcr.io/foundry-rs/foundry:stable`). Enables offline, deterministic execution and exact gas measurement on any teammate's machine with zero cloud hosting.
- **Evaluated Production Targets (Cost Model G7):**
  - *Permissioned Consortium EVM* (e.g., EBSI / Hyperledger Besu): zero per-tx fee; shared validator & governance OpEx.
  - *Public EVM L2 Rollup* (e.g., Base / Arbitrum): low per-cohort anchoring cost (< €0.05/batch sensitivity range) inheriting Ethereum L1 finality.
  - *Public Ethereum L1 / Sepolia Testnet*: standard EVM compatibility; higher gas fee sensitivity.

## Layer 2 — Smart Contracts, Governance & Cryptographic Batch Compression
- **Smart Contract Language & Testing:** **Solidity `0.8.24`** (zero external dependencies) tested with **Foundry Forge** (`forge-std`, 26 tests including cross-language Solidity–TypeScript Merkle parity).
- **Implemented Contracts:**
  - `ConsortiumMultiSig.sol` — Tier-0 `2-of-3` multi-signature consortium administrator governing national accreditation authorities and EU Data Act Art. 36 emergency write pause (while preserving read-only verification).
  - `CredentialRegistry.sol` — Tier-1 country-scoped national accreditation authorities (e.g., Latvia AIC, Lithuania SKVC), Tier-2 universities with stable `institutionId` and rotatable keys, `O(1)` batch Merkle root anchoring (~202,309 warm gas per cohort regardless of size), and append-only salted revocation (blocks suspended keys from revoking while preserving pre-suspension credentials).
  - `MerkleProofSHA256.sol` — Application-layer batch compression using EVM's built-in `sha256` precompile (`0x02`) with `0x00`/`0x01` domain separation, sorted sibling pairs, and unpaired-node promotion.

## Layer 3 — Client Application, Standards, Evaluation Baseline & Packaging
- **Shared Core Library (`@lu-bc/core`, TypeScript — Browser & Node 22):**
  - `viem` (typed ABI & `eth_call` client), `@noble/hashes` (SHA-256), `canonicalize` (RFC 8785 JCS), `zod` (W3C VC v2.0-aligned schema excluding personal identity codes), `pdf-lib` + `@pdf-lib/fontkit` + OFL **Noto Sans** TTF (Latvian diacritic diploma PDFs with embedded `credential.json`).
- **Zero-Backend Web Application (`apps/web`):**
  - **React 19 + Vite 6 + TypeScript** served by **Nginx (`nginx:1.27-alpine`)** on `http://localhost:5173` with `/rpc` reverse-proxying to Anvil.
  - Four tabs: Public Browser Verifier (JSON/PDF drag-and-drop, 4-step trace, tamper & offline demos), University Issuer Portal, Consortium & Authority Governance Portal, and Benchmarks Dashboard.
- **Non-Blockchain Comparison Baseline & Benchmarks (`scripts/benchmark`):**
  - **W3C Data Integrity `eddsa-jcs-2022`** (`@noble/curves` Ed25519 + `@scure/base` base58btc), **W3C Bitstring Status List v1.0** (`fflate`, 131,072 bits), plus a **Trusted Timestamp Authority (TSA)** variant.
  - Automated `G1–G7` benchmark runner (`tinybench` + `viem` Anvil snapshots) exporting CSV/JSON artifacts consumed directly by **Typst `0.13.1`** for the academic paper.
