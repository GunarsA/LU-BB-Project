# Blockchain Verification of Academic Credentials

> **University of Latvia · DatZM029 Blockchain for Business (2026)**  
> **Authors:** Gunārs Ābeltiņš, Ričards Bubišs, Megija Grīnberga, Katrīna Pūpola, Paulis Ratnieks

An empirical evaluation and zero-backend prototype comparing **domain-separated, salted SHA-256 batch Merkle anchoring with scoped on-chain revocation** against a non-blockchain **W3C `eddsa-jcs-2022` sealed-credential baseline** (with W3C Bitstring Status Lists v1.0, both without and with a Trusted Timestamp Authority).

Rather than proposing a replacement for European initiatives such as **Europass Digital Credentials (EDC)** or **EBSI**, this project evaluates whether cohort-level Merkle anchoring adds measurable value—in fixed cohort cost, key-compromise durability, and issuer-independent revocation uptime—to justify ledger governance and operating costs.

---

## Quick Start (One Command via Docker)

Requires only **Docker** (no local Foundry, Solidity, or Node installation needed):

```bash
docker compose up
```

This automatically:
1. Starts a local Foundry **Anvil** EVM node (`chainId 31337`) on port `8545`.
2. Deploys `ConsortiumMultiSig` (`2-of-3`) and `CredentialRegistry` via `DeployLocal.s.sol` and seeds Baltic demo authorities (`AIC - LV`, `SKVC - LT`) and universities (`University of Latvia`, `Riga Technical University`, `Vilnius University`).
3. Launches the zero-backend browser web application via Nginx at **http://localhost:5173** (with `/rpc` proxied to Anvil).

To stop and clean up containers:

```bash
docker compose down
```

---

## Key Features & Architecture

- **GDPR Privacy by Design (Off-Chain PII):** No student names, programmes, grades, or personal identity codes (`personas kods`) ever enter calldata or chain storage. Each W3C VC v2.0–aligned credential is serialized with RFC 8785 JCS and hashed off-chain with a **256-bit random salt** and `0x00`/`0x01` domain separation.
- **Portable Latvian PDFs + Embedded JSON:** Issued diplomas render with bundled OFL **Noto Sans** fonts (full Latvian diacritics `ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž`) and embed `credential.json` as an internal PDF attachment. Verifiers can drop either `.json` or `.pdf` into the browser.
- **Hierarchical Country-Scoped Governance (`Solidity 0.8.24`, Zero External Deps):**
  - **Tier 0 (`ConsortiumMultiSig.sol`):** `2-of-3` multi-sig governing national authorities and EU Data Act Art. 36 emergency write pause (read-only verification stays live while paused).
  - **Tier 1 (`CredentialRegistry.sol`):** Country-scoped accreditation authorities (`LV`, `LT`) enforced on-chain (`CountryScopeMismatch` blocks cross-border interference).
  - **Tier 2 (Universities):** Stable `institutionId` with rotatable keys (`K1 → K2`), `O(1)` cohort batch anchoring, and stolen-key protection (suspended keys are blocked from both anchoring and grief-revoking, while pre-suspension diplomas remain `Valid`).
- **Cross-Language Cryptographic Parity:** Shared golden test vectors (`test-vectors/merkle-v1.json`) verified continuously in Foundry (`MerkleParity.t.sol`) and Vitest (`crypto-merkle.test.ts`).
- **Executable Non-Blockchain Baselines:** Implements W3C Data Integrity `eddsa-jcs-2022` + W3C Bitstring Status List v1.0 (`131,072`-bit gzipped bitstring) + a Trusted Timestamp Authority (TSA) variant for fair head-to-head comparison.

---

## Live Demo Walkthrough (`http://localhost:5173`)

Use the top-bar **Demo Role Switcher** (no MetaMask setup required; optional EIP-1193 wallet connect is also included):

1. **Issue Cohort (Tab 2 — University Issuer Portal):** Switch role to *University of Latvia* → *Step A: Build Off-Chain Merkle Tree* → *Step B: Anchor Merkle Root On-Chain (1 Tx)* → download a graduate's `.pdf` or `.json`.
2. **Verify & Tamper (Tab 1 — Public Browser Verifier):** Drop the `.pdf` or `.json` → observe **Verified** (zero gas fee, 4-step trace) → click *Demo: Tamper Award Field* → **Tampered** → toggle *Simulate RPC Node Offline* → **NodeUnavailable**.
3. **Governance & Key Compromise (Tab 3 — Governance Portal):** Act as *AIC (LV)* → try suspending *Vilnius University (LT)* to trigger `CountryScopeMismatch` → suspend *University of Latvia* and re-verify an earlier diploma (remains **Verified** with a suspended-issuer flag).
4. **Measured Trade-Offs (Tab 4 — Benchmarks):** Explore the live charts and 11-scenario matrix loaded directly from `results/benchmarks/summary.json`.

---

## Reproducing Tests, Benchmarks & Documents

### Run All Automated Tests & Benchmarks (Docker)
```bash
docker compose run --rm foundry      # 26 Solidity & TS-parity tests + gas report
docker compose run --rm core-test    # 16 TS unit, PDF, baseline & Anvil integration tests
docker compose run --rm bench        # Regenerates all 9 CSV/JSON files in results/benchmarks/
```

### Key Measured Results (`results/benchmarks/`)
| Metric | Batch Merkle Anchored | Plain Baseline (`eddsa-jcs-2022`) | Baseline + TSA |
| :--- | :---: | :---: | :---: |
| **Issuance Gas (`N = 1,024`)** | `202,309` gas/batch (`197.6` gas/diploma) | `0` (off-chain) | `0` (off-chain) |
| **Single / Batch Revocation** | `57,990` gas (`26,324` gas/item at `k=50`) | Bit flip + re-sign list | Bit flip + re-sign list |
| **JSON Package Size (`N = 1,024`)** | `1,692 B` (`320 B` raw proof; `20.6 KB` PDF) | `1,120 B` (+ `895 B` status list) | `1,565 B` (+ `895 B` status list) |
| **Verify Latency (local lower bound)** | `0.035 ms` local / `0.61 ms` (`eth_call`) | `2.51 ms` (in-memory) | `3.54 ms` (in-memory) |
| **Survives Issuer Key Compromise (`S07`)** | Yes (pre-suspension flag) | No (`KeyCompromised`) | Yes (TSA timestamp) |
| **Survives Uni Server Outage (`S10`)** | Yes (shared ledger) | No (`StatusServerOffline`) | No (`StatusServerOffline`) |

### Rebuild Academic Paper, Slides & Stack PDF (Typst `0.13+`)
```bash
typst compile --root . --font-path packages/core/assets/fonts paper/paper.typ paper/build/paper.pdf
typst compile --root . --font-path packages/core/assets/fonts paper/slides.typ paper/build/slides.pdf
typst compile --root . --font-path packages/core/assets/fonts paper/stack.typ paper/build/stack.pdf
```

---

## Repository Structure

```text
lu-blockchain/
├── contracts/               # Zero-dependency Solidity 0.8.24 + Foundry tests & DeployLocal.s.sol
├── packages/core/           # Shared browser + Node TS crypto, Merkle, VC v2.0, PDF & baselines
├── apps/web/                # Zero-backend React 19 + Vite 6 browser SPA
├── scripts/
│   ├── cli/                 # CLI commands: issue, verify, revoke, pdf
│   └── benchmark/           # Automated G1–G7 benchmark suite (tinybench + viem snapshots)
├── test-vectors/            # Shared cross-language Merkle golden vectors (TS <-> Solidity)
├── results/benchmarks/      # Committed CSV & JSON benchmark outputs consumed by Typst & Web UI
├── paper/                   # Typst paper, 16:9 final slides, L1–L3 stack spec, 5 SVG diagrams & BibTeX
├── docker/                  # Node & Nginx multi-stage Dockerfiles
└── docker-compose.yml       # One-command local orchestration
```

## License

Academic course prototype created at the University of Latvia (DatZM029). Bundled Noto Sans fonts are licensed under the SIL Open Font License (OFL).
