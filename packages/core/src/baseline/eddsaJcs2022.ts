import { ed25519 } from "@noble/curves/ed25519";
import { base58 } from "@scure/base";
import { concatBytes } from "../bytes";
import { canonicalizeBytes } from "../canonical";
import { sha256Bytes } from "../hash";

export const EDDSA_JCS_2022_CRYPTOSUITE = "eddsa-jcs-2022" as const;
export const DATA_INTEGRITY_PROOF_TYPE = "DataIntegrityProof" as const;

const ED25519_MULTICODEC_PREFIX = new Uint8Array([0xed, 0x01]);

export interface Ed25519KeyPair {
  privateKey: Uint8Array;
  publicKey: Uint8Array;
  publicKeyMultibase: string;
  verificationMethod: string;
}

export interface DataIntegrityProof {
  type: typeof DATA_INTEGRITY_PROOF_TYPE;
  cryptosuite: typeof EDDSA_JCS_2022_CRYPTOSUITE;
  verificationMethod: string;
  proofPurpose: "assertionMethod";
  created: string;
  proofValue: string;
}

export type SignedDocument<T extends Record<string, unknown>> = T & {
  proof: DataIntegrityProof;
};

export function encodeEd25519PublicKeyMultibase(publicKey: Uint8Array): string {
  if (publicKey.length !== 32) {
    throw new Error(`Expected 32-byte Ed25519 public key, got ${publicKey.length}`);
  }
  return `z${base58.encode(concatBytes(ED25519_MULTICODEC_PREFIX, publicKey))}`;
}

export function decodeEd25519PublicKeyMultibase(multibase: string): Uint8Array {
  if (!multibase.startsWith("z")) {
    throw new Error("Expected base58btc multibase ('z' prefix)");
  }
  const decoded = base58.decode(multibase.slice(1));
  if (
    decoded.length !== 34 ||
    decoded[0] !== ED25519_MULTICODEC_PREFIX[0] ||
    decoded[1] !== ED25519_MULTICODEC_PREFIX[1]
  ) {
    throw new Error("Invalid Ed25519 multicodec public key");
  }
  return decoded.subarray(2);
}

export function generateEd25519KeyPair(
  controllerId: string,
  privateKeySeed?: Uint8Array,
): Ed25519KeyPair {
  const privateKey = privateKeySeed ?? ed25519.utils.randomPrivateKey();
  const publicKey = ed25519.getPublicKey(privateKey);
  const publicKeyMultibase = encodeEd25519PublicKeyMultibase(publicKey);
  return {
    privateKey,
    publicKey,
    publicKeyMultibase,
    verificationMethod: `${controllerId}#${publicKeyMultibase}`,
  };
}

/**
 * Computes the W3C Data Integrity `eddsa-jcs-2022` 64-byte hash input:
 *   SHA-256(JCS(proofConfig)) || SHA-256(JCS(unsecuredDocument))
 */
export function computeEddsaJcs2022HashData(
  unsecuredDocument: Record<string, unknown>,
  proofConfig: Omit<DataIntegrityProof, "proofValue"> & { "@context"?: unknown },
): Uint8Array {
  const docHash = sha256Bytes(canonicalizeBytes(unsecuredDocument));
  const proofConfigWithContext =
    "@context" in unsecuredDocument && !("@context" in proofConfig)
      ? { "@context": unsecuredDocument["@context"], ...proofConfig }
      : proofConfig;
  const proofHash = sha256Bytes(canonicalizeBytes(proofConfigWithContext));
  return concatBytes(proofHash, docHash);
}

/**
 * Signs an unsecured JSON document using W3C Data Integrity `eddsa-jcs-2022`.
 */
export function signEddsaJcs2022<T extends Record<string, unknown>>(
  unsecuredDocument: T,
  options: {
    privateKey: Uint8Array;
    verificationMethod: string;
    created: string;
  },
): SignedDocument<T> {
  const proofConfig: Omit<DataIntegrityProof, "proofValue"> = {
    type: DATA_INTEGRITY_PROOF_TYPE,
    cryptosuite: EDDSA_JCS_2022_CRYPTOSUITE,
    verificationMethod: options.verificationMethod,
    proofPurpose: "assertionMethod",
    created: options.created,
  };

  const hashData = computeEddsaJcs2022HashData(unsecuredDocument, proofConfig);
  const signature = ed25519.sign(hashData, options.privateKey);
  const proofValue = `z${base58.encode(signature)}`;

  return {
    ...unsecuredDocument,
    proof: {
      ...proofConfig,
      proofValue,
    },
  };
}

/**
 * Verifies a W3C Data Integrity `eddsa-jcs-2022` signature against the supplied Ed25519 public key.
 */
export function verifyEddsaJcs2022(
  signedDocument: Record<string, unknown> & { proof?: DataIntegrityProof },
  publicKey: Uint8Array,
): boolean {
  const { proof, ...unsecured } = signedDocument;
  if (
    !proof ||
    proof.type !== DATA_INTEGRITY_PROOF_TYPE ||
    proof.cryptosuite !== EDDSA_JCS_2022_CRYPTOSUITE ||
    !proof.proofValue?.startsWith("z")
  ) {
    return false;
  }

  try {
    const signature = base58.decode(proof.proofValue.slice(1));
    if (signature.length !== 64) return false;
    const { proofValue: _pv, ...proofConfig } = proof;
    const hashData = computeEddsaJcs2022HashData(unsecured, proofConfig);
    return ed25519.verify(signature, hashData, publicKey);
  } catch {
    return false;
  }
}
