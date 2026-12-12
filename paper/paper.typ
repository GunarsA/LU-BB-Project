// =============================================================================
// DatZM029 Blockchain for Business - Course Paper
// Compile from repository root:
//   typst compile --root . --font-path packages/core/assets/fonts paper/paper.typ paper/build/paper.pdf
// =============================================================================

#let navy = rgb("#143056")
#let teal = rgb("#0f737a")
#let slate = rgb("#52687e")
#let ink = rgb("#1e293b")
#let border = rgb("#dce4ee")
#let tint-navy = rgb("#eef3f9")
#let tint-teal = rgb("#eaf6f7")
#let tint-green = rgb("#ecf8f2")
#let tint-amber = rgb("#fff8ea")
#let tint-red = rgb("#fef2f2")

// Dynamic benchmark imports directly from Phase 2 canonical outputs
#let gas-issuance = csv("../results/benchmarks/gas_issuance.csv").slice(1)
#let gas-ops = csv("../results/benchmarks/gas_operations.csv").slice(1)
#let gas-depth = csv("../results/benchmarks/gas_verify_depth.csv").slice(1)
#let sizes-data = csv("../results/benchmarks/sizes.csv").slice(1)
#let latency-data = csv("../results/benchmarks/latency.csv").slice(1)
#let scenarios-data = csv("../results/benchmarks/scenarios.csv").slice(1)
#let cost-data = csv("../results/benchmarks/cost_model.csv").slice(1)

#set document(
  title: "Evaluating Batch Merkle Anchoring and On-Chain Revocation for Academic Credential Verification",
  author: (
    "Gunārs Ābeltiņš",
    "Ričards Bubišs",
    "Megija Grīnberga",
    "Katrīna Pūpola",
    "Paulis Ratnieks",
  ),
)

#set page(
  paper: "a4",
  margin: (x: 24mm, y: 24mm),
  header: context {
    if counter(page).get().first() > 1 {
      set text(size: 8.2pt, fill: slate)
      grid(
        columns: (1fr, auto),
        [Evaluating Batch Merkle Anchoring for Academic Credential Verification],
        [University of Latvia · DatZM029],
      )
      v(-2pt)
      line(length: 100%, stroke: 0.45pt + border)
    }
  },
  footer: context {
    set text(size: 8.4pt, fill: slate)
    line(length: 100%, stroke: 0.45pt + border)
    v(4pt)
    grid(
      columns: (1fr, auto),
      [Ābeltiņš, Bubišs, Grīnberga, Pūpola, Ratnieks],
      [Page #counter(page).display("1 / 1", both: true)],
    )
  },
)

#set text(font: ("Noto Sans", "Segoe UI", "Arial"), size: 10pt, fill: ink)
#set par(justify: true, leading: 0.78em, spacing: 1.15em)
#set list(spacing: 0.75em, indent: 6pt, body-indent: 6pt)
#set enum(spacing: 0.75em, indent: 6pt, body-indent: 6pt)
#set heading(numbering: "1.1")

// Clean, friendly booktabs-style tables (horizontal rules only, generous padding)
#show table: set par(justify: false, leading: 0.62em)
#show table: set text(size: 8.6pt)
#set table(
  inset: (x: 6.5pt, y: 5.5pt),
  stroke: (_, y) => (
    top: if y == 0 { 1.1pt + navy } else if y == 1 { 0.8pt + teal } else { 0.45pt + border },
    bottom: 0.45pt + border,
    left: none,
    right: none,
  ),
)

// Subtle friendly code styling
#show raw.where(block: false): box.with(
  fill: rgb("#f1f5f9"),
  inset: (x: 3.5pt, y: 0pt),
  outset: (y: 2pt),
  radius: 2.5pt,
)
#show raw.where(block: true): block.with(
  width: 100%,
  fill: rgb("#f8fafc"),
  stroke: 0.6pt + border,
  radius: 6pt,
  inset: 11pt,
)

#show heading.where(level: 1): it => {
  v(1.6em)
  block(
    width: 100%,
    below: 0.85em,
    stroke: (bottom: 1.1pt + teal),
    inset: (bottom: 4pt),
    text(size: 12.5pt, weight: "bold", fill: navy, it),
  )
}

#show heading.where(level: 2): it => {
  v(1.15em)
  block(
    below: 0.55em,
    text(size: 10.6pt, weight: "bold", fill: teal, it),
  )
}

#show figure: it => {
  v(0.7em)
  it
  v(0.7em)
}

#show figure.caption: it => {
  v(3pt)
  set text(size: 8.6pt, fill: slate)
  set par(leading: 0.65em)
  it
}

#let callout(title, body, fill-color: tint-teal, stroke-color: teal) = {
  v(0.4em)
  block(
    width: 100%,
    fill: fill-color,
    stroke: (left: 3.5pt + stroke-color, rest: 0.5pt + border),
    radius: 6pt,
    inset: (x: 13pt, y: 11pt),
    breakable: false,
    [
      #text(weight: "bold", size: 9.6pt, fill: navy, title)
      #v(4pt)
      #set text(size: 9.3pt)
      #set par(leading: 0.72em)
      #body
    ],
  )
  v(0.4em)
}

// =============================================================================
// TITLE BLOCK & ABSTRACT
// =============================================================================

// Format long unbroken scenario status strings cleanly so table cells wrap neatly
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

#align(center)[
  #set par(justify: false, leading: 0.55em)
  #set text(hyphenate: false)
  #text(size: 8.5pt, weight: "bold", fill: teal, tracking: 0.8pt)[
    UNIVERSITY OF LATVIA · FACULTY OF SCIENCE AND TECHNOLOGY · DATZM029 COURSE PAPER
  ]
  #v(6pt)
  #text(size: 16.5pt, weight: "bold", fill: navy)[
    Evaluating Batch Merkle Anchoring and On-Chain Revocation \ for Cross-Border Academic Credential Verification
  ]
  #v(8pt)
  #text(size: 10pt, weight: "semibold", fill: ink)[
    Gunārs Ābeltiņš · Ričards Bubišs · Megija Grīnberga · Katrīna Pūpola · Paulis Ratnieks
  ]
  #v(2pt)
  #text(size: 8.8pt, fill: slate)[
    Department of Computer Science, University of Latvia, Riga, Latvia · December 2026
  ]
]

#v(12pt)
#block(
  width: 100%,
  fill: rgb("#f8fafc"),
  stroke: (left: 3.5pt + navy, rest: 0.6pt + border),
  radius: 7pt,
  inset: (x: 15pt, y: 13pt),
  [
    #text(weight: "bold", size: 10pt, fill: navy)[Abstract]
    #v(5pt)
    #set text(size: 9.2pt)
    #set par(leading: 0.72em)
    Cross-border academic credential recognition remains slow, manual, and vulnerable to falsification: in Latvia, foreign diploma recognition through the Academic Information Centre (AIC) carries a statutory fee of EUR 54.60 and takes one to four months, with documented cases extending to eight months. While European initiatives such as Europass Digital Credentials for Learning (EDC) and the European Blockchain Services Infrastructure (EBSI) already provide digitally sealed diplomas and shared issuer trust registries, they do not centre on cohort-level Merkle anchoring. Rather than proposing a competing infrastructure, this paper conducts an empirical and theoretical evaluation of one specific architectural choice: *domain-separated, salted SHA-256 batch Merkle anchoring with scoped on-chain revocation*, compared head-to-head against a non-blockchain W3C `eddsa-jcs-2022` sealed-credential baseline using W3C Bitstring Status Lists - both without and with a Trusted Timestamp Authority (TSA). Grounding the analysis in business process management, IT-enabled transformation, smart-contract limits, and regulatory configurations of IT (GDPR/EDPB Guidelines 02/2025, EU Data Act Article 36, and eIDAS 2), we implement a zero-backend Ethereum Virtual Machine (EVM) prototype with hierarchical country-scoped governance and a reproducible Docker benchmark suite. Measurements show that batch anchoring incurs constant warm gas of 202,261–202,309 per graduating cohort (197.57 gas per diploma at $N = 1,024$), produces 1,692-byte self-contained JSON packages (20.6 KB PDFs with embedded JSON and full Latvian diacritics), and verifies in 0.61 ms over local read-only `eth_call` with zero transaction fees. Across 11 executable security and operational scenarios, batch anchoring preserves pre-compromise diplomas when an issuer key is stolen - where plain signatures fail - and decouples revocation checks from university server uptime. However, adding a centralized TSA to sealed credentials closes the key-compromise gap without ledger governance overhead, indicating that batch anchoring is best deployed as a complementary integrity layer on existing consortium networks (such as EBSI) rather than as a standalone replacement for qualified electronic seals.
    #v(5pt)
    *Keywords:* academic credentials, Merkle batch anchoring, smart contracts, W3C Verifiable Credentials, business process management, GDPR, eIDAS 2, EBSI.
  ],
)

// =============================================================================
// 1. INTRODUCTION & PROBLEM FORMULATION
// =============================================================================

= Introduction and Problem Formulation

== European Policy Context First

Digital transformation of educational credentials in Europe is no longer a greenfield problem. Under the European Union's *Digital Decade 2030* targets and the *Digital Education Action Plan*, cross-border portability of learning credentials is an explicit public-service priority. Two production and near-production initiatives already shape this landscape. First, *Europass Digital Credentials for Learning (EDC)* enables educational institutions to issue structured digital diplomas sealed with qualified electronic seals under the eIDAS framework, granting legal presumption of authenticity across EU Member States without using a blockchain @europass2025. Second, the *European Blockchain Services Infrastructure (EBSI)* - now transitioning toward the EUROPEUM European Digital Infrastructure Consortium (EUROPEUM-EDIC) - has piloted cross-border university diploma verification since 2021 using W3C Verifiable Credentials @w3cvc2 and on-chain Trusted Issuers Registries @ebsi2025. In parallel, *Regulation (EU) 2024/1183 (eIDAS 2)* establishes the European Digital Identity (EUDI) Wallet @eu2024eidas2, and in July 2026 Japan's Digital Agency reported a successful EU–Japan interoperability pilot issuing, holding, and verifying educational credentials across borders using wallets, verifiable credentials, and electronic seals @digitalagencyjp2026.

Recognizing these mature initiatives as our starting point is essential. A student project cannot - and should not - claim to invent digital diploma verification or replace Europass and EBSI. Instead, we examine a narrower, practically relevant engineering question that existing deployments do not centre on: *what measurable technical, security, and operational trade-offs emerge when graduating cohorts are anchored via salted Merkle roots with on-chain revocation, compared directly against a sealed-credential baseline?*

== Empirical Evidence of the Business Problem

Despite European pilots, everyday cross-border diploma checks remain heavily manual whenever an applicant presents a standard PDF or paper transcript outside an institution's internal Student Information System (SIS). Empirical evidence illustrates both administrative inefficiency and fraud exposure:

- *Time and monetary cost in Latvia:* The Academic Information Centre (AIC), which serves as Latvia's ENIC-NARIC recognition centre, charges *EUR 54.60* per foreign academic credential evaluation under Cabinet Regulation No. 281 (May 2025) @aic2025. The statutory processing period is one month and may be extended to four months. AIC's workload expanded from 27 recognized documents in 1997 to more than 14,000 annually with flat baseline funding since 2014, and AIC leadership reported a verification case requiring *eight months* to receive confirmation from a foreign issuing university @bblv2025.
- *Credential fraud and non-verification:* The United Kingdom's Higher Education Degree Datacheck (Prospects HEDD) reported that approximately *5%* of processed checks involved false qualification claims and identified over 230 bogus degree providers @hedd2017. Nearly half of surveyed UK universities encountered counterfeit certificates @isehedd. Yet HEDD also found that only about *20%* of general employers formally verify degrees with awarding institutions, often relying on interviews instead @hedd2017.

These figures dictate a disciplined *narrowing of target users*. General private-sector hiring is not a compelling business case because many employers do not pay to verify diplomas today. The genuine, high-friction demand lies where formal qualification checks are *legally mandated*: (1) university admissions and national recognition bodies such as AIC, (2) regulated professions (medicine, nursing, civil engineering, law), (3) public-sector recruitment, and (4) student visa and residence procedures. Institutional rejection counts from AIC and University of Latvia admissions remain outside our synthetic prototype dataset and are noted as an open empirical benchmark for future field validation.

== Evaluation Scope and Research Question

Following the course evaluation guidelines, we frame our work as an *empirical feasibility and trade-off evaluation* rather than a claim of new European infrastructure:

#callout(
  "Central Evaluation Question",
  [Does cohort-level *batch Merkle anchoring with on-chain revocation* deliver sufficient measurable value - across cohort gas cost, portable artifact size, verification latency, revocation availability, and resilience to issuer key compromise - over a standard *sealed-credential baseline* (with and without a Trusted Timestamp Authority) to justify the governance and operating costs of a shared ledger?],
)

We intentionally left room for a negative result. If regular signed diplomas with a timestamp authority already solve most of the problem with less overhead, we report that directly.

// =============================================================================
// 2. THEORETICAL & REGULATORY FRAMING
// =============================================================================

= Theoretical and Regulatory Framework

Software prototypes frequently succeed technically while failing organizationally when stakeholder incentives, process boundaries, and regulatory rules are overlooked. Following the course theoretical foundations, we analyze academic credential verification through five complementary IS and organizational lenses.

== Process Classification and Stakeholder Incentives

In #cite(<dumas2018>, form: "prose") (p. 1), a business process is a collection of interrelated events, activities, and decision points involving multiple actors and objects that collectively yield an outcome of value to a customer. Cross-border academic credential verification is specifically an *inter-organizational collaborative business process* spanning independent legal entities that lack a shared hierarchical authority or common database.

As emphasized by #cite(<dumas2018>, form: "prose") (p. 24) and #cite(<weske2019>, form: "prose") (p. 15), identifying *stakeholders* and their perceived value is decisive for adoption. Our system encompasses five distinct stakeholder roles (visualized in @fig-usecase):

#table(
  columns: (18%, 34%, 48%),
  inset: 5pt,
  stroke: 0.5pt + border,
  fill: (_, r) => if r == 0 { tint-navy } else if calc.odd(r) { white } else { rgb("#fafcfe") },
  [*Stakeholder*], [*Primary Expected Benefit*], [*Adoption Barrier / Incentive Tension*],
  [*Graduates*], [Self-contained portable credential (PDF + embedded JSON) shareable instantly without waiting months.], [Must retain the original file intact; loss requires re-issuance from university.],
  [*Universities*], [Lower registrar staff workload answering repetitive manual cross-border verification emails.], [Bear upfront SIS integration and signing-key security costs while verifiers capture most time savings.],
  [*Verifiers (AIC, Admissions, Regulators)*], [Instant, zero-fee cryptographic verification of authenticity, issuer accreditation, and revocation status.], [Must trust the issuer governance registry and still verify presenter identity off-chain.],
  [*National Authorities (AIC, SKVC)*], [Extend existing statutory accreditation mandates into machine-verifiable trust registries.], [Require legal harmonization, key-custody procedures, and incident response protocols.],
  [*Consortium Operator*], [Maintain common interoperability rules without relying on a single dominant gatekeeper.], [Must fund shared infrastructure and resolve multi-jurisdictional governance disputes.],
)

#figure(
  image("diagrams/fig2_use_case.svg", width: 92%),
  caption: [UML Use Case diagram mapping all five stakeholder roles across consortium governance, country-scoped accreditation, university issuance, and zero-gas public verification.],
) <fig-usecase>

== Degree of Automation and Degree of Structuring

#cite(<weske2019>, form: "prose") introduces two diagnostic dimensions for IT-supported business processes: *degree of automation* (p. 19) - the extent to which IT executes process steps without human intervention - and *degree of structuring* (p. 20) - how explicitly tasks, actors, and decision rules can be specified in advance.

Current cross-border credential verification has a clear gap: it has a *high degree of structuring* (every check evaluates the same deterministic questions: *Is the issuer accredited? Is the document unaltered? Has it been revoked?*) yet operates at a *very low degree of automation*, relying on manual emails, postal letters, and registrar archive lookups. @fig-bpmn contrasts this As-Is bottleneck with our To-Be architecture, where deterministic cryptographic verification is fully automated in the verifier's browser while human judgement is intentionally retained for off-chain presenter identity confirmation.

#figure(
  image("diagrams/fig1_bpmn_as_is_to_be.svg", width: 100%),
  caption: [BPMN 2.0 As-Is (manual cross-border verification via AIC/registrar) versus To-Be (batch Merkle anchoring and zero-gas client-side browser verification, preserving an explicit human gate for presenter identity).],
) <fig-bpmn>

== IT-Induced Business Transformation

#cite(<venkatraman1994>, form: "prose") classifies IT-enabled business transformation across five progressive levels: (1) *Localized Exploitation*, (2) *Internal Integration*, (3) *Business Process Redesign*, (4) *Business Network Redesign*, and (5) *Business Scope Redefinition*. Issuing downloadable PDFs from a university portal represents mere Level 1 localized exploitation; verifying them externally still requires manual correspondence. Digitally sealed credentials such as Europass EDC advance to Level 2–3 by eliminating paper handling within and across individual workflows.

Our shared multi-institutional registry targets the transition from *Level 3 (Business Process Redesign)* to *Level 4 (Business Network Redesign)*: replacing bilateral trust queries between universities and recognition bodies with a shared, auditable inter-organizational verification network governed by national accreditation authorities. However, #cite(<venkatraman1994>, form: "prose") warns that higher transformation levels yield higher potential benefits *only* when accompanied by corresponding organizational and governance redesign. As our evaluation confirms, smart-contract code alone achieves Level 3 technical capability; realizing Level 4 in practice hinges on institutional onboarding and alignment with European governance structures such as EBSI.

== Limits of Smart Contracts and Automation

Both #cite(<lumineau2020>, form: "prose") and #cite(<mik2017>, form: "prose") caution against viewing smart contracts as self-sufficient substitutes for legal and organizational institutions. Smart contracts execute deterministically on on-chain state, which imposes three practical limits on our system:

1. *The oracle and veracity limit ("garbage in, garbage out"):* As noted in W3C VC v2.0 @w3cvc2 and analyzed by #cite(<mik2017>, form: "prose"), cryptographic verification proves *who* anchored a credential and *when*, not that the underlying academic claim is true. If an accredited university negligently or corruptly issues a fraudulent diploma, the smart contract cannot detect the falsehood; institutional accountability and accreditation audits remain indispensable.
2. *Presenter identity binding:* Because personal identity codes are deliberately excluded from the credential schema, verifying a JSON/PDF file does not prove that the applicant submitting it is the graduate named inside. Verifiers must still match the presenter against a passport or national eID off-chain (@fig-bpmn).
3. *Governance, key custody, and legal equivalence:* #cite(<lumineau2020>, form: "prose") distinguish *blockchain governance* from traditional contractual and relational governance, emphasizing that on-chain code cannot resolve ambiguous off-chain disputes. If a university's signing key is stolen, human authorities must detect the incident, suspend or rotate the key, and decide whether specific batches require retroactive invalidation. Moreover, without a qualified eIDAS electronic seal, an anchored Merkle proof lacks Europass EDC's statutory presumption of authenticity across EU courts.

== Regulatory Configurations of IT

#cite(<devaujany2018>, form: "prose") conceptualize organizational IT through a *regulatory trifecta* of rules, practices, and material IT artifacts, showing how legal norms and technical architectures shape each other. Extending this regulation lens, #cite(<eley2023>, form: "prose") demonstrate that implementing emerging technologies with weakly pre-embedded organizational rules requires deliberate rule-encoding and iterative governance alignment during deployment. Our prototype directly reflects three EU regulatory regimes encoded into architecture:

- *GDPR and EDPB Guidelines 02/2025:* Following the European Data Protection Board's final blockchain guidelines @edpb2026, all personal data (graduate name, award, programme, issue date) stays strictly off-chain. Each credential leaf is protected by a 256-bit random salt to defeat pre-image brute-forcing, and national personal identity codes (`personas kods`) are removed entirely. We also note that under EDPB guidance even salted hashes and revocation entries may still constitute *pseudonymous personal data* when linkable to an individual; production deployment therefore still requires defined data-controller roles, retention policies, and a formal Data Protection Impact Assessment (DPIA).
- *EU Data Act, Article 36:* Regulation (EU) 2023/2854 sets essential requirements for smart contracts executing data-sharing agreements, including access control, *safe termination and interruption*, data archiving, and auditability @eu2023dataact. We implement these rules through explicit role-based access control, immutable audit events on every governance and revocation action, and a multi-sig controlled *emergency write pause* (`setPaused`) that halts state mutations during an incident while preserving 100% read-only verification availability.
- *eIDAS 2 / European Digital Identity Framework:* Regulation (EU) 2024/1183 mandates interoperable trusted-issuer lists and EUDI Wallets @eu2024eidas2. Our W3C VC v2.0–aligned JSON schema and hierarchical national-authority registry are designed for *compatibility rather than competition*, allowing future deferral to EBSI's Trusted Issuers Registry and EU wallets.

// =============================================================================
// 3. ANALYSIS OF ALTERNATIVE SOLUTIONS
// =============================================================================

= Analysis of Alternative Solutions

Before justifying batch Merkle anchoring, we compare five architectural alternatives for cross-border academic credential verification.

#table(
  columns: (17%, 21%, 20%, 22%, 20%),
  inset: 4.5pt,
  stroke: 0.5pt + border,
  fill: (_, r) => if r == 0 { tint-navy } else if calc.odd(r) { white } else { rgb("#fafcfe") },
  [*Approach*], [*Authenticity Mechanism*], [*What Is Shared / On-Chain*], [*Key Strengths*], [*Key Weaknesses / Dependencies*],
  [*1. Manual Bilateral (As-Is)*], [Registrar email, letter, or notarised copy.], [Nothing (siloed university SIS).], [Zero technical migration; legally accepted via AIC.], [EUR 54.60 fee; 1–4 months (up to 8 months); manual workload.],
  [*2. Centralized National / EU Registry*], [Direct query to central operator database.], [All diploma records or hashes centrally stored.], [Low latency; simple administration and clear accountability.], [Single point of failure; severe GDPR concentration & cross-border sovereignty hurdles.],
  [*3. Europass EDC* @europass2025], [Per-credential eIDAS qualified electronic seal.], [Nothing (no blockchain); EU Trusted Lists for seal certs.], [In production; statutory EU legal presumption of authenticity.], [Requires qualified seal onboarding; long-term validation after key expiry/compromise needs LTA timestamps + live status checks.],
  [*4. EBSI Diploma Use Case* @ebsi2025], [Signed W3C VCs anchored to on-chain trust registries.], [Issuer DIDs, accreditations, and trust chains (not diplomas).], [EU-backed governance; EUDI Wallet & EU–Japan pilot interoperability.], [Issuer onboarding complexity; requires holder digital wallet; revocation still relies on status lists.],
  [*5. Batch Merkle Anchoring (Prototype)*], [Salted SHA-256 Merkle proof verified against anchored cohort root.], [Issuer registry, 1 batch root per cohort, salted revocations.], [O(1) cohort write cost; survives issuer key compromise & university server downtime; browser-only verification (no wallet).], [Lacks eIDAS legal status without seals; needs RPC availability and consortium governance.],
)

To isolate the specific marginal contribution of the blockchain ledger without confounding factors, our experimental evaluation compares our *Batch Merkle Anchoring* prototype directly against two controlled non-blockchain baselines implementing the exact same W3C VC payload:
1. *Plain Sealed-Credential Baseline:* W3C Data Integrity `eddsa-jcs-2022` Ed25519 signature @w3ceddsa + simulated Trusted Issuer List + W3C Bitstring Status List v1.0 @w3cbitstring.
2. *Sealed-Credential + Trusted Timestamp Authority (TSA) Variant:* Extends the plain baseline with an independent cryptographic timestamp token (analogous to RFC 3161 / JAdES-LTA qualified timestamps), testing honestly whether a centralized TSA replicates blockchain anchoring's key-compromise resilience.

// =============================================================================
// 4. PROPOSED ARCHITECTURE, CRYPTOGRAPHY & IMPLEMENTATION
// =============================================================================

= Proposed Architecture, Cryptographic Method, and Implementation

== Layered System Architecture and Off-Chain Privacy Boundary

The prototype follows a zero-backend, three-layer architecture packaged in Docker Compose (`docker compose up` launches local Foundry Anvil, broadcasts deterministic seeding scripts, and serves the React 19 + Vite 6 browser app via Nginx at `http://localhost:5173` with an `/rpc` reverse proxy). As illustrated in @fig-arch, all graduate names, awards, programmes, salts, and PDF documents remain strictly inside the Layer 3 off-chain privacy boundary.

#figure(
  image("diagrams/fig3_architecture_trust.svg", width: 100%),
  caption: [Layer 1–3 technology stack, zero-dependency smart contracts, evaluation baseline, and off-chain GDPR privacy boundary.],
) <fig-arch>

Unlike prior course projects built on Hyperledger Fabric (which require heavy MSP certificate tooling, channel genesis blocks, and dedicated Go backends), an EVM + Foundry + TypeScript architecture eliminates server-side middleware, provides exact deterministic gas measurement, and deploys unchanged to local Anvil, public EVM L2 rollups, or EBSI-style permissioned EVM networks.

== Cryptographic Design and Cross-Language Parity

Addressing mid-term peer feedback regarding low-entropy pre-image brute-force attacks (where unsalted Latvian diplomas - even with structured personal identity codes - offer only $10^5$–$10^(10)$ guesses, testable in seconds on a single GPU), our cryptographic pipeline enforces four safeguards (@fig-merkle):

1. *Canonical W3C VC v2.0 Payload without Personal Identity Codes:* Credentials follow the W3C Verifiable Credentials Data Model v2.0 @w3cvc2 (`@context`, `id`, `type`, `issuer`, `validFrom`, `credentialSubject`) serialized via *RFC 8785 JSON Canonicalization Scheme (JCS)* @rfc8785. Strings are Unicode NFC-normalized once at issuance, floating-point numbers are rejected, and personal identity codes (`personas kods`) and birth dates are forbidden by strict `zod` schemas.
2. *256-Bit Random Salt & Domain-Separated Leaf Hashing:* Each credential receives a fresh 32-byte CSPRNG salt (`crypto.getRandomValues`). Its leaf hash is computed strictly off-chain as:
   $ H_i = "SHA-256"("0x00" || "salt"_i || "UTF8"("JCS"("VC"_i without "proof"))) $
   Because the salt is delivered only inside the graduate's package, recovering diploma contents from a hash requires searching $2^(256)$ salts, which is computationally infeasible.
3. *Domain-Separated Sorted-Pair Merkle Tree with Odd-Node Promotion:* Internal nodes hash sorted 32-byte unsigned big-endian pairs with prefix `0x01`: $H_"parent" = "SHA-256"("0x01" || min(a, b) || max(a, b))$. Separating `0x00` (leaves) from `0x01` (internal nodes) prevents second-pre-image forgery, sorted pairs eliminate left/right direction bitmasks (keeping raw proofs to exactly $32 ceil(log_2 N)$ bytes), and promoting lone trailing odd nodes unchanged prevents CVE-2012-2459 trailing-leaf duplication malleability. In addition, `CredentialRegistry.verifyCredential` enforces proof-shape validity (`proof.length == 0` iff $N = 1$, and `proof.length > 0` for $N > 1$), blocking trivial root-as-leaf bypasses on multi-credential batches.
4. *Readable Latvian PDF with Embedded JSON:* Verification operates strictly on JSON, never on PDF byte streams. Using `pdf-lib` with bundled OFL *Noto Sans* fonts (supporting all Latvian diacritics: `ā, č, ē, ģ, ī, ķ, ļ, ņ, š, ū, ž`), each rendered diploma PDF embeds `credential.json` as an internal attachment. A verifier can drop either the `.json` or `.pdf` file into the browser; the verifier automatically extracts and validates the JSON package locally.

To guarantee that TypeScript (`@noble/hashes`) and Solidity (`sha256` EVM precompile `0x02`) agree byte for byte across UTF-8 diacritics and odd batch sizes, TypeScript generates golden test vectors (`test-vectors/merkle-v1.json`, $N in \{1, 2, 3, 5, 16, 17\}$), which Foundry continuously verifies inside `MerkleParity.t.sol`.

#figure(
  image("diagrams/fig4_merkle_domain_sep.svg", width: 100%),
  caption: [Domain-separated salted SHA-256 Merkle tree construction ($N = 3$ odd-node promotion example), zero-gas verification steps, and append-only salted revocation.],
) <fig-merkle>

== Hierarchical Country-Scoped Governance and Key-Compromise Lifecycle

Responding to mid-term questions on issuer governance, we implemented a three-tier on-chain hierarchy in zero-dependency Solidity `0.8.24` (`ConsortiumMultiSig.sol` and `CredentialRegistry.sol`, @fig-seq):

- *Tier 0 - Consortium Multi-Sig (`2-of-3`):* Prevents any single party from unilaterally onboarding or censoring authorities. Manages national accreditation authorities and toggles the Data Act Art. 36 emergency write pause (`setPaused`), which halts writes while keeping `verifyCredential` reads online.
- *Tier 1 - Country-Scoped National Accreditation Authorities:* Each authority is bound on-chain to an ISO 3166-1 alpha-2 country code (e.g., `"LV"` for AIC, `"LT"` for SKVC). Smart-contract modifiers enforce `authority.countryCode == institution.countryCode` across university registration, key rotation, suspension, fallback revocation, and batch invalidation; cross-border interference reverts with `CountryScopeMismatch`.
- *Tier 2 - Universities with Stable `institutionId` and Stolen-Key Protection:* Anchored batches reference a permanent `institutionId` rather than a raw wallet address. Rotating a compromised university key ($K_1 -> K_2$) immediately strips $K_1$ of all rights while letting $K_2$ issue new batches *and* revoke credentials in historical batches anchored by $K_1$. In addition, *suspending* a university blocks both new batch anchoring *and* key-initiated revocations (preventing a thief with stolen $K_1$ from mass-revoking legitimate alumni diplomas), while pre-suspension batches remain `Valid` (returning an informational `institutionCurrentlyActive = false` flag). If a revocation is legally required during suspension, the country's active accreditation authority holds fallback authority (`authorityRevokeCredential`) and emergency `invalidateBatch` power for retroactively detected fraudulent batches.
- *Anti-Impersonation Verifier Binding:* Because any legitimate university could theoretically anchor a payload claiming another university's name, our browser verifier enforces Step 5: the credential's `issuer.id` URN (`urn:lu-bc:eip155:<chainId>:<registry>:institution:<id>`) must match the `institutionId` returned on-chain by `verifyCredential`, rejecting cross-issuer impersonation as `IssuerMismatch`.

#figure(
  image("diagrams/fig5_sequence_lifecycle.svg", width: 100%),
  caption: [UML Sequence diagram detailing (A) O(1) cohort batch issuance, (B) zero-gas browser verification with issuer-URN binding, and (C) stolen-key suspension and recovery preserving historical validity.],
) <fig-seq>

// =============================================================================
// 5. EVALUATION & EXPERIMENTAL RESULTS
// =============================================================================

= Experimental Results and Trade-Off Evaluation

All measurements below were collected inside our reproducible Docker benchmark container (`docker compose run --rm bench`) against a fresh Foundry Anvil node (`Solc 0.8.24`, Cancun EVM, optimizer 200 runs, Node `v22.24.0`, Linux `arm64`, 12-core container). Every benchmark group executes inside isolated `evm_snapshot` / `evm_revert` transactions to prevent state leakage. All tables are rendered directly from the committed CSV artifacts in `results/benchmarks/`.

== Functional Correctness and 11-Scenario Security Matrix (G6)

Automated verification passed *26 / 26* Foundry Solidity tests (including cross-language `MerkleParityTest`) and *16 / 16* TypeScript unit, property, PDF round-trip, baseline, and live Anvil integration tests (`docker compose run --rm core-test`). To evaluate security and operational resilience rigorously, benchmark group G6 asserts 11 live scenarios across all three architectures (@tbl-scenarios).

#figure(
  table(
    columns: (6%, 24%, 19%, 17%, 17%, 17%),
    inset: 4.5pt,
    stroke: 0.5pt + border,
    align: (center, left, left, left, left, left),
    fill: (_, r) => if r == 0 { tint-navy } else if r == 7 or r == 10 or r == 11 { tint-amber } else if calc.odd(r) { white } else { rgb("#fafcfe") },
    [*ID*], [*Scenario*], [*Batch Anchored*], [*Plain Baseline*], [*Baseline + TSA*], [*Differentiator*],
    ..scenarios-data.map(r => (
      raw(r.at(0)),
      r.at(1),
      fmt-status(r.at(2)),
      fmt-status(r.at(4)),
      fmt-status(r.at(6)),
      if r.at(0) == "S07" [Plain fails; Anchor & TSA pass]
      else if r.at(0) == "S08" [All block backdating]
      else if r.at(0) == "S09" [Stolen-key griefing blocked]
      else if r.at(0) == "S10" [Ledger survives uni outage]
      else if r.at(0) == "S11" [RPC availability trade-off]
      else [Parity across all three],
    )).flatten(),
  ),
  caption: [Live 11-scenario security and operational comparison matrix (`results/benchmarks/scenarios.csv`, all 11 assertions passed). Highlighted rows (`S07`, `S10`, `S11`) reveal the decisive architectural trade-offs.],
) <tbl-scenarios>

Three empirical findings emerge directly from @tbl-scenarios:
1. *Key compromise (`S07`–`S08`):* Once an issuer signing key is compromised, a plain signature-only baseline cannot distinguish genuine pre-compromise diplomas from attacker-backdated forgeries (since `validFrom` is self-asserted), forcing strict rejection of historical alumni diplomas. Both *batch Merkle anchoring* and *sealed credentials + TSA* preserve pre-compromise diplomas while rejecting post-compromise backdated forgeries.
2. *Revocation griefing protection (`S09`):* Blocking suspended university keys from calling `revokeCredential` closes the stolen-key mass-revocation attack vector while keeping country-authority fallback intact.
3. *Availability inversion (`S10` vs. `S11`):* Both baseline variants fail (`StatusServerOffline`) when a university's revocation status-list server goes down, whereas batch anchoring continues verifying via consortium nodes. Conversely, anchoring fails (`NodeUnavailable`) when blockchain RPC endpoints are unreachable - trading per-university server uptime for shared ledger RPC availability.

== Gas Consumption and Cohort Amortization (G1–G3)

@tbl-gas-issuance and @fig-gas-chart confirm that batch Merkle anchoring achieves strict $O(1)$ on-chain write cost regardless of graduating class size. Anchoring a cohort consumes a constant warm median of *202,261–202,309 gas* across $N in [1, 4096]$, reducing amortized gas per diploma by *over 4,000×* from 202,273 gas ($N=1$) down to *197.57 gas* ($N=1,024$) and *49.39 gas* ($N=4,096$).

#figure(
  table(
    columns: (13%, 12%, 15%, 16%, 22%, 22%),
    inset: 4.5pt,
    stroke: 0.5pt + border,
    fill: (_, r) => if r == 0 { tint-navy } else if calc.odd(r) { white } else { rgb("#fafcfe") },
    align: (right, right, right, right, right, right),
    [*Cohort $N$*], [*Proof Depth*], [*Cold 1st Tx Gas*], [*Warm Median Gas*], [*Cold Gas / Diploma*], [*Warm Gas / Diploma*],
    ..gas-issuance.map(r => (r.at(0), r.at(1), r.at(2), r.at(3), r.at(6), r.at(7))).flatten(),
  ),
  caption: [Measured `registerBatch` issuance gas and per-diploma amortization (`results/benchmarks/gas_issuance.csv`, 5 warm repeats per cohort size).],
) <tbl-gas-issuance>

// Native Typst horizontal log-scale bar chart driven directly from gas_issuance.csv
#figure(
  block(
    width: 100%,
    stroke: 0.6pt + border,
    radius: 5pt,
    inset: 10pt,
    fill: rgb("#fafcfe"),
    [
      #set text(size: 8.4pt)
      #grid(
        columns: (58pt, 1fr, 95pt),
        row-gutter: 6pt,
        column-gutter: 8pt,
        align: (right + horizon, left + horizon, left + horizon),
        ..gas-issuance.map(r => {
          let n = r.at(0)
          let g = float(r.at(7))
          let pct = calc.max(4%, (calc.log(g, base: 10) / calc.log(210000, base: 10)) * 100%)
          (
            [*N = #n*],
            rect(width: pct, height: 11pt, radius: 2pt, fill: navy),
            [#text(fill: slate)[#r.at(7) gas/diploma]],
          )
        }).flatten(),
      )
    ],
  ),
  caption: [Log-scale drop in amortized issuance gas per credential from $N = 1$ (202,273 gas) to $N = 4,096$ (49.39 gas), generated directly from `gas_issuance.csv`.],
) <fig-gas-chart>

Governance and revocation operations remain similarly lightweight (@tbl-gas-ops). Single credential revocation costs *57,990 gas*, whereas `revokeCredentialsBatch` amortizes the 21,000 base transaction fee down to *26,323.8 gas per credential* at $k = 50$ (a 54.6% reduction). Read-only `verifyCredential` via `eth_call` incurs *zero transaction fee* (`0 wei`) for verifiers, while local EVM node execution scales linearly by ≈1,533 gas per Merkle level - from *42,043 gas* at depth 0 ($N = 1$) to *57,595 gas* at depth 10 ($N = 1,024$) and *66,806 gas* at depth 16 ($N = 65,536$, `gas_verify_depth.csv`).

#figure(
  table(
    columns: (30%, 24%, 10%, 14%, 22%),
    inset: 4.5pt,
    stroke: 0.5pt + border,
    fill: (_, r) => if r == 0 { tint-navy } else if calc.odd(r) { white } else { rgb("#fafcfe") },
    align: (left, left, right, right, right),
    [*Operation*], [*Initiating Actor*], [*Items*], [*Total Gas*], [*Gas / Item*],
    ..gas-ops.map(r => (raw(r.at(0)), r.at(1), r.at(2), r.at(3), r.at(4))).flatten(),
  ),
  caption: [Measured gas for revocation and lifecycle governance transactions (`results/benchmarks/gas_operations.csv`).],
) <tbl-gas-ops>

== Measured Artifact Sizes and Latency (G4–G5)

Our mid-term presentation (Slide 8) reported theoretical raw-hash estimates only. @tbl-sizes replaces those estimates with measured serialized byte footprints up to $N = 65,536$. At $N = 1,024$, the complete self-contained anchored JSON package measures *1,692 bytes* (320 raw proof bytes plus W3C VC metadata and hex encoding), compared to *1,120 bytes* for the plain `eddsa-jcs-2022` baseline and *1,565 bytes* for `eddsa-jcs-2022 + TSA`. Rendering a full diploma PDF with embedded `credential.json` and subsetted Noto Sans Latvian fonts yields a compact *20.1–20.8 KB* file (*20.6 KB* at $N = 1,024$). Meanwhile, the baseline's signed 131,072-entry W3C Bitstring Status List compresses via gzip to *895 bytes* (sparse) and *935 bytes* (5% revoked).

#figure(
  table(
    columns: (11%, 9%, 13%, 14%, 14%, 13%, 13%, 13%),
    inset: 4pt,
    stroke: 0.5pt + border,
    fill: (_, r) => if r == 0 { tint-navy } else if calc.odd(r) { white } else { rgb("#fafcfe") },
    align: (right, right, right, right, right, right, right, right),
    [*Cohort $N$*], [*Depth*], [*Raw Proof (B)*], [*Anchored JSON (B)*], [*Diploma PDF (B)*], [*Baseline JSON (B)*], [*+TSA JSON (B)*], [*Status List (B)*],
    ..sizes-data.map(r => (r.at(0), r.at(1), r.at(2), r.at(3), r.at(4), r.at(5), r.at(6), r.at(7))).flatten(),
  ),
  caption: [Measured artifact sizes across $N = 1..65,536$ (`results/benchmarks/sizes.csv`), replacing earlier calculated estimates.],
) <tbl-sizes>

Latency benchmarks (`tinybench`, ≥200 samples for verifier paths, @tbl-latency) show that off-chain cohort generation is fast even in JavaScript: building a 1,024-diploma salted Merkle tree takes *32.4 ms* median (*145.3 ms* for 4,096 diplomas). Client-side verification recomputes the salted leaf and Merkle root in *0.035 ms* (35 microseconds) at $N = 1,024$, with full end-to-end verification completing in *0.61 ms* median against local Anvil. Because local Anvil omits wide-area network latency, 0.61 ms represents a *lower bound*; similarly, the baseline's 2.51 ms (3.54 ms with TSA) reflects pure in-memory Ed25519 + gzip decoding excluding HTTPS status-list fetches. In both architectures, real-world response times are dominated by a single network round trip (tens to low hundreds of milliseconds) - an improvement of roughly *six orders of magnitude* over multi-week manual verification.

#figure(
  table(
    columns: (42%, 14%, 16%, 14%, 14%),
    inset: 4.5pt,
    stroke: 0.5pt + border,
    fill: (_, r) => if r == 0 { tint-navy } else if calc.odd(r) { white } else { rgb("#fafcfe") },
    align: (left, left, left, right, right),
    [*Measured Operation*], [*System*], [*Parameter*], [*Median (ms)*], [*p95 (ms)*],
    ..latency-data.filter(r =>
      r.at(2) == "N=16" or r.at(2) == "N=1024" or r.at(2) == "N=4096" or
      r.at(2) == "N=1024 (depth 10)" or r.at(2) == "N=65536 (depth 16)" or
      r.at(2) == "N=1" or r.at(2) == "131072-bit list"
    ).map(r => (r.at(0), raw(r.at(1)), r.at(2), r.at(3), r.at(4))).flatten(),
  ),
  caption: [Selected issuance and verification latency measurements (`results/benchmarks/latency.csv`). Local RPC and in-memory status-list numbers are lower bounds excluding WAN latency.],
) <tbl-latency>

== Illustrative Cost Sensitivity and Process Impact (G7)

Because public blockchain gas prices and ETH/EUR exchange rates fluctuate continuously, @tbl-cost translates our deterministic gas measurements into *illustrative EUR sensitivity ranges* under explicitly stated assumptions (EUR 3,000/ETH, dated 2026-12-06) across three deployment models.

#figure(
  table(
    columns: (28%, 17%, 13%, 25%, 17%),
    inset: 4.5pt,
    stroke: 0.5pt + border,
    fill: (_, r) => if r == 0 { tint-navy } else if calc.odd(r) { white } else { rgb("#fafcfe") },
    align: (left, left, right, right, right),
    [*Network Model*], [*Operation*], [*Mid Gas*], [*Tx Cost Range (EUR)*], [*Mid / Diploma*],
    ..cost-data.filter(r =>
      (r.at(6) == "registerBatch (warm median)" and r.at(7) == "1024") or
      r.at(6) == "revokeCredential (single)"
    ).map(r => {
      let low = float(r.at(9))
      let mid = float(r.at(10))
      let high = float(r.at(11))
      let per = float(r.at(12))
      let range-str = if low == 0 and high == 0 {
        [€0 (shared OpEx)]
      } else if high < 1 {
        [€#calc.round(low, digits: 4) – €#calc.round(high, digits: 3) (mid €#calc.round(mid, digits: 4))]
      } else {
        [€#calc.round(low, digits: 2) – €#calc.round(high, digits: 2) (mid €#calc.round(mid, digits: 2))]
      }
      let per-str = if per == 0 {
        [€0]
      } else if per < 0.01 {
        [€#calc.round(per, digits: 5)]
      } else {
        [€#calc.round(per, digits: 2)]
      }
      (
        r.at(0),
        if r.at(7) == "1024" [Anchor 1,024] else [Single Revoke],
        [#r.at(4) gwei],
        range-str,
        per-str,
      )
    }).flatten(),
  ),
  caption: [Illustrative EUR sensitivity ranges under stated assumptions (EUR 3,000/ETH; `results/benchmarks/cost_model.csv`). Ranges are illustrative sensitivity anchors, not live market quotes.],
) <tbl-cost>

Even on Ethereum L1 at 10 gwei, anchoring 1,024 diplomas costs ≈EUR 6.07 total (≈EUR 0.006 per graduate); on an EVM L2 rollup at 0.05 gwei, the same cohort costs ≈EUR 0.03 (≈EUR 0.00003 per graduate). On a permissioned consortium EVM (such as EBSI/Besu), transaction fees are zero, shifting total cost of ownership entirely to shared validator hosting and consortium governance administration. Compared to AIC's EUR 54.60 manual recognition fee and 1–4 month turnaround, cryptographic transaction fees are negligible; *organizational governance and integration costs*, not gas fees, dominate total cost.

== Critical Evaluation Verdict

Returning to our central evaluation question: *is batch Merkle anchoring worth running a dedicated blockchain?* Our evidence supports a balanced conclusion:

#callout(
  "Empirical Verdict: Complement Rather Than Standalone Replacement",
  [
    - *Where batch anchoring adds genuine value:* It provides fixed $O(1)$ cohort anchoring (≈198 gas/diploma at $N=1,024$), preserves historical alumni credentials cleanly across issuer key compromise without relying on a centralized timestamp vendor, and decouples revocation availability from individual university web servers (`S07`, `S10`).
    - *Where sealed credentials + TSA suffice:* Adding a qualified timestamp authority (`eddsa-jcs-2022 + TSA`) achieves equivalent key-compromise resilience at virtually identical file size (1,565 B vs. 1,692 B) while preserving Europass EDC's statutory eIDAS legal status and avoiding consortium blockchain governance overhead.
    - *Recommended production path:* Universities should *not* launch a standalone parallel blockchain. Instead, batch Merkle anchoring is best used as an optional *complementary timestamping and revocation layer on top of existing shared infrastructure* (specifically EBSI's Trusted Issuers Registry and EUDI-compatible W3C VCs), paired with qualified electronic seals where statutory legal equivalence is required.
  ],
  fill-color: tint-navy,
  stroke-color: navy,
)

// =============================================================================
// 6. CONCLUSIONS, LIMITATIONS & FUTURE WORK
// =============================================================================

= Conclusions, Limitations, and Future Work

This study designed, implemented, and empirically evaluated a zero-backend academic credential verification system combining salted, domain-separated SHA-256 batch Merkle anchoring with hierarchical country-scoped governance and on-chain revocation. All functional, cryptographic parity, and 11-scenario security requirements were verified via reproducible Docker containers (26 Foundry tests, 16 TypeScript/Anvil integration tests, and 7 benchmark groups).

Several limitations remain:
1. *Legal status:* Without an eIDAS qualified electronic seal, an anchored Merkle proof offers strong cryptographic evidence but lacks Europass EDC's automatic legal presumption of authenticity across EU Member States.
2. *GDPR pseudonymous-hash governance:* Although zero raw PII enters the ledger, salted revocation hashes may still qualify as pseudonymous personal data under EDPB Guidelines 02/2025, requiring formal controller agreements and a DPIA prior to production deployment.
3. *Network and latency realism:* Latency benchmarks ran against local Anvil and in-memory status lists, capturing lower-bound execution times rather than wide-area RPC or HTTPS network variance. Similarly, our local prototype uses synthetic Latvian cohorts rather than live AIC/LU rejection statistics.
4. *Institutional governance:* Technical enforcement of country-scoped authorities and multi-sig quorums is straightforward in Solidity; persuading ministries and universities to fund and govern a shared consortium remains the primary barrier to Level 4 Business Network Redesign @venkatraman1994.

Future work should focus on three concrete steps: (1) replacing our prototype's local `CredentialRegistry` authority tier with direct resolution against *EBSI's Trusted Issuers Registry*, (2) embedding an optional *eIDAS qualified seal* alongside the Merkle proof inside W3C VC v2.0 so credentials combine statutory legal force with decentralized anchoring, and (3) validating wide-area verification latency on a public EVM L2 testnet (e.g., Sepolia / Base Sepolia) while collecting empirical recognition workload figures with AIC and University of Latvia admissions.

// =============================================================================
// BIBLIOGRAPHY
// =============================================================================

#pagebreak()
#bibliography("references.bib", title: "References", style: "chicago-author-date")

// =============================================================================
// APPENDICES
// =============================================================================

#pagebreak()
#counter(heading).update(0)
#set heading(numbering: "A.1")

= Repository Structure and Reproducibility Guide

The complete prototype - smart contracts, cross-language golden vectors, shared TypeScript core, W3C `eddsa-jcs-2022` + Bitstring Status List + TSA baseline, React/Vite zero-backend browser application, and Dockerized benchmark suite - is self-contained and runs offline on any device with Docker installed.

- *Source Repository:* `https://github.com/GunarsA/LU-BB-Project`
- *One-Command Full Demo (`http://localhost:5173`):*
  ```sh
  docker compose up
  ```
  Starts local Foundry Anvil (`chainId 31337`), deploys `ConsortiumMultiSig` and `CredentialRegistry` with seeded Baltic authorities (`AIC - LV`, `SKVC - LT`) and universities (`LU`, `RTU`, `VU`), and serves the zero-backend browser UI via Nginx with `/rpc` proxying.
- *Reproduce All Solidity, Integration & Benchmark Evidence:*
  ```sh
  docker compose run --rm foundry      # 26 Solidity & MerkleParity tests + gas report
  docker compose run --rm core-test    # 16 TS unit, PDF, baseline & Anvil integration tests
  docker compose run --rm bench        # Regenerates all 9 files in results/benchmarks/
  ```
- *Rebuild Typst Documents Locally (`typst 0.13.1`):*
  ```sh
  typst compile --root . --font-path packages/core/assets/fonts paper/paper.typ paper/build/paper.pdf
  typst compile --root . --font-path packages/core/assets/fonts paper/slides.typ paper/build/slides.pdf
  typst compile --root . --font-path packages/core/assets/fonts paper/stack.typ paper/build/stack.pdf
  ```

= Smart Contract Verification & Sample Credential Excerpts

Below is the core read-only verification logic in `contracts/src/CredentialRegistry.sol`, illustrating proof-shape enforcement, historical preservation across issuer suspension, and append-only salted revocation:

```solidity
function verifyCredential(uint256 batchId, bytes32 saltedLeafHash, bytes32[] calldata proof)
    external view returns (VerificationResult memory result)
{
    BatchRecord storage batch = _batches[batchId];
    if (batch.anchoredAt == 0) { result.status = VerificationStatus.BatchNotFound; return result; }
    Institution storage inst = _institutions[batch.institutionId];
    result.institutionId = inst.id;
    result.institutionName = inst.name;
    result.countryCode = inst.countryCode;
    result.institutionCurrentlyActive = inst.active;
    result.anchoredAt = batch.anchoredAt;
    if (batch.invalidated) { result.status = VerificationStatus.BatchInvalidated; return result; }
    bool validShape = (batch.credentialCount == 1 && proof.length == 0)
        || (batch.credentialCount > 1 && proof.length > 0);
    if (!validShape || !MerkleProofSHA256.verify(proof, batch.merkleRoot, saltedLeafHash)) {
        result.status = VerificationStatus.InvalidProof; return result;
    }
    uint64 revTs = revokedAt[batchId][saltedLeafHash];
    if (revTs != 0) { result.status = VerificationStatus.Revoked; result.revokedAt = revTs; return result; }
    result.valid = true;
    result.status = VerificationStatus.Valid;
}
```

A graduate receives a human-readable Latvian-diacritic diploma PDF embedding the following W3C VC v2.0–aligned `credential.json` structure (truncated hashes for readability):

```json
{
  "@context": ["https://www.w3.org/ns/credentials/v2"],
  "id": "urn:uuid:19d47d10-4545-4ef4-bbca-ca3c9a818b7a",
  "type": ["VerifiableCredential", "AcademicDiplomaCredential"],
  "issuer": {
    "id": "urn:lu-bc:eip155:31337:0xe7f1725e...0512:institution:1",
    "name": "University of Latvia"
  },
  "validFrom": "2026-06-20T00:00:00Z",
  "credentialSubject": {
    "name": "Renāte Kārkliņa",
    "achievement": {
      "award": "Master of Science in Computer Science",
      "programme": "Computer Science",
      "eqfLevel": 7
    }
  },
  "proof": {
    "type": "MerkleBatchAnchor2026",
    "formatVersion": 1,
    "hashAlgorithm": "sha-256",
    "canonicalization": "RFC8785",
    "leafDomain": "0x00",
    "nodeDomain": "0x01",
    "chainId": 31337,
    "registry": "0xe7f1725e...0512",
    "batchId": 1,
    "salt": "0xc407e06f...0c393",
    "merkleProof": ["0xb2eb3120...c7b2", "0x09021565...fd89"]
  }
}
```

= Prototype Web Interface Captures and Group Contribution Statement

The browser prototype (`apps/web`, accessible at `http://localhost:5173` after `docker compose up`) exposes four interactive tabs driven by a top-bar *Demo Role Switcher* (with optional EIP-1193 wallet support). @fig-ui-issuer through @fig-ui-gov show live captures from the running local Docker stack (`chainId 31337`).

#figure(
  box(stroke: 0.7pt + border, radius: 4pt, clip: true, image("screenshots/ui_issuer_anchored.png", width: 96%)),
  caption: [University Issuer Portal after anchoring Batch \#1 ($N = 16$ synthetic Latvian credentials) in one transaction (219,337 gas) as University of Latvia, displaying off-chain graduate packages ready for JSON/PDF export or verification.],
) <fig-ui-issuer>

#figure(
  box(stroke: 0.7pt + border, radius: 4pt, clip: true, image("screenshots/ui_verifier_verified.png", width: 96%)),
  caption: [Public Browser Credential Verifier confirming Graduate (*Aļģis Muižnieks*) with zero transaction fees, passing all four verification steps while excluding personal identity codes by design (GDPR).],
) <fig-ui-verified>

#figure(
  box(stroke: 0.7pt + border, radius: 4pt, clip: true, image("screenshots/ui_verifier_tampered.png", width: 96%)),
  caption: [Instant client-side tamper detection after altering the award field in memory: Step 2 (*Local SHA-256 + Merkle Root*) fails in 3 ms before any unnecessary on-chain trust assumption.],
) <fig-ui-tampered>

#figure(
  box(stroke: 0.7pt + border, radius: 4pt, clip: true, image("screenshots/ui_governance_scope.png", width: 96%)),
  caption: [Tier-1 Governance Portal enforcing country-scoped jurisdiction on-chain: Latvia's Academic Information Centre (`AIC - LV`) attempting to suspend Lithuania's *Vilnius University (`LT`)* reverts with `CountryScopeMismatch`.],
) <fig-ui-gov>

*Member Contribution Report:* All five authors (Gunārs Ābeltiņš, Ričards Bubišs, Megija Grīnberga, Katrīna Pūpola, and Paulis Ratnieks) contributed equally across problem formulation, European policy and academic literature analysis, peer review commentaries, architectural design, prototype evaluation, and authoring of the final paper and presentation.
