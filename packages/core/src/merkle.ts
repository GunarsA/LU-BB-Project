import { bytesEqual, bytesToHex, hexToBytes32, type Hex32 } from "./bytes";
import { hashPairBytes } from "./hash";

export interface MerkleTree {
  readonly leaves: readonly Uint8Array[];
  readonly levels: readonly (readonly Uint8Array[])[];
  readonly root: Uint8Array;
  readonly rootHex: Hex32;
}

/**
 * Builds a domain-separated SHA-256 Merkle tree using sorted pairs and unpaired-node promotion
 * (never duplicating trailing odd nodes, preventing CVE-2012-2459 malleability).
 */
export function buildMerkleTree(leaves: readonly (Uint8Array | string)[]): MerkleTree {
  if (leaves.length === 0) {
    throw new Error("Cannot build a Merkle tree with 0 leaves");
  }

  const leafBytes: Uint8Array[] = leaves.map((leaf) =>
    typeof leaf === "string" ? hexToBytes32(leaf) : validate32(leaf),
  );

  const levels: Uint8Array[][] = [leafBytes];
  let current = leafBytes;

  while (current.length > 1) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < current.length; i += 2) {
      if (i + 1 < current.length) {
        next.push(hashPairBytes(current[i]!, current[i + 1]!));
      } else {
        // Promote lone trailing node unchanged
        next.push(current[i]!);
      }
    }
    levels.push(next);
    current = next;
  }

  const root = current[0]!;
  return {
    leaves: leafBytes,
    levels,
    root,
    rootHex: bytesToHex(root),
  };
}

/**
 * Extracts the bottom-up sibling proof for leaf at `index`.
 * Skips levels where the node was promoted without a sibling.
 */
export function getMerkleProof(tree: MerkleTree, index: number): Uint8Array[] {
  if (!Number.isInteger(index) || index < 0 || index >= tree.leaves.length) {
    throw new Error(`Leaf index out of range: ${index} (size=${tree.leaves.length})`);
  }

  const proof: Uint8Array[] = [];
  let idx = index;

  for (let lvl = 0; lvl < tree.levels.length - 1; lvl++) {
    const level = tree.levels[lvl]!;
    const isRight = idx % 2 === 1;
    const siblingIdx = isRight ? idx - 1 : idx + 1;
    if (siblingIdx < level.length) {
      proof.push(level[siblingIdx]!);
    }
    idx = Math.floor(idx / 2);
  }

  return proof;
}

export function getMerkleProofHex(tree: MerkleTree, index: number): Hex32[] {
  return getMerkleProof(tree, index).map((b) => bytesToHex(b));
}

/**
 * Recomputes the Merkle root from a leaf and its sibling proof path.
 */
export function computeRootFromProof(
  leaf: Uint8Array | string,
  proof: readonly (Uint8Array | string)[],
): Uint8Array {
  let computed = typeof leaf === "string" ? hexToBytes32(leaf) : validate32(leaf);
  for (const step of proof) {
    const sibling = typeof step === "string" ? hexToBytes32(step) : validate32(step);
    computed = hashPairBytes(computed, sibling);
  }
  return computed;
}

export function verifyMerkleProof(
  leaf: Uint8Array | string,
  proof: readonly (Uint8Array | string)[],
  expectedRoot: Uint8Array | string,
): boolean {
  const computed = computeRootFromProof(leaf, proof);
  const rootBytes =
    typeof expectedRoot === "string" ? hexToBytes32(expectedRoot) : validate32(expectedRoot);
  return bytesEqual(computed, rootBytes);
}

function validate32(b: Uint8Array): Uint8Array {
  if (b.length !== 32) {
    throw new Error(`Expected 32-byte hash, got ${b.length} bytes`);
  }
  return b;
}
