// =============================================================================
// DatZM029 Blockchain for Business - Final Presentation Slides (16:9)
// 10 Main Slides (~7 min) + 5 Backup Slides for Q&A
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
  title: "Blockchain Verification of Academic Credentials - Final Presentation",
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
#set list(spacing: 0.8em, body-indent: 6pt)
#set enum(spacing: 0.75em, body-indent: 6pt)

#show table: set par(justify: false, leading: 0.58em)
#show table: set text(size: 9.1pt)
#set table(
  inset: (x: 7pt, y: 5pt),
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
  else if s == "Reverted(InstitutionSuspended)" [Blocked on-chain]
  else if s == "Verified(IssuerSuspendedFlag)" [Verified (suspended flag)]
  else if s == "IsolatedByIssuerEndpoint" [Isolated by endpoint]
  else if s == "DependsOnServerAccessControl" [Depends on IT server]
  else if s == "StatusServerOffline" [Status server offline]
  else if s == "NodeUnavailable" [Node unavailable]
  else if s == "InvalidSignature" [Invalid signature]
  else if s == "IssuerMismatch" [Issuer mismatch]
  else if s == "UnknownIssuer" [Unknown issuer]
  else if s == "KeyCompromised" [Key compromised]
  else [#s]
}

#let slide(title, tag: none, backup: none, body) = {
  pagebreak(weak: true)
  stack(
    dir: ttb,
    spacing: 0mm,
    // Header (19mm)
    block(
      width: 100%,
      height: 19mm,
      fill: if backup != none { rgb("#253c59") } else { navy },
      inset: (x: 16mm, y: 4mm),
      align(horizon)[
        #grid(
          columns: (1fr, auto),
          align: (left + horizon, right + horizon),
          [#text(size: 16pt, weight: "bold", fill: white, title)],
          if tag != none [
            #box(
              fill: if backup != none { rgb("#395678") } else { rgb("#1f4473") },
              radius: 99pt,
              inset: (x: 9pt, y: 3.5pt),
              text(size: 8.5pt, weight: "semibold", fill: rgb("#cfe4f7"), tag),
            )
          ],
        )
      ],
    ),
    // Accent rule (1.2mm)
    rect(width: 100%, height: 1.2mm, fill: if backup != none { slate } else { teal }),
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
        #let main-total = counter(page).at(<end-of-main>).first()
        #let divider-page = counter(page).at(<end-of-divider>).first()
        #let total-pages = counter(page).final().first()
        #let cur = counter(page).get().first()
        #grid(
          columns: (1fr, auto),
          [Blockchain Verification of Academic Credentials · University of Latvia · DatZM029],
          if backup != none [
            Backup #(cur - divider-page) / #(total-pages - divider-page)
          ] else [
            #cur / #main-total
          ],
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
  inset: (x: 12pt, y: 10pt),
  [
    #if title != none {
      text(size: 10.4pt, weight: "bold", fill: navy, title)
      v(4.5pt)
    }
    #body
  ],
)

#let takeaway(body) = block(
  width: 100%,
  fill: tint-teal,
  stroke: (left: 3.5pt + teal, rest: 0.5pt + rgb("#c3e4e6")),
  radius: 6pt,
  inset: (x: 12pt, y: 7.5pt),
  text(size: 10pt, weight: "semibold", fill: navy, body),
)

#let kpi(label, val, sub) = block(
  width: 100%,
  fill: white,
  stroke: (top: 3pt + teal, rest: 0.6pt + border),
  radius: 7pt,
  inset: (x: 10pt, y: 8pt),
  [
    #text(size: 7.6pt, weight: "bold", fill: slate, tracking: 0.4pt, upper(label)) \
    #v(2.5pt)
    #text(size: 15.5pt, weight: "bold", fill: navy, val) \
    #v(2pt)
    #text(size: 8.1pt, fill: slate, sub)
  ],
)

// =============================================================================
// SLIDE 1: TITLE SLIDE (Gunars)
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
        December 2026 · Reproducible Local Prototype (`docker compose up`)
      ]
    ]
  ],
)

// =============================================================================
// SLIDE 2: SHORT RATIONALE & EXISTING EU SYSTEMS (Gunars)
// =============================================================================
#slide("Why This Matters & Existing EU Systems", tag: "1 · Rationale")[
  #grid(
    columns: (1fr, 1fr),
    gutter: 10mm,
    card(title: "1. Existing European Initiatives", accent: navy)[
      - *Europass EDC:* Digitally sealed diplomas with EU statutory legal status (no blockchain).
      - *EBSI / EUROPEUM-EDIC:* EU-backed blockchain trust registries + W3C Verifiable Credentials.
      - *eIDAS 2 & EU–Japan Pilot (July 2026):* Cross-border wallet + e-seal verification is already proven.
      #v(4pt)
      #text(size: 9.5pt, fill: slate)[*Our angle:* Compatibility & empirical evaluation, not a competing system.]
    ],
    card(title: "2. Real-World Verification Bottleneck", accent: teal)[
      - *Latvia (AIC):* EUR 54.60 fee; 1–4 month statutory window (*8 months* reported); 27 → 14,000+ cases.
      - *Degree Fraud (HEDD):* ≈5% false claims; >230 bogus providers; only ≈20% of employers verify.
      - *Narrowed Target Users:* Legally mandated checks: *admissions, AIC, regulated professions & visas*.
    ],
  )
  #v(10pt)
  #takeaway[Evaluation Question: Does batch Merkle anchoring + on-chain revocation add enough measurable value over sealed credentials to justify running a ledger?]
]

// =============================================================================
// SLIDE 3: SYSTEM ARCHITECTURE (Gunars)
// =============================================================================
#slide("System Architecture (No Central Server)", tag: "Architecture")[
  #block(fill: white, radius: 7pt, stroke: 0.6pt + border, inset: (x: 8pt, y: 6pt), width: 100%, [
    #align(center)[#image("diagrams/fig3_architecture_trust.svg", height: 78mm)]
  ])
  #v(6pt)
  #takeaway[Zero backend server · Zero graduate PII on-chain · 3-tier country-scoped governance · Single `docker compose up`.]
]

// =============================================================================
// SLIDE 4: CRYPTOGRAPHIC MERKLE DESIGN (Gunars)
// =============================================================================
#slide("How Batch Anchoring Works (Zero PII On-Chain)", tag: "Cryptography")[
  #block(fill: white, radius: 7pt, stroke: 0.6pt + border, inset: (x: 10pt, y: 7pt), width: 100%, [
    #align(center)[#image("diagrams/fig4_merkle_domain_sep.svg", height: 78mm)]
  ])
  #v(6pt)
  #takeaway[Byte-for-byte Solidity–TypeScript parity verified across UTF-8 Latvian names & odd batch sizes via `MerkleParity.t.sol`.]
]

// =============================================================================
// SLIDE 5: KEY OBSTACLES & WHAT WE'RE PROUD OF (Gunars)
// =============================================================================
#slide("Key Obstacles & Smart Engineering Solutions", tag: "2 & 3 · Proud Of")[
  #grid(
    columns: (1fr, 1fr),
    rows: (auto, auto),
    gutter: 8mm,
    card(title: "1. GDPR & Hash Brute-Forcing", accent: navy)[
      *Obstacle:* Plain hashes of student data can be brute-forced; `personas kods` risks GDPR violations. \
      *Solution:* Excluded personal code, added *256-bit salts*, `0x00`/`0x01` domain separation & odd-node CVE-2012-2459 safety.
    ],
    card(title: "2. Cross-Border & Stolen-Key Abuse", accent: teal)[
      *Obstacle:* One national body shouldn't control another; a stolen university key could mass-revoke diplomas. \
      *Solution:* Country-scoped `AIC (LV)` / `SKVC (LT)` (`CountryScopeMismatch`) + suspended keys blocked from revoking while alumni stay *Valid*.
    ],
    card(title: "3. Offline Reproducibility & Latvian PDFs", accent: navy)[
      *Obstacle:* Raw PDF hashes break on re-save; standard PDF fonts corrupt Latvian diacritics; public testnets flake. \
      *Solution:* Embedded `credential.json` inside Noto Sans PDFs, zero-dependency Solidity, single offline `docker compose up`.
    ],
    card(title: "4. Avoiding Blockchain Hype", accent: teal)[
      *Obstacle:* Easy to assume blockchain wins without testing real non-blockchain alternatives. \
      *Solution:* Built a full executable W3C `eddsa-jcs-2022` + Bitstring Status List + TSA baseline for an honest 11-scenario comparison.
    ],
  )
]

// =============================================================================
// SLIDE 6: LIVE DEMO OVERVIEW (Ricards - ~2 min in browser)
// =============================================================================
#slide("Live Demo Walkthrough (4 Flows · ≈2 min)", tag: "Live Demo")[
  #grid(
    columns: (1fr, 1fr),
    rows: (auto, auto),
    gutter: 8mm,
    card(title: "1. Cohort Anchor & PDF Export (LU)", accent: navy)[
      Generate synthetic 16-student Latvian cohort → anchor Merkle root in *1 transaction* (0 PII on-chain) and export a Noto Sans diploma PDF with embedded `credential.json`.
    ],
    card(title: "2. Browser Verification & Tamper Check", accent: teal)[
      Drop `.pdf` into the zero-backend browser verifier → *Verified* (`0 gas fee`, GDPR no personal code) → 1-click *Tamper Award* → immediately flagged *Tampered*.
    ],
    card(title: "3. Cross-Border Country Scope (AIC - LV)", accent: navy)[
      Switch role to Latvia's *AIC* and attempt to suspend *Vilnius University (LT)* → smart contract reverts on-chain with `CountryScopeMismatch`.
    ],
    card(title: "4. Stolen-Key Suspension & Alumni Safety", accent: teal)[
      Suspend *LU*'s compromised key → blocked from issuing new batches *and* revoking old diplomas, while pre-suspension alumni diplomas *still Verify*.
    ],
  )
  #v(8pt)
  #takeaway[100% reproducible offline: `docker compose up` + `foundry` (26 tests) + `core-test` (16 tests) + `bench` (G1–G7).]
]

// =============================================================================
// SLIDE 7: BENCHMARKS - GAS, SIZES & SPEED (Megija)
// =============================================================================
#slide("Benchmarks: Gas, File Sizes & Speed", tag: "Benchmarks G1–G5")[
  #grid(
    columns: (1fr, 1fr, 1fr, 1fr),
    gutter: 6mm,
    kpi("Batch Anchor Gas", "202,309", "Constant warm median (N=1..4,096)"),
    kpi("Per Diploma (1,024)", "197.6 gas", "49.4 gas at N=4,096 (>4,000× drop)"),
    kpi("Diploma PDF Size", "20.6 KB", "N=1,024 · 320 B proof (+572 B JSON)"),
    kpi("Verify Speed & Fee", "0.61 ms · €0", "Local eth_call · ≈10⁶× vs manual"),
  )
  #v(8pt)
  #grid(
    columns: (1.05fr, 1fr),
    gutter: 8mm,
    card(title: "Amortized Gas / Diploma (Log Scale · >4,000× Drop)", accent: navy)[
      #v(2pt)
      #set text(size: 8.6pt)
      #grid(
        columns: (48pt, 1fr, 74pt),
        row-gutter: 8pt,
        column-gutter: 7pt,
        align: (right + horizon, left + horizon, left + horizon),
        ..gas-issuance.map(r => {
          let n = r.at(0)
          let g = float(r.at(7))
          let pct = calc.max(6%, (calc.log(g, base: 10) / calc.log(210000, base: 10)) * 100%)
          (
            [*N = #n*],
            rect(width: pct, height: 10.5pt, radius: 2.5pt, fill: if n == "1024" or n == "4096" { teal } else { navy }),
            [#text(fill: slate, weight: if n == "1024" { "bold" } else { "regular" })[#r.at(7) gas]],
          )
        }).flatten(),
      )
    ],
    card(title: "Revocation, Sizes & Latency Highlights", accent: teal)[
      #set text(size: 9.8pt)
      - *Batch Revoke (`k=50`):* *26,324 gas/item* (*54.6% cheaper* vs `57,990` single revoke).
      - *Logarithmic Proofs:* Even at `N=65,536`, raw proof is only *512 B* (*20.8 KB* PDF) — near-identical to `eddsa + TSA` (`1,565 B` JSON).
      - *Local Speed Lower Bound:* Build 1,024 cohort in *32.4 ms*; verify in *0.61 ms* (`0 wei`) vs `2.51 ms` baseline (`3.54 ms` w/ TSA).
      - *Full CSV tables* (`G1`, `G4`, `G5`) available in Backup slides.
    ],
  )
]

// =============================================================================
// SLIDE 8: WHEN DOES BLOCKCHAIN ACTUALLY BEAT REGULAR SIGNATURES? (Megija)
// =============================================================================
#slide("When Does Blockchain Actually Beat Regular Signatures?", tag: "11 / 11 Asserted")[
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
// SLIDE 9: REAL-WORLD COSTS, ROADMAP & COMMERCIALIZATION (Megija)
// =============================================================================
#slide("Real-World Costs, Future Roadmap & Commercialization", tag: "4 · Future & Business")[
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
    card(title: "Technical & Regulatory Roadmap", accent: navy)[
      #set text(size: 9.7pt)
      - *EU Interoperability:* Plug into *EBSI + eIDAS 2.0* wallets & qualified e-seals rather than running a parallel chain.
      - *Production Hardening:* University SIS connectors (e.g. LUIS), HSM key custody, formal *GDPR DPIA* (EDPB 02/2025) & *Data Act Art. 36* pause.
    ],
    card(title: "Commercialization Path (B2G / B2B SaaS)", accent: teal)[
      #set text(size: 9.7pt)
      - *Gas is negligible* (≈€0.03 / 1,024 diplomas on L2 vs *€54.60* AIC fee); *governance & integration* are the real product.
      - *Business Model:* Sell *turnkey SIS-to-EBSI issuance adapters* (annual institutional license) + *HR / visa verification APIs* (zero fee for graduates).
    ],
  )
]

// =============================================================================
// SLIDE 10: 3 TAKEAWAYS & LESSONS LEARNED (Megija)
// =============================================================================
#slide("3 Takeaways & Lessons Learned (For Future Teams)", tag: "5 · Takeaways")[
  #grid(
    columns: (1fr, 1fr, 1fr),
    gutter: 7mm,
    card(title: "01 · Build a Baseline First", accent: navy)[
      #set text(size: 9.8pt)
      Plain W3C *Ed25519 + TSA* already solves *7 of 11* security scenarios.
      #v(4pt)
      *Hint:* Don't assume blockchain wins — implement the non-blockchain alternative early so you can prove *where* a shared ledger actually adds value.
    ],
    card(title: "02 · Governance > Gas", accent: teal)[
      #set text(size: 9.8pt)
      On-chain gas was pennies (≈€0.03 per class); the hard part was *trust & law*.
      #v(4pt)
      *Hint:* Design 256-bit salting, country-scoped roles, stolen-key revocation locks, and Data Act Art. 36 pause *before* writing UI code.
    ],
    card(title: "03 · Ship Reproducible Early", accent: rgb("#9a5b00"))[
      #set text(size: 9.8pt)
      Zero external Solidity dependencies + shared golden test vectors (`MerkleParity.t.sol`).
      #v(4pt)
      *Hint:* Package everything in one offline `docker compose up` — no flaky testnets, instant auditor review, stress-free live demos.
    ],
  )
  #v(12pt)
  #takeaway[Thank you! Questions welcome · Source code, tests & benchmarks: https://github.com/GunarsA/LU-BB-Project]
  #metadata("end-of-main") <end-of-main>
]

// =============================================================================
// BACKUP SECTION SEPARATOR
// =============================================================================
#pagebreak(weak: true)
#block(
  width: 100%,
  height: 100%,
  fill: rgb("#143056"),
  inset: 0mm,
  [
    #rect(width: 100%, height: 2mm, fill: teal)
    #pad(x: 24mm, top: 24mm)[
      #box(
        fill: rgb("#1f4473"),
        radius: 99pt,
        inset: (x: 11pt, y: 4pt),
        text(size: 9pt, weight: "bold", fill: rgb("#a8e6e9"), tracking: 0.8pt)[
          APPENDIX · Q&A REFERENCE
        ],
      )
      #v(14pt)
      #text(size: 32pt, weight: "bold", fill: white)[Backup Slides]
      #v(6pt)
      #text(size: 13pt, fill: rgb("#cbd9ea"))[
        Supporting theory, mid-term traceability, governance details, UI screenshots & raw benchmark tables
      ]
      #v(18pt)
      #line(length: 100%, stroke: 0.9pt + rgb("#2f5580"))
      #v(14pt)
      #set text(size: 10.2pt, fill: rgb("#e2ecf7"))
      #grid(
        columns: (1fr, 1fr),
        row-gutter: 9pt,
        column-gutter: 14mm,
        [*Backup 1 ·* Business Process Redesign & Theory Lens],
        [*Backup 4 ·* Prototype Interface Captures (Fallback)],
        [*Backup 2 ·* Mid-Term Feedback Traceability],
        [*Backup 5 ·* Full Measured Tables (G1, G4 & G5)],
        [*Backup 3 ·* Governance & Stolen-Key Safeguards],
        [],
      )
      #metadata("end-of-divider") <end-of-divider>
    ]
  ],
)

// =============================================================================
// BACKUP 1: BUSINESS PROCESS REDESIGN & THEORY LENS
// =============================================================================
#slide("Business Process Redesign & Theory Lens", tag: "Backup · BPM & Theory", backup: true)[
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
// BACKUP 2: RESPONSE TO MID-TERM FEEDBACK
// =============================================================================
#slide("How Mid-Term Feedback Shaped the Prototype", tag: "Backup · Mid-Term", backup: true)[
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
// BACKUP 3: GOVERNANCE & STOLEN-KEY SAFEGUARDS
// =============================================================================
#slide("Governance, Key Lifecycle & Regulatory Safeguards", tag: "Backup · Security", backup: true)[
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
// BACKUP 4: PROTOTYPE INTERFACE CAPTURES (LIVE DEMO FALLBACK)
// =============================================================================
#slide("Prototype Interface Captures (Live Stack)", tag: "Backup · Screenshots", backup: true)[
  #grid(
    columns: (1fr, 1fr),
    gutter: 8mm,
    block(width: 100%, fill: white, radius: 7pt, stroke: 0.6pt + border, inset: 6pt, [
      #align(center)[#image("screenshots/ui_verifier_verified.png", height: 77mm)]
      #v(4pt)
      #align(center)[#text(size: 8.6pt, fill: slate)[*A.* Browser Verifier — *Verified* (0 gas fee, 4-step trace, GDPR no personal code)]]
    ]),
    block(width: 100%, fill: white, radius: 7pt, stroke: 0.6pt + border, inset: 6pt, [
      #align(center)[#image("screenshots/ui_governance_scope.png", height: 77mm)]
      #v(4pt)
      #align(center)[#text(size: 8.6pt, fill: slate)[*B.* Governance — `AIC (LV)` blocked from suspending `VU (LT)` (`CountryScopeMismatch`)]]
    ]),
  )
]

// =============================================================================
// BACKUP 5: FULL MEASURED BENCHMARK TABLES (G1, G4, G5)
// =============================================================================
#slide("Full Measured Benchmark Tables (G1, G4 & G5)", tag: "Backup · Raw Data", backup: true)[
  #grid(
    columns: (1fr, 1fr),
    gutter: 8mm,
    card(title: "G1 · Batch Issuance Gas (Solidity 0.8.24)", accent: navy)[
      #table(
        columns: (18%, 16%, 22%, 22%, 22%),
        fill: (_, r) => if r == 0 { tint-navy } else if calc.odd(r) { white } else { rgb("#fafcfe") },
        align: (right, right, right, right, right),
        [*$N$*], [*Depth*], [*Cold 1st*], [*Warm Med*], [*Warm / Dip.*],
        ..gas-issuance.map(r => (r.at(0), r.at(1), r.at(2), r.at(3), r.at(7))).flatten(),
      )
      #v(4pt)
      #text(size: 8.4pt, fill: slate)[Verify `eth_call`: *0 wei fee* (57,595 local EVM gas at depth 10). Batch revoke `k=50`: *26,324 gas/item*.]
    ],
    card(title: "G4 · Measured Credential Sizes", accent: teal)[
      #table(
        columns: (18%, 17%, 21%, 21%, 23%),
        fill: (_, r) => if r == 0 { tint-navy } else if calc.odd(r) { white } else { rgb("#fafcfe") },
        align: (right, right, right, right, right),
        [*$N$*], [*Raw (B)*], [*JSON (B)*], [*PDF (KB)*], [*vs Base*],
        ..sizes-data.filter(r => r.at(0) in ("1", "16", "256", "1024", "65536")).map(r => {
          let pdf-kb = str(calc.round(float(r.at(4)) / 1000, digits: 1))
          let pdf-fmt = if pdf-kb.contains(".") { pdf-kb } else { pdf-kb + ".0" }
          let delta = int(r.at(3)) - int(r.at(5))
          let delta-fmt = if delta > 0 { "+" + str(delta) + " B" } else { "−" + str(calc.abs(delta)) + " B" }
          (r.at(0), r.at(2), r.at(3), pdf-fmt, delta-fmt)
        }).flatten(),
      )
      #v(4pt)
      #text(size: 8.4pt, fill: slate)[Plain `eddsa`: *1,120 B* · `+TSA`: *1,565 B* · 131k-bit Status List: *895 B* sparse. Local verify: *0.61 ms* vs *2.51 ms* (*3.54 ms* w/ TSA).]
    ],
  )
]
