#set document(
  title: "Technology Stack — Blockchain Verification of Academic Credentials",
  author: ("Gunārs Ābeltiņš", "Ričards Bubišs", "Megija Grīnberga", "Katrīna Pūpola", "Paulis Ratnieks"),
)

#set page(
  paper: "a4",
  margin: (x: 18mm, y: 17mm),
  numbering: "1 / 1",
  footer: context [
    #set text(size: 8.5pt, fill: rgb("#486581"))
    #grid(
      columns: (1fr, auto),
      [University of Latvia · DatZM029 Blockchain for Business · Technology Stack Specification],
      [Page #counter(page).display("1 / 1", both: true)],
    )
  ],
)

#set text(font: ("Noto Sans", "Segoe UI", "Arial"), size: 9.5pt, fill: rgb("#102a43"))
#set par(justify: true, leading: 0.58em)
#show table: set par(justify: false)
#set heading(numbering: "1.1")

#show heading.where(level: 1): it => {
  v(0.7em)
  block(
    width: 100%,
    below: 0.45em,
    stroke: (bottom: 1.2pt + rgb("#0f737a")),
    inset: (bottom: 3pt),
    text(size: 11.5pt, weight: "bold", fill: rgb("#143056"), it),
  )
}

#show heading.where(level: 2): it => {
  v(0.45em)
  text(size: 10pt, weight: "bold", fill: rgb("#0f737a"), it)
  v(0.2em)
}

#let pill(body, bg: rgb("#edf2f8"), fg: rgb("#143056")) = box(
  fill: bg,
  radius: 3pt,
  inset: (x: 5pt, y: 2pt),
  text(size: 8pt, weight: "bold", fill: fg, body),
)

// Header banner
#block(
  width: 100%,
  fill: rgb("#143056"),
  radius: 6pt,
  inset: (x: 14pt, y: 11pt),
  [
    #text(size: 14.5pt, weight: "bold", fill: white)[
      Technology Stack Specification (Layers 1, 2 & 3)
    ] \
    #v(2pt)
    #text(size: 9.5pt, fill: rgb("#d9e6f2"))[
      Blockchain Verification of Academic Credentials — Batch Merkle Anchoring & On-Chain Revocation
    ] \
    #v(4pt)
    #text(size: 8.5pt, fill: rgb("#a8c5e2"))[
      Gunārs Ābeltiņš, Ričards Bubišs, Megija Grīnberga, Katrīna Pūpola, Paulis Ratnieks · University of Latvia · DatZM029 (2026)
    ]
  ],
)

#v(4pt)

This document summarizes the Layer 1, Layer 2, and Layer 3 tools, protocols, and services implemented in our working prototype and evaluation harness. To evaluate whether batch Merkle anchoring adds sufficient value over existing European signed-credential architectures (Europass EDC, EBSI), our stack deliberately separates *off-chain credential privacy* from *on-chain trust anchors* and includes an executable non-blockchain baseline (`eddsa-jcs-2022` + W3C Bitstring Status List + TSA) for head-to-head measurement.

= Layer 1–3 Stack Overview

#table(
  columns: (13%, 27%, 60%),
  inset: 5.5pt,
  stroke: 0.6pt + rgb("#cbd5e1"),
  fill: (_, row) => if row == 0 { rgb("#edf2f8") } else if calc.odd(row) { white } else { rgb("#fafcfe") },
  align: left,
  [*Layer*], [*Tools / Protocols Used*], [*Role & Architectural Justification*],
  [#pill("Layer 1", bg: rgb("#e2e8f0")) \ Execution & Settlement],
  [*Foundry Anvil* (local EVM, `chainId 31337`, Cancun) via Docker; evaluated against *Ethereum L1*, *EVM L2 Rollups* (Base/Arbitrum), and *Consortium EVM* (EBSI/Besu)],
  [Deterministic, offline-reproducible EVM node for development, integration tests, and exact gas measurements. The same Solidity bytecode deploys unchanged to Sepolia, an L2 rollup, or a permissioned consortium EVM in production—avoiding vendor lock-in.],
  [#pill("Layer 2", bg: rgb("#e6f4f5"), fg: rgb("#0f737a")) \ Contracts & Batching],
  [*Solidity `0.8.24`* (zero external dependencies), *Foundry Forge* (`forge-std` tests), *Domain-Separated SHA-256 Merkle Batching* (`0x00`/`0x01`, sorted pairs)],
  [Three audited-style contracts: `ConsortiumMultiSig` (2-of-3 quorum), `CredentialRegistry` (country-scoped authorities, stable `institutionId`, key rotation, Data Act Art. 36 pause, salted revocation blocking suspended keys), and `MerkleProofSHA256` (EVM `0x02` precompile). Batching compresses an entire cohort into one ≈202k-gas transaction (≈198 gas/diploma at $N = 1,024$).],
  [#pill("Layer 3", bg: rgb("#e7f6ee"), fg: rgb("#146c43")) \ Client App & Standards],
  [*TypeScript* (`@lu-bc/core`), *React 19 + Vite 6*, *viem*, `@noble/hashes`, `canonicalize` (RFC 8785 JCS), `zod`, `pdf-lib` + *Noto Sans* (OFL), *Nginx* `/rpc` proxy, *Docker Compose*],
  [Zero-backend client-side architecture: credential canonicalization, 256-bit salting, Merkle proof construction, Latvian-diacritic PDF rendering (embedding `credential.json`), and zero-gas `eth_call` verification run completely in the user's browser. One-command `docker compose up` starts the full local demo on `localhost:5173`.],
  [#pill("Baseline", bg: rgb("#fff6e5"), fg: rgb("#9a5b00")) \ Evaluation & Paper],
  [*W3C Data Integrity `eddsa-jcs-2022`* (`@noble/curves`, `@scure/base`), *W3C Bitstring Status List v1.0* (`fflate`, 131,072 bits), *TSA Variant*, *Vitest*, *tinybench*, *Typst `0.13.1`*],
  [Provides an apples-to-apples non-blockchain sealed-credential baseline hashing identical RFC 8785 canonical bytes, plus a Trusted Timestamp Authority (TSA) variant to evaluate key-compromise resilience honestly. Benchmark CSVs flow directly into the Typst academic paper.],
)

#pagebreak()

= System Architecture & Off-Chain Privacy Boundary

Figure 1 maps every implemented component across Layers 1–3 and highlights the off-chain GDPR privacy boundary: no graduate names, study programmes, grades, or personal identity codes (`personas kods`) ever enter smart-contract calldata or ledger storage.

#v(4pt)
#figure(
  image("diagrams/fig3_architecture_trust.svg", width: 100%),
  caption: [Layer 1–3 technology stack, smart-contract responsibilities, and off-chain GDPR privacy boundary.],
)
#v(4pt)

= Key Engineering Decisions & Rationale

1. *EVM + Foundry over Hyperledger Fabric:* Prior DatZM029 diploma prototypes built on Hyperledger Fabric reported significant operational overhead (MSP certificate setup, channel genesis blocks, chaincode lifecycle packaging) and noted that EVM tooling is simpler to develop and reproduce. Standard EVM + Foundry delivers instant deterministic tests (26 Solidity tests in $< 100$ ms), exact gas accounting, and compatibility with both public L2s and EBSI-style permissioned EVM networks.
2. *Zero-Dependency Contracts & Cross-Language Parity:* OpenZeppelin's `MerkleProof` uses `keccak256` without domain separation, whereas our privacy threat model requires domain-separated `SHA-256` (`0x00` leaf / `0x01` internal node) and custom country-scoped RBAC. Writing three concise, zero-dependency Solidity contracts keeps the trusted computing base auditable; byte-for-byte parity with TypeScript is continuously verified via shared golden vectors (`test-vectors/merkle-v1.json`) in `MerkleParity.t.sol`.
3. *Zero-Backend Client Verification:* Eliminating a centralized web backend removes a single point of failure and proves that verification genuinely requires only a static browser app and a public `eth_call` RPC endpoint. Nginx proxies `/rpc` to the local Anvil container so anyone can reproduce the complete stack offline with `docker compose up`.
4. *Honest Evaluation Baseline:* Including both plain `eddsa-jcs-2022` + Bitstring Status List and a TSA-timestamped variant ensures our paper tests whether batch Merkle anchoring actually justifies its governance and operating costs.
