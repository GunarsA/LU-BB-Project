import { sha256 as nobleSha256 } from "@noble/hashes/sha256";
import { bytesToHex, compareBytes, concatBytes, hexToBytes32, type Hex32 } from "./bytes";

export const LEAF_DOMAIN_PREFIX = new Uint8Array([0x00]);
export const NODE_DOMAIN_PREFIX = new Uint8Array([0x01]);

export function sha256Bytes(data: Uint8Array): Uint8Array {
  return nobleSha256(data);
}

/**
 * Computes domain-separated salted leaf hash:
 *   sha256(0x00 || salt_32bytes || canonicalPayloadBytes)
 * Mirrors MerkleProofSHA256.hashLeaf in Solidity byte for byte.
 */
export function hashLeafBytes(salt: Uint8Array, canonicalPayload: Uint8Array): Uint8Array {
  if (salt.length !== 32) {
    throw new Error(`Salt must be exactly 32 bytes (256 bits), got ${salt.length}`);
  }
  return nobleSha256(concatBytes(LEAF_DOMAIN_PREFIX, salt, canonicalPayload));
}

export function hashLeafHex(saltHex: string, canonicalPayload: Uint8Array): Hex32 {
  return bytesToHex(hashLeafBytes(hexToBytes32(saltHex), canonicalPayload));
}

/**
 * Computes domain-separated internal node hash with unsigned byte-sorted pairs:
 *   sha256(0x01 || min(a, b) || max(a, b))
 * Mirrors MerkleProofSHA256.hashPair in Solidity byte for byte.
 */
export function hashPairBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  if (a.length !== 32 || b.length !== 32) {
    throw new Error("Merkle nodes must be 32 bytes");
  }
  if (compareBytes(a, b) <= 0) {
    return nobleSha256(concatBytes(NODE_DOMAIN_PREFIX, a, b));
  }
  return nobleSha256(concatBytes(NODE_DOMAIN_PREFIX, b, a));
}

export function hashPairHex(aHex: string, bHex: string): Hex32 {
  return bytesToHex(hashPairBytes(hexToBytes32(aHex), hexToBytes32(bHex)));
}
