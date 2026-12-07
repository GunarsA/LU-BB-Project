import { Bench } from "tinybench";
import type { Address, PublicClient, TestClient } from "viem";
import {
  ANVIL_DEMO_KEYS,
  anchorBatchOnChain,
  BitstringStatusListService,
  buildBatch,
  buildMerkleTree,
  bytesToHex,
  canonicalizeBytes,
  computeRootFromProof,
  createRegistryWalletClient,
  createSeededRng,
  finalizePackages,
  generateEd25519KeyPair,
  generateSyntheticCohort,
  hashLeafHex,
  issueSealedCredential,
  stripProof,
  TrustedIssuerList,
  TrustedTimestampAuthority,
  verifyAnchoredPackage,
  verifySealedCredential,
  type AnchoredCredentialPackage,
  type DeploymentManifest,
  type Hex32,
} from "@lu-bc/core";
import { round, summarizeSamples } from "./csv";

export interface LatencyRow {
  operation: string;
  system: "anchored" | "baseline" | "baseline_tsa";
  parameter: string;
  medianMs: number;
  p95Ms: number;
  meanMs: number;
  samples: number;
  notes: string;
}

async function measureSync(
  name: string,
  fn: () => void,
  iterations: number,
): Promise<{ medianMs: number; p95Ms: number; meanMs: number; samples: number }> {
  const bench = new Bench({ iterations, warmupIterations: Math.min(20, iterations) });
  bench.add(name, fn);
  await bench.run();
  const samples = bench.tasks[0]?.result?.samples ?? [];
  const s = summarizeSamples(samples);
  return {
    medianMs: round(s.median, 4),
    p95Ms: round(s.p95, 4),
    meanMs: round(s.mean, 4),
    samples: s.count,
  };
}

async function measureAsync(
  name: string,
  fn: () => Promise<void>,
  iterations: number,
): Promise<{ medianMs: number; p95Ms: number; meanMs: number; samples: number }> {
  const bench = new Bench({ iterations, warmupIterations: Math.min(10, iterations) });
  bench.add(name, fn);
  await bench.run();
  const samples = bench.tasks[0]?.result?.samples ?? [];
  const s = summarizeSamples(samples);
  return {
    medianMs: round(s.median, 4),
    p95Ms: round(s.p95, 4),
    meanMs: round(s.mean, 4),
    samples: s.count,
  };
}

export async function runLatencyBenchmarks(params: {
  rpcUrl: string;
  manifest: DeploymentManifest;
  publicClient: PublicClient;
  testClient: TestClient;
}): Promise<LatencyRow[]> {
  const { rpcUrl, manifest, publicClient, testClient } = params;
  const registry = manifest.credentialRegistry as Address;
  const rows: LatencyRow[] = [];

  // 1. Issuer off-chain batch construction (hashing + Merkle tree + proof extraction)
  for (const size of [16, 256, 1024, 4096] as const) {
    const drafts = generateSyntheticCohort({
      chainId: manifest.chainId,
      registry,
      institutionId: manifest.universityOfLatviaId,
      institutionName: "University of Latvia",
      size,
      seed: 2026 + size,
    });
    const iters = size >= 4096 ? 10 : size >= 1024 ? 25 : 100;
    const stats = await measureSync(
      `buildBatch-${size}`,
      () => {
        buildBatch(drafts, { rng: createSeededRng(`lat-build-${size}`) });
      },
      iters,
    );
    rows.push({
      operation: "Issuer batch build (JCS + SHA-256 + Merkle)",
      system: "anchored",
      parameter: `N=${size}`,
      ...stats,
      notes: "Off-chain client/issuer CPU time before 1 anchor tx",
    });
  }

  // 2. Verifier local recomputation vs full verification (anchored + baseline + baseline_tsa)
  const snap = await testClient.snapshot();
  try {
    const [draft] = generateSyntheticCohort({
      chainId: manifest.chainId,
      registry,
      institutionId: manifest.universityOfLatviaId,
      institutionName: "University of Latvia",
      size: 1,
      seed: 888,
    });
    const { walletClient: luWallet } = createRegistryWalletClient(
      rpcUrl,
      ANVIL_DEMO_KEYS.universityOfLatvia,
      manifest.chainId,
    );

    const rng = createSeededRng("lat-verify");
    const salt = bytesToHex(rng(32));
    const leaf = hashLeafHex(salt, canonicalizeBytes(draft!));

    const testDepths = [
      { depth: 4, label: "N=16 (depth 4)" },
      { depth: 8, label: "N=256 (depth 8)" },
      { depth: 10, label: "N=1024 (depth 10)" },
      { depth: 16, label: "N=65536 (depth 16)" },
    ];

    for (const { depth, label } of testDepths) {
      const proof: Hex32[] = [];
      let root: Hex32 = leaf;
      for (let d = 0; d < depth; d++) {
        const sib = bytesToHex(rng(32));
        proof.push(sib);
        root = buildMerkleTree([root, sib]).rootHex;
      }

      const tx = await anchorBatchOnChain({
        publicClient,
        walletClient: luWallet,
        registry,
        merkleRoot: root,
        credentialCount: 2 ** depth,
        metadataUri: `lat:${label}`,
      });

      const [pkg]: AnchoredCredentialPackage[] = finalizePackages(
        {
          rootHex: root,
          leaves: [leaf],
          tree: buildMerkleTree([leaf]),
          usesDeterministicRng: true,
          entries: [
            {
              index: 0,
              payload: draft!,
              salt,
              leafHash: leaf,
              merkleProof: proof,
              merkleRoot: root,
            },
          ],
        },
        { chainId: manifest.chainId, registry, batchId: tx.batchId },
      );

      // Local crypto only (no RPC)
      const localStats = await measureSync(
        `verify-local-${depth}`,
        () => {
          const payload = stripProof(pkg!);
          const h = hashLeafHex(pkg!.proof.salt, canonicalizeBytes(payload));
          computeRootFromProof(h, pkg!.proof.merkleProof);
        },
        250,
      );
      rows.push({
        operation: "Verifier local recomputation (JCS + SHA-256 + Merkle)",
        system: "anchored",
        parameter: label,
        ...localStats,
        notes: "Pure client CPU, no network",
      });

      // Full verification including local Anvil eth_call (lower bound for RPC)
      const trust = { chainId: manifest.chainId, registry };
      const fullStats = await measureAsync(
        `verify-full-${depth}`,
        async () => {
          const res = await verifyAnchoredPackage(pkg!, { publicClient, trust });
          if (!res.valid) throw new Error(`Expected valid, got ${res.code}`);
        },
        200,
      );
      rows.push({
        operation: "Verifier full check (local + eth_call RPC)",
        system: "anchored",
        parameter: label,
        ...fullStats,
        notes: "Local Anvil RPC lower bound (excludes WAN latency)",
      });
    }

    // 3. Baseline signing & verification latencies
    const luKp = generateEd25519KeyPair(draft!.issuer.id, rng(32));
    const trustedList = new TrustedIssuerList();
    trustedList.register({
      issuerId: draft!.issuer.id,
      issuerName: "University of Latvia",
      countryCode: "LV",
      verificationMethod: luKp.verificationMethod,
      publicKey: luKp.publicKey,
      validFromMs: Date.parse("2025-01-01T00:00:00Z"),
      validUntilMs: Date.parse("2028-01-01T00:00:00Z"),
    });
    const statusService = new BitstringStatusListService({
      listUrl: "https://status.lu.lv/credentials/2026",
      issuerId: draft!.issuer.id,
      keyPair: luKp,
    });
    const statusServices = new Map([[statusService.listUrl, statusService]]);
    const tsa = new TrustedTimestampAuthority("urn:tsa:eu-qualified-demo-1", rng(32));
    const checkNowMs = Date.parse("2026-07-01T00:00:00Z");

    const sealedPlain = issueSealedCredential({
      payload: draft!,
      keyPair: luKp,
      statusService,
      statusIndex: 42,
    });
    const sealedTsa = issueSealedCredential({
      payload: draft!,
      keyPair: luKp,
      statusService,
      statusIndex: 42,
      tsa: { authority: tsa, timestampIso: "2026-06-20T00:00:05Z" },
    });

    // Baseline signing per credential (16x amortized comparison)
    const signPlainStats = await measureSync(
      "baseline-sign-1",
      () => {
        issueSealedCredential({
          payload: draft!,
          keyPair: luKp,
          statusService,
          statusIndex: 42,
        });
      },
      200,
    );
    rows.push({
      operation: "Issuer seal single credential (eddsa-jcs-2022)",
      system: "baseline",
      parameter: "N=1",
      ...signPlainStats,
      notes: "Per-credential Ed25519 signing CPU time",
    });

    const verifyPlainStats = await measureSync(
      "baseline-verify",
      () => {
        const res = verifySealedCredential(sealedPlain, {
          trustedList,
          statusServices,
          nowMs: checkNowMs,
        });
        if (!res.valid) throw new Error(`Expected valid, got ${res.code}`);
      },
      250,
    );
    rows.push({
      operation: "Verifier full check (Ed25519 + Bitstring Status List)",
      system: "baseline",
      parameter: "131072-bit list",
      ...verifyPlainStats,
      notes: "In-memory status list (excludes HTTPS fetch latency)",
    });

    const verifyTsaStats = await measureSync(
      "baseline-tsa-verify",
      () => {
        const res = verifySealedCredential(sealedTsa, {
          trustedList,
          statusServices,
          tsa,
          nowMs: checkNowMs,
        });
        if (!res.valid) throw new Error(`Expected valid, got ${res.code}`);
      },
      250,
    );
    rows.push({
      operation: "Verifier full check (Ed25519 + TSA + Bitstring Status List)",
      system: "baseline_tsa",
      parameter: "131072-bit list",
      ...verifyTsaStats,
      notes: "In-memory status list & TSA verify (excludes HTTPS fetch)",
    });
  } finally {
    await testClient.revert({ id: snap });
  }

  return rows;
}
