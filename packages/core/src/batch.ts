import { type Hex32 } from "./bytes";
import { canonicalizeBytes } from "./canonical";
import { defaultCryptoRandomBytes, generateSalt, type RandomBytesFn } from "./credential";
import { hashLeafHex } from "./hash";
import { buildMerkleTree, getMerkleProofHex, type MerkleTree } from "./merkle";
import {
  anchoredCredentialPackageSchema,
  FORMAT_VERSION,
  MERKLE_PROOF_TYPE,
  type AnchoredCredentialPackage,
  type CredentialPayload,
} from "./schema";

export interface UnsignedBatchEntry {
  readonly index: number;
  readonly payload: CredentialPayload;
  readonly salt: Hex32;
  readonly leafHash: Hex32;
  readonly merkleProof: Hex32[];
  readonly merkleRoot: Hex32;
}

export interface BuiltBatch {
  readonly rootHex: Hex32;
  readonly leaves: readonly Hex32[];
  readonly tree: MerkleTree;
  readonly entries: readonly UnsignedBatchEntry[];
  readonly usesDeterministicRng: boolean;
}

export interface BuildBatchOptions {
  /** Override RNG ONLY for tests/benchmarks. Default uses crypto.getRandomValues. */
  rng?: RandomBytesFn;
}

/**
 * Generates per-credential 256-bit salts, computes domain-separated SHA-256 leaf hashes,
 * constructs the Merkle tree, and extracts per-graduate sibling proofs.
 */
export function buildBatch(
  drafts: readonly CredentialPayload[],
  options: BuildBatchOptions = {},
): BuiltBatch {
  if (drafts.length === 0) {
    throw new Error("Cannot build an empty credential batch");
  }

  const rng = options.rng ?? defaultCryptoRandomBytes;
  const usesDeterministicRng = options.rng !== undefined;

  const salted: Array<{ payload: CredentialPayload; salt: Hex32; leafHash: Hex32 }> = [];
  for (const draft of drafts) {
    const payload: CredentialPayload = usesDeterministicRng
      ? { ...draft, syntheticData: true }
      : draft;
    const salt = generateSalt(rng);
    const canonical = canonicalizeBytes(payload);
    const leafHash = hashLeafHex(salt, canonical);
    salted.push({ payload, salt, leafHash });
  }

  const leaves = salted.map((s) => s.leafHash);
  const tree = buildMerkleTree(leaves);

  const entries: UnsignedBatchEntry[] = salted.map((s, index) => ({
    index,
    payload: s.payload,
    salt: s.salt,
    leafHash: s.leafHash,
    merkleProof: getMerkleProofHex(tree, index),
    merkleRoot: tree.rootHex,
  }));

  return {
    rootHex: tree.rootHex,
    leaves,
    tree,
    entries,
    usesDeterministicRng,
  };
}

export interface FinalizeBatchAnchor {
  chainId: number;
  registry: `0x${string}`;
  batchId: number;
}

/**
 * Attaches the on-chain anchor identifiers (chainId, registry, batchId) to produce
 * self-contained graduate JSON packages.
 */
export function finalizePackages(
  batch: BuiltBatch,
  anchor: FinalizeBatchAnchor,
): AnchoredCredentialPackage[] {
  const registryLower = anchor.registry.toLowerCase() as `0x${string}`;
  return batch.entries.map((entry) => {
    const pkg: AnchoredCredentialPackage = {
      ...entry.payload,
      proof: {
        type: MERKLE_PROOF_TYPE,
        formatVersion: FORMAT_VERSION,
        hashAlgorithm: "sha-256",
        canonicalization: "RFC8785",
        leafDomain: "0x00",
        nodeDomain: "0x01",
        chainId: anchor.chainId,
        registry: registryLower,
        batchId: anchor.batchId,
        salt: entry.salt,
        leafHash: entry.leafHash,
        merkleProof: entry.merkleProof,
        merkleRoot: entry.merkleRoot,
      },
    };
    return anchoredCredentialPackageSchema.parse(pkg);
  });
}

/**
 * Strips the `proof` field from an anchored credential package so the verifier
 * hashes the exact unsigned payload.
 */
export function stripProof(pkg: AnchoredCredentialPackage): CredentialPayload {
  const { proof: _proof, ...payload } = pkg;
  return payload;
}
