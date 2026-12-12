// =============================================================================
// DatZM029 Blockchain for Business — Final Presentation Slides (16:9)
// Compile from repository root:
//   typst compile --root . --font-path packages/core/assets/fonts paper/slides.typ paper/build/slides.pdf
// =============================================================================

#let navy = rgb("#143056")
#let teal = rgb("#0f737a")
#let slate = rgb("#52687e")
#let ink = rgb("#1e293b")
#let canvas = rgb("#f8fafc")
#let border = rgb("#dce4ee")
#let tint-navy = rgb("#eef3f9")
#let tint-teal = rgb("#eaf6f7")
#let tint-green = rgb("#ecf8f2")
#let tint-amber = rgb("#fff8ea")

#let gas-issuance = csv("../results/benchmarks/gas_issuance.csv").slice(1)
#let sizes-data = csv("../results/benchmarks/sizes.csv").slice(1)
#let scenarios-data = csv("../results/benchmarks/scenarios.csv").slice(1)
#let cost-data = csv("../results/benchmarks/cost_model.csv").slice(1)

#set document(
  title: "Blockchain Verification of Academic Credentials — Final Presentation",
  author: (
    "Gunārs Ābeltiņš",
    "Ričards Bubišs",
    "Megija Grīnberga",
    "Katrīna Pūpola",
    "Paulis Ratnieks",
  ),
)

#set page(
  width: 254mm,
  height: 142.875mm, // 16:9 widescreen
  margin: 0mm,
  fill: canvas,
)

#set text(font: ("Noto Sans", "Segoe UI", "Arial"), size: 11pt, fill: ink)
#set par(leading: 0.72em, spacing: 0.75em)
#set list(spacing: 0.85em, body-indent: 6pt)
#set enum(spacing: 0.75em, body-indent: 6pt)

#show table: set par(justify: false, leading: 0.58em)
#show table: set text(size: 9.2pt)
#set table(
  inset: (x: 7pt, y: 5.5pt),
  stroke: (_, y) => (
    top: if y == 0 { 1.1pt + navy } else if y == 1 { 0.8pt + teal } else { 0.45pt + border },
    bottom: 0.45pt + border,
    left: none,
    right: none,
  ),
)

#show raw.where(block: false): box.with(
  fill: rgb("#edf2f7"),
  inset: (x: 3.5pt, y: 0pt),
  outset: (y: 2pt),
  radius: 2.5pt,
)

#let fmt-status(s) = {
  if s == "Reverted(UnauthorizedIssuer)" [Reverted (`Unauthorized`)]
  else if s == "Reverted(ForbiddenBatchAccess)" [Reverted (`ForbiddenBatch`)]
  else if s == "Reverted(InstitutionSuspended)" [Reverted (`Suspended`)]
  else if s == "Verified(IssuerSuspendedFlag)" [Verified (suspended flag)]
  else if s == "IsolatedByIssuerEndpoint" [Isolated by endpoint]
  else if s == "DependsOnServerAccessControl" [Server ACL dependent]
  else if s == "StatusServerOffline" [Status server offline]
  else if s == "NodeUnavailable" [Node unavailable]
  else if s == "InvalidSignature" [Invalid signature]
  else if s == "IssuerMismatch" [Issuer mismatch]
  else if s == "UnknownIssuer" [Unknown issuer]
  else if s == "KeyCompromised" [Key compromised]
  else [#s]
}

#let slide(title, tag: none, body) = {
  pagebreak(weak: true)
  stack(
    dir: ttb,
    spacing: 0mm,
    // Header (19mm)
    block(
      width: 100%,
      height: 19mm,
      fill: navy,
      inset: (x: 16mm, y: 4mm),
      align(horizon)[
        #grid(
          columns: (1fr, auto),
          align: (left + horizon, right + horizon),
          [#text(size: 16pt, weight: "bold", fill: white, title)],
          if tag != none [
            #box(
              fill: rgb("#1f4473"),
              radius: 99pt,
              inset: (x: 9pt, y: 3.5pt),
              text(size: 8.5pt, weight: "semibold", fill: rgb("#cfe4f7"), tag),
            )
          ],
        )
      ],
    ),
    // Accent rule (1.2mm)
    rect(width: 100%, height: 1.2mm, fill: teal),
    // Airy Content Region (113.675mm)
    block(
      width: 100%,
      height: 113.675mm,
      inset: (x: 16mm, y: 8mm),
      clip: true,
      body,
    ),
    // Clean Footer (9mm)
    block(
      width: 100%,
      height: 9mm,
      inset: (x: 16mm, y: 2mm),
      context [
        #set text(size: 8.4pt, fill: slate)
        #grid(
          columns: (1fr, auto),
          [Blockchain Verification of Academic Credentials · University of Latvia · DatZM029],
          [#counter(page).display("1 / 1", both: true)],
        )
      ],
    ),
  )
}

#let card(title: none, accent: teal, fill-color: white, body) = block(
  width: 100%,
  fill: fill-color,
  stroke: (top: 2.5pt + accent, rest: 0.6pt + border),
  radius: 7pt,
  inset: (x: 12pt, y: 11pt),
  [
    #if title != none {
      text(size: 10.5pt, weight: "bold", fill: navy, title)
      v(5pt)
    }
    #body
  ],
)

#let takeaway(body) = block(
  width: 100%,
  fill: tint-teal,
  stroke: (left: 3.5pt + teal, rest: 0.5pt + rgb("#c3e4e6")),
  radius: 6pt,
  inset: (x: 12pt, y: 8pt),
  text(size: 10.2pt, weight: "semibold", fill: navy, body),
)

#let kpi(label, val, sub) = block(
  width: 100%,
  fill: white,
  stroke: (top: 3pt + teal, rest: 0.6pt + border),
  radius: 7pt,
  inset: (x: 11pt, y: 9pt),
  [
    #text(size: 7.8pt, weight: "bold", fill: slate, tracking: 0.4pt, upper(label)) \
    #v(3pt)
    #text(size: 16pt, weight: "bold", fill: navy, val) \
    #v(2pt)
    #text(size: 8.2pt, fill: slate, sub)
  ],
)

// =============================================================================
// SLIDE 1: TITLE SLIDE
// =============================================================================
#block(
  width: 100%,
  height: 100%,
  fill: white,
  inset: 0mm,
  [
    #rect(width: 100%, height: 11mm, fill: navy)
    #rect(width: 100%, height: 1.8mm, fill: teal)
    #pad(x: 20mm, top: 21mm)[
      #box(
        fill: tint-teal,
        radius: 99pt,
        inset: (x: 10pt, y: 4pt),
        text(size: 9pt, weight: "bold", fill: teal, tracking: 0.6pt)[
          UNIVERSITY OF LATVIA · DATZM029 · FINAL PRESENTATION
        ],
      )
      #v(12pt)
      #text(size: 28pt, weight: "bold", fill: navy)[
        Blockchain Verification of \ Academic Credentials
      ]
      #v(8pt)
      #text(size: 13.5pt, fill: slate)[
        Empirical Evaluation of Batch Merkle Anchoring & On-Chain Revocation \ compared against a Sealed-Credential Baseline
      ]
      #v(16pt)
      #line(length: 100%, stroke: 1.2pt + border)
      #v(13pt)
      #text(size: 12pt, weight: "semibold", fill: ink)[
        Gunārs Ābeltiņš · Ričards Bubišs · Megija Grīnberga · Katrīna Pūpola · Paulis Ratnieks
      ]
      #v(6pt)
      #text(size: 9.8pt, fill: slate)[
        December 2026 · Reproducible Local Prototype (`docker compose up` → `localhost:5173`)
      ]
    ]
  ],
)

// =============================================================================
// SLIDE 2: CONTEXT FIRST & EVIDENCED PROBLEM
// =============================================================================
#slide("European Context First & Evidenced Problem", tag: "Motivation")[
  #grid(
    columns: (1fr, 1fr),
    gutter: 10mm,
    card(title: "1. Existing European Initiatives", accent: navy)[
      - *Europass EDC:* Digitally sealed diplomas with EU statutory legal status (no blockchain).
      - *EBSI / EUROPEUM-EDIC:* EU-backed blockchain trust registries + W3C Verifiable Credentials.
      - *eIDAS 2 & EU–Japan Pilot (July 2026):* Cross-border wallet + e-seal verification is already proven.
      #v(4pt)
      #text(size: 9.5pt, fill: slate)[*Our angle:* Compatibility & empirical evaluation—not a competing system.]
    ],
    card(title: "2. Real-World Verification Bottleneck", accent: teal)[
      - *Latvia (AIC):* EUR 54.60 fee; 1–4 month statutory window (*8 months* reported); 27 → 14,000+ cases.
      - *Degree Fraud (HEDD):* ≈5% false claims; >230 bogus providers; only ≈20% of employers verify.
      - *Narrowed Target Users:* Legally mandated checks—*admissions, AIC, regulated professions & visas*.
    ],
  )
  #v(10pt)
  #takeaway[Evaluation Question: Does batch Merkle anchoring + on-chain revocation add enough measurable value over sealed credentials to justify running a ledger?]
]

// =============================================================================
// SLIDE 3: RESPONSE TO MID-TERM FEEDBACK
// =============================================================================
#slide("How Mid-Term Feedback Shaped the Prototype", tag: "Design Changes")[
  #block(fill: white, radius: 7pt, stroke: 0.6pt + border, inset: 10pt, width: 100%, [
    #table(
      columns: (25%, 47%, 28%),
      fill: (_, r) => if r == 0 { tint-navy } else if calc.odd(r) { white } else { rgb("#fafcfe") },
      [*Mid-Term Critique*], [*Implemented Engineering Change*], [*Verification Proof*],
      [*Hash pre-image brute force*],
      [256-bit random salt per diploma, `0x00`/`0x01` domain separation, personal identity code removed, salted revocations.],
      [`MerkleParity.t.sol` + `zod` strict schema],
      [*Issuer governance model*],
      [Tier-0 `2-of-3` Multi-Sig + Tier-1 country-scoped authorities (`AIC - LV`, `SKVC - LT`); suspended keys blocked from revoking.],
      [26 Foundry Solidity tests],
      [*Difference vs. Europass / EBSI*],
      [Evaluated head-to-head against executable W3C `eddsa-jcs-2022` + Bitstring Status List + Trusted Timestamp (TSA).],
      [G1–G7 Docker benchmark suite],
      [*Problem evidence & scope*],
      [Added AIC fee/delay stats & narrowed focus to formal legally mandated verification contexts.],
      [Paper Sections 1 & 2],
    )
  ])
]

// =============================================================================
// SLIDE 4: BUSINESS PROCESS & THEORETICAL LENS
// =============================================================================
#slide("Business Process Redesign & Theory Lens", tag: "BPM & Theory")[
  #grid(
    columns: (1.72fr, 1fr),
    gutter: 6mm,
    align: (center + horizon, horizon),
    block(fill: white, radius: 7pt, stroke: 0.6pt + border, inset: 5pt, width: 100%, [
      #image("diagrams/fig1_bpmn_as_is_to_be.svg", width: 100%)
    ]),
    stack(
      dir: ttb,
      spacing: 7pt,
      card(title: "Dumas (2018) & Weske (2019)", accent: navy)[
        #text(size: 9.2pt)[High structuring, low current automation → automated zero-gas browser verification.]
      ],
      card(title: "Venkatraman (1994)", accent: teal)[
        #text(size: 9.2pt)[Level 3 Process → Level 4 Network Redesign (institutional governance is the true bottleneck).]
      ],
      card(title: "Lumineau (2020) & Mik (2017)", accent: rgb("#9a5b00"))[
        #text(size: 9.2pt)[Code cannot catch false issuer claims or replace off-chain eID/passport checks.]
      ],
    ),
  )
]

// =============================================================================
// SLIDE 5: ARCHITECTURE & LAYER 1-3 STACK
// =============================================================================
#slide("Zero-Backend L1–L3 Architecture & Privacy Boundary", tag: "Architecture")[
  #block(fill: white, radius: 7pt, stroke: 0.6pt + border, inset: (x: 8pt, y: 6pt), width: 100%, [
    #align(center)[#image("diagrams/fig3_architecture_trust.svg", height: 78mm)]
  ])
  #v(6pt)
  #takeaway[Zero backend server · Zero graduate PII on-chain · Single `docker compose up` runs the complete stack offline.]
]

// =============================================================================
// SLIDE 6: CRYPTOGRAPHIC MERKLE DESIGN (DEDICATED CLEAN SLIDE)
// =============================================================================
#slide("Domain-Separated Salted SHA-256 Merkle Batching", tag: "Cryptography")[
  #block(fill: white, radius: 7pt, stroke: 0.6pt + border, inset: (x: 10pt, y: 7pt), width: 100%, [
    #align(center)[#image("diagrams/fig4_merkle_domain_sep.svg", height: 78mm)]
  ])
  #v(6pt)
  #takeaway[Byte-for-byte Solidity–TypeScript parity verified across UTF-8 Latvian names & odd batch sizes via `MerkleParity.t.sol`.]
]

// =============================================================================
// SLIDE 7: GOVERNANCE & STOLEN-KEY SAFEGUARDS (2x2 FRIENDLY CARDS)
// =============================================================================
#slide("Governance, Key Lifecycle & Regulatory Safeguards", tag: "Security")[
  #grid(
    columns: (1fr, 1fr),
    rows: (auto, auto),
    gutter: 8mm,
    card(title: "1. Country-Scoped Hierarchy", accent: navy)[
      Tier-0 `2-of-3` Multi-Sig registers national bodies (`AIC - LV`, `SKVC - LT`). Each body manages *only* its own country (`CountryScopeMismatch` enforced on-chain).
    ],
    card(title: "2. Stolen-Key Protection", accent: teal)[
      Suspending a university blocks *both* new batches and key-initiated revocations (no mass-revocation griefing), while earlier alumni diplomas stay *Valid*.
    ],
    card(title: "3. Stable ID & Anti-Impersonation", accent: navy)[
      Rotating `K1 → K2` preserves historical batch ownership via `institutionId`. Verifiers bind `issuer.id` URN to the on-chain anchor to catch impersonation.
    ],
    card(title: "4. EU Data Act Art. 36 & Latvian PDFs", accent: teal)[
      Multi-sig write pause halts mutations during incidents while keeping zero-gas reads live. Noto Sans PDFs embed `credential.json` with full Latvian diacritics.
    ],
  )
]

// =============================================================================
// SLIDE 8: LIVE DEMO SCRIPT
// =============================================================================
#slide("Live Demo Walkthrough (Local Docker)", tag: "http://localhost:5173")[
  #grid(
    columns: (1fr, 1fr),
    gutter: 10mm,
    card(title: "Part 1 · Issuance & Verification (2 min)", accent: navy)[
      1. *Issuer (`LU`):* Build synthetic Latvian cohort ($N=16$) → anchor Merkle root in *1 tx* (0 PII on-chain).
      2. *PDF Export:* Download Noto Sans diploma PDF with embedded `credential.json`.
      3. *Browser Verifier:* Drop `.pdf` → *Verified* in ≈0.61 ms (0 tx fee).
      4. *Tamper & Offline:* 1-click *Tamper Award* → *Tampered*; toggle *Node Offline* → *NodeUnavailable*.
    ],
    card(title: "Part 2 · Governance & Stolen Key (2 min)", accent: teal)[
      5. *Country Scope (`AIC - LV`):* Try suspending *Vilnius University (LT)* → reverts with `CountryScopeMismatch`.
      6. *Stolen-Key Suspension:* Suspend *LU* → key blocked from issuing & revoking; alumni diploma *still Verifies*.
      7. *Data Act Pause (`Signer 0 + 1`):* Pass 2-of-3 write pause while read verification stays online.
    ],
  )
  #v(10pt)
  #takeaway[100% reproducible offline: `docker compose up` + `foundry` (26 tests) + `core-test` (16 tests) + `bench` (G1–G7).]
]

// =============================================================================
// SLIDE 9: PROTOTYPE INTERFACE CAPTURES
// =============================================================================
#slide("Prototype Interface Captures (Live Stack)", tag: "Screenshots")[
  #grid(
    columns: (1fr, 1fr),
    gutter: 8mm,
    block(fill: white, radius: 7pt, stroke: 0.6pt + border, inset: 7pt, [
      #image("screenshots/ui_verifier_verified.png", width: 100%)
      #v(5pt)
      #align(center)[#text(size: 8.8pt, fill: slate)[*A.* Browser Verifier — *Verified* (0 gas fee, 4-step trace, GDPR no personal code)]]
    ]),
    block(fill: white, radius: 7pt, stroke: 0.6pt + border, inset: 7pt, [
      #image("screenshots/ui_governance_scope.png", width: 100%)
      #v(5pt)
      #align(center)[#text(size: 8.8pt, fill: slate)[*B.* Governance — `AIC (LV)` blocked from suspending `VU (LT)` (`CountryScopeMismatch`)]]
    ]),
  )
]

// =============================================================================
// SLIDE 10: BENCHMARK RESULTS I — GAS AMORTIZATION
// =============================================================================
#slide("Results I: O(1) Cohort Gas Amortization", tag: "Benchmarks G1–G3")[
  #grid(
    columns: (1fr, 1fr, 1fr, 1fr),
    gutter: 6mm,
    kpi("Batch Anchor Gas", "202,309", "Constant warm median (N=1..4,096)"),
    kpi("Per Diploma (1,024)", "197.6 gas", "49.4 gas/diploma at N=4,096"),
    kpi("Batch Revoke (k=50)", "26,324 gas", "54.6% cheaper vs 57,990 single"),
    kpi("Verify eth_call", "0 wei fee", "57,595 local EVM gas (depth 10)"),
  )
  #v(8pt)
  #grid(
    columns: (1.08fr, 1fr),
    gutter: 7mm,
    block(fill: white, radius: 7pt, stroke: 0.6pt + border, inset: 8pt, width: 100%, [
      #table(
        columns: (18%, 16%, 22%, 22%, 22%),
        fill: (_, r) => if r == 0 { tint-navy } else if calc.odd(r) { white } else { rgb("#fafcfe") },
        align: (right, right, right, right, right),
        [*Cohort $N$*], [*Depth*], [*Cold 1st*], [*Warm Med*], [*Warm / Dip.*],
        ..gas-issuance.map(r => (r.at(0), r.at(1), r.at(2), r.at(3), r.at(7))).flatten(),
      )
    ]),
    card(title: "Amortized Gas / Diploma (Log Scale · >4,000× Drop)", accent: navy)[
      #v(2pt)
      #set text(size: 8.6pt)
      #grid(
        columns: (46pt, 1fr, 78pt),
        row-gutter: 8.5pt,
        column-gutter: 7pt,
        align: (right + horizon, left + horizon, left + horizon),
        ..gas-issuance.map(r => {
          let n = r.at(0)
          let g = float(r.at(7))
          let pct = calc.max(6%, (calc.log(g, base: 10) / calc.log(210000, base: 10)) * 100%)
          (
            [*N = #n*],
            rect(width: pct, height: 11pt, radius: 2.5pt, fill: if n == "1024" or n == "4096" { teal } else { navy }),
            [#text(fill: slate, weight: if n == "1024" { "bold" } else { "regular" })[#r.at(7) gas]],
          )
        }).flatten(),
      )
    ],
  )
]

// =============================================================================
// SLIDE 11: BENCHMARK RESULTS II — SIZES & LATENCY
// =============================================================================
#slide("Results II: Measured Sizes & Latency", tag: "Benchmarks G4–G5")[
  #grid(
    columns: (1.25fr, 1fr),
    gutter: 8mm,
    card(title: "Measured Sizes (Replaces Mid-Term Estimates)", accent: navy)[
      #table(
        columns: (18%, 16%, 22%, 22%, 22%),
        fill: (_, r) => if r == 0 { tint-navy } else if calc.odd(r) { white } else { rgb("#fafcfe") },
        align: (right, right, right, right, right),
        [*$N$*], [*Raw (B)*], [*JSON (B)*], [*PDF (KB)*], [*vs Base*],
        ..sizes-data.filter(r => r.at(0) in ("1", "16", "256", "1024", "65536")).map(r => {
          let pdf-kb = str(calc.round(float(r.at(4)) / 1000, digits: 1))
          let pdf-fmt = if pdf-kb.contains(".") { pdf-kb } else { pdf-kb + ".0" }
          let delta = int(r.at(3)) - int(r.at(5))
          let delta-fmt = if delta > 0 { "+" + str(delta) + " B" } else { "−" + str(calc.abs(delta)) + " B" }
          (
            r.at(0),
            r.at(2),
            r.at(3),
            pdf-fmt,
            delta-fmt,
          )
        }).flatten(),
      )
      #v(4pt)
      #text(size: 8.5pt, fill: slate)[Plain `eddsa`: *1,120 B* · `+TSA`: *1,565 B* · W3C 131k-bit Status List: *895 B* sparse.]
    ],
    card(title: "Measured Latency (Local Lower Bound)", accent: teal)[
      - *Build 1,024-diploma cohort:* *32.4 ms* median.
      - *Verifier local SHA-256 + root:* *0.035 ms* (35 μs).
      - *Full anchored verify (`eth_call`):* *0.61 ms* (local Anvil).
      - *Baseline verify (in-memory):* *2.51 ms* (*3.54 ms* w/ TSA).
      #v(6pt)
      #block(fill: tint-green, radius: 5pt, inset: 8pt, width: 100%, [
        #text(size: 9.2pt, weight: "semibold", fill: navy)[≈$10^6times$ faster than multi-month manual AIC checks.]
      ])
    ],
  )
]

// =============================================================================
// SLIDE 12: BENCHMARK RESULTS III — WHERE ARCHITECTURES DIVERGE (G6)
// =============================================================================
#slide("Results III: Security & Operational Trade-Offs", tag: "11 / 11 Asserted")[
  #block(fill: tint-green, radius: 6pt, stroke: 0.5pt + rgb("#b7e4cc"), inset: (x: 11pt, y: 6pt), width: 100%, [
    #text(size: 9.4pt, fill: navy)[*Baseline Parity (`S01–S06`):* All three systems identically verify valid diplomas and catch tampering, revocation, unknown issuers, impersonation, and cross-institution revocation.]
  ])
  #v(8pt)
  #block(fill: white, radius: 7pt, stroke: 0.6pt + border, inset: 8pt, width: 100%, [
    #table(
      columns: (7%, 35%, 20%, 19%, 19%),
      align: (center, left, left, left, left),
      fill: (_, r) => if r == 0 { tint-navy } else if r == 1 or r == 4 or r == 5 { tint-amber } else { white },
      [*ID*], [*Divergent Scenario (`S07–S11`)*], [*Batch Anchored*], [*Plain Baseline*], [*Baseline + TSA*],
      ..scenarios-data.filter(r => r.at(0) in ("S07", "S08", "S09", "S10", "S11")).map(r => (
        raw(r.at(0)), r.at(1), fmt-status(r.at(2)), fmt-status(r.at(4)), fmt-status(r.at(6))
      )).flatten(),
    )
  ])
  #v(8pt)
  #takeaway[Plain signatures break on key compromise (`S07`). Anchoring & TSA both survive `S07`; anchoring also survives uni server outages (`S10`) at the cost of RPC availability (`S11`).]
]

// =============================================================================
// SLIDE 13: COST SENSITIVITY, VERDICT & Q&A
// =============================================================================
#slide("Cost Sensitivity, Honest Verdict & Discussion", tag: "Conclusions")[
  #block(fill: white, radius: 7pt, stroke: 0.6pt + border, inset: (x: 8pt, y: 5pt), width: 100%, [
    #set table(inset: (x: 6pt, y: 4pt))
    #table(
      columns: (36%, 14%, 13%, 22%, 15%),
      fill: (_, r) => if r == 0 { tint-navy } else if calc.odd(r) { white } else { rgb("#fafcfe") },
      align: (left, left, right, right, right),
      [*Network Model (EUR 3,000/ETH)*], [*Op*], [*Mid Gas*], [*Batch Cost Range*], [*Mid / Diploma*],
      ..cost-data.filter(r =>
        (r.at(6) == "registerBatch (warm median)" and r.at(7) == "1024")
      ).map(r => (
        r.at(0),
        [Anchor 1,024],
        [#r.at(4) gwei],
        if r.at(9) == "0" [€0 (shared OpEx)]
        else [€#calc.round(float(r.at(9)), digits: 3) – €#calc.round(float(r.at(11)), digits: 2)],
        if r.at(12) == "0" [€0] else [€#calc.round(float(r.at(12)), digits: 5)],
      )).flatten(),
    )
  ])
  #v(7pt)
  #grid(
    columns: (1fr, 1fr),
    gutter: 8mm,
    card(title: "Honest Verdict", accent: teal)[
      - *Gas is negligible* (≈€0.03 / 1,024 diplomas on L2 vs €54.60 AIC fee); *governance* dominates total cost.
      - *Path forward:* Complement *EBSI + eIDAS e-seals* rather than running a standalone parallel chain.
    ],
    card(title: "Regulatory & Engineering Takeaways", accent: navy)[
      - *GDPR / EDPB 02/2025:* Zero PII on-chain, 256-bit salts; DPIA still required for salted hashes.
      - *Data Act Art. 36:* Multi-sig write pause preserves read-only verification history.
    ],
  )
  #v(7pt)
  #takeaway[Thank you! Live Demo: http://localhost:5173 · GitHub: https://github.com/GunarsA/LU-BB-Project]
]
