import {
  BitstringStatusListService,
  buildMerkleTree,
  bytesToHex,
  canonicalizeBytes,
  createSeededRng,
  finalizePackages,
  generateEd25519KeyPair,
  generateSyntheticCohort,
  hashLeafHex,
  issueSealedCredential,
  renderCredentialPdf,
  TrustedTimestampAuthority,
  utf8ToBytes,
  type AnchoredCredentialPackage,
  type BuiltBatch,
  type DeploymentManifest,
  type Hex32,
} from "@lu-bc/core";
import { loadBundledFontsNode } from "../../../packages/core/src/pdfNode";

export interface SizeRow {
  batchSize: number;
  proofHashes: number;
  rawProofBytes: number;
  anchoredJsonBytes: number;
  anchoredPdfBytes: number;
  baselineJsonBytes: number;
  baselineTsaJsonBytes: number;
  statusListSparseBytes: number;
  statusList5PctRevokedBytes: number;
}

const SIZE_POINTS = [1, 16, 64, 256, 1024, 4096, 65536] as const;

export async function runSizeBenchmarks(manifest: DeploymentManifest): Promise<SizeRow[]> {
  const fonts = loadBundledFontsNode();
  const rng = createSeededRng("g4-sizes");

  // Shared canonical credential payload for fair apples-to-apples size comparison
  const [sampleDraft] = generateSyntheticCohort({
    chainId: manifest.chainId,
    registry: manifest.credentialRegistry,
    institutionId: manifest.universityOfLatviaId,
    institutionName: "University of Latvia",
    size: 1,
    seed: 20261019,
  });
  const payload = sampleDraft!;

  // Baseline credentials (size is independent of batch size)
  const luKp = generateEd25519KeyPair(payload.issuer.id, rng(32));
  const statusSparse = new BitstringStatusListService({
    listUrl: "https://status.lu.lv/credentials/2026",
    issuerId: payload.issuer.id,
    keyPair: luKp,
  });
  const status5Pct = new BitstringStatusListService({
    listUrl: "https://status.lu.lv/credentials/2026-revoked",
    issuerId: payload.issuer.id,
    keyPair: luKp,
  });
  // Revoke 5% of 1,024 credentials (51 indices) to measure realistic gzipped status list size
  for (let i = 0; i < 51; i++) {
    status5Pct.revoke(i * 19, "2026-07-01T00:00:00Z");
  }

  const tsa = new TrustedTimestampAuthority("urn:tsa:eu-qualified-demo-1", rng(32));
  const sealedPlain = issueSealedCredential({
    payload,
    keyPair: luKp,
    statusService: statusSparse,
    statusIndex: 42,
  });
  const sealedTsa = issueSealedCredential({
    payload,
    keyPair: luKp,
    statusService: statusSparse,
    statusIndex: 42,
    tsa: { authority: tsa, timestampIso: "2026-06-20T00:00:05Z" },
  });

  const baselineJsonBytes = utf8ToBytes(JSON.stringify(sealedPlain)).length;
  const baselineTsaJsonBytes = utf8ToBytes(JSON.stringify(sealedTsa)).length;
  const statusListSparseBytes = utf8ToBytes(JSON.stringify(statusSparse.fetchStatusList())).length;
  const statusList5PctRevokedBytes = utf8ToBytes(JSON.stringify(status5Pct.fetchStatusList())).length;

  // Compute exact anchored package & PDF sizes across N = 1..65,536
  const sampleSalt = bytesToHex(rng(32));
  const sampleLeaf = hashLeafHex(sampleSalt, canonicalizeBytes(payload));
  const rows: SizeRow[] = [];

  for (const batchSize of SIZE_POINTS) {
    const proofHashes = batchSize === 1 ? 0 : Math.ceil(Math.log2(batchSize));
    const proof: Hex32[] = [];
    let currentRoot: Hex32 = sampleLeaf;
    for (let d = 0; d < proofHashes; d++) {
      const sib = bytesToHex(rng(32));
      proof.push(sib);
      currentRoot = buildMerkleTree([currentRoot, sib]).rootHex;
    }

    // Build a finalized package matching exact proof depth for N
    const syntheticBuilt: BuiltBatch = {
      rootHex: currentRoot,
      leaves: [sampleLeaf],
      tree: buildMerkleTree([sampleLeaf]),
      usesDeterministicRng: true,
      entries: [
        {
          index: 0,
          payload,
          salt: sampleSalt,
          leafHash: sampleLeaf,
          merkleProof: proof,
          merkleRoot: currentRoot,
        },
      ],
    };

    const [pkg]: AnchoredCredentialPackage[] = finalizePackages(syntheticBuilt, {
      chainId: manifest.chainId,
      registry: manifest.credentialRegistry as `0x${string}`,
      batchId: 1,
    });

    const anchoredJsonBytes = utf8ToBytes(JSON.stringify(pkg!)).length;
    const pdfBytes = await renderCredentialPdf(pkg!, fonts);

    rows.push({
      batchSize,
      proofHashes,
      rawProofBytes: proofHashes * 32,
      anchoredJsonBytes,
      anchoredPdfBytes: pdfBytes.length,
      baselineJsonBytes,
      baselineTsaJsonBytes,
      statusListSparseBytes,
      statusList5PctRevokedBytes,
    });
  }

  return rows;
}
